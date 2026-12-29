-- Số liệu quyết định, việc cần xử lý, câu cần soát trước cho quản trị; học sinh cần quan tâm và phần cả lớp hay sai cho giáo viên.
-- Chỉ tính tài khoản học sinh. Không thêm công cụ theo dõi bên ngoài.

-- Lượt bài đầu vào theo thứ tự môn 1, 2, 3. Chỉ có con số, không biết ai làm.
create table private.entry_steps (
  day date not null,
  step smallint not null check (step between 1 and 3),
  event text not null check (event in ('start', 'submit')),
  hits integer not null default 1,
  primary key (day, step, event)
);
-- Tài khoản mới đến từ đâu. Chỉ ghi loại nguồn, không ghi link nào hay ai mời.
create table private.signup_sources (
  user_id uuid primary key references auth.users (id) on delete cascade,
  source text not null check (source in ('challenge')),
  created_at timestamptz not null default now()
);
alter table private.entry_steps enable row level security;
alter table private.signup_sources enable row level security;
revoke all on private.entry_steps, private.signup_sources from public, anon, authenticated;

create function public.entry_step(p_step integer, p_event text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.trial_guard();
  if p_step is null or p_step not between 1 and 3 or p_event is null or p_event not in ('start', 'submit') then perform app.fail(400, 'Sự kiện không hợp lệ'); end if;
  if exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role in ('admin', 'teacher')) then return; end if;
  insert into private.entry_steps as c (day, step, event) values (private.today(), p_step, p_event) on conflict (day, step, event) do update set hits = c.hits + 1;
end $$;

-- Chỉ nhận trong ngày đầu của tài khoản, mỗi tài khoản một lần.
create function public.save_signup_source(p_source text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  if p_source is distinct from 'challenge' then perform app.fail(400, 'Nguồn không hợp lệ'); end if;
  insert into private.signup_sources (user_id, source) select me, p_source where exists (select 1 from public.profiles p where p.user_id = me and p.created_at > now() - interval '1 day') on conflict do nothing;
end $$;

create function private.staff() returns table (user_id uuid)
language sql stable set search_path = '' as $$ select distinct r.user_id from public.user_roles r where r.role in ('admin', 'teacher') $$;

-- Những ngày có học: mở phiên học, bắt đầu một bài, đọc xong bài lý thuyết. Bỏ quản trị, giáo viên và bài làm thử.
create function private.active_days() returns table (user_id uuid, day date)
language sql stable set search_path = '' as $$
  select x.user_id, x.day from (
    select d.user_id, d.day from private.study_days d where d.seconds > 0
    union select a.student_id, private.local_day(a.started_at) from public.attempts a where not a.is_preview
    union select t.user_id, private.local_day(t.started_at) from private.thpt_attempts t where not t.is_preview
    union select l.student_id, private.local_day(l.completed_at) from public.lesson_progress l where l.completed_at is not null) x
  where x.user_id not in (select s.user_id from private.staff() s)
$$;

create function public.admin_metrics() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := private.today();
begin
  perform app.require_admin();
  return (with days as materialized (select * from private.active_days()),
    firsts as (select d.user_id, min(d.day) as day from days d group by d.user_id),
    cohort as (select f.user_id, exists (select 1 from days d where d.user_id = f.user_id and d.day between f.day + 7 and f.day + 13) as is_back from firsts f where f.day between today - 103 and today - 14),
    week as (select distinct d.user_id from days d where d.day between today - 7 and today - 1),
    done as (select m.student_id from private.missions m where m.day between today - 7 and today - 1 and m.student_id not in (select s.user_id from private.staff() s)
      and (exists (select 1 from public.attempts a where a.id = m.attempt_id and a.status <> 'in_progress') or exists (select 1 from private.thpt_attempts t where t.id = m.attempt_id and t.submitted_at is not null))),
    opened as (select distinct x.student from (select r.student_id as student from public.access_rules r where r.student_id is not null and r.expires_at is not null
      union select s.student_id from public.access_rules r join public.class_students s on s.class_id = r.class_id and s.left_at is null where r.expires_at is not null) x where x.student not in (select s.user_id from private.staff() s))
    select jsonb_build_object('today', today,
      'entry', (select jsonb_agg(jsonb_build_object('step', n, 'start', (select coalesce(sum(e.hits), 0) from private.entry_steps e where e.step = n and e.event = 'start' and e.day > today - 30),
        'submit', (select coalesce(sum(e.hits), 0) from private.entry_steps e where e.step = n and e.event = 'submit' and e.day > today - 30)) order by n) from generate_series(1, 3) n),
      'returning', jsonb_build_object('people', (select count(*) from cohort), 'back', (select count(*) from cohort where is_back)),
      'missions', jsonb_build_object('people', (select count(*) from week), 'done', (select count(*) from done)),
      'challenge', jsonb_build_object('total', (select count(*) from private.signup_sources x where x.user_id not in (select s.user_id from private.staff() s)), 'month', (select count(*) from private.signup_sources x where private.local_day(x.created_at) > today - 30 and x.user_id not in (select s.user_id from private.staff() s))),
      'packages', (select count(*) from opened)));
end $$;

-- Quyền hết hạn trong 7 ngày tới mà chưa có quyền khác thay cho đúng mục đó, và câu đã đưa vào kho công khai nay không còn đủ điều kiện.
-- Tổng quan đếm và trang chi tiết liệt kê cùng một danh sách này nên số luôn khớp.
create function public.admin_attention() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return jsonb_build_object(
    'expiring', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'class_id', r.class_id, 'class', c.name, 'student', p.full_name, 'expires_at', r.expires_at,
        'title', coalesce(s.name, k.title, t.title, e.title, x.title, r.resource_id)) order by r.expires_at, r.id), '[]')
      from public.access_rules r left join public.classes c on c.id = r.class_id left join public.profiles p on p.user_id = r.student_id left join public.subjects s on s.id = r.subject_id left join public.courses k on k.id = r.course_id
        left join public.topics t on t.id = r.topic_id left join public.exams e on e.id = r.exam_id left join private.thpt_exams x on r.resource_id = 'reading:' || x.kind || ':' || x.id
      where r.expires_at > now() and r.expires_at <= now() + interval '7 days' and (r.class_id is null or c.status = 'active')
        and not exists (select 1 from public.access_rules o where o.id <> r.id and o.class_id is not distinct from r.class_id and o.student_id is not distinct from r.student_id
          and (o.subject_id, o.course_id, o.topic_id, o.exam_id, o.resource_id) is not distinct from (r.subject_id, r.course_id, r.topic_id, r.exam_id, r.resource_id) and (o.expires_at is null or o.expires_at > r.expires_at))),
    'withdrawn', (select coalesce(jsonb_agg(jsonb_build_object('subject', s.code, 'engine', g.engine, 'code', b.question, 'exam', (select q.exam_id from private.thpt_questions q where g.engine = 'reading' and q.id = b.question), 'problems', b.problems) order by s.position, b.question), '[]')
      from public.subjects s cross join lateral (select y.engine, array_agg(y.question) as list from private.public_candidates(s.id) y where y.source in ('entry', 'added') group by y.engine) g
      cross join lateral (select z.question, jsonb_agg(z.problem) as problems from private.trial_problems(s.id, g.engine, g.list) z group by z.question) b
      where s.status <> 'hidden' and not exists (select 1 from private.public_choices h where h.engine = g.engine and h.question = b.question and not h.is_public)));
end $$;

-- Hàng chờ báo lỗi có thêm mục quá 48 giờ chưa trả lời.
create or replace function public.admin_reports(p_subject text default null, p_state text default 'open', p_kind text default null, p_search text default '', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with cases as materialized (
      select c.id, c.code, c.kind, c.status, c.severity, c.blocking, c.reopened, c.created_at, s.code as subject, s.name as subject_name, (select p.full_name from public.profiles p where p.user_id = c.assignee) as assignee,
        c.status = 'fixed' and private.case_in_use(c.id) as returned, r.reports, r.students, r.last_at, x.places, x.open_places, c.reply = '' and c.created_at < now() - interval '48 hours' as waits
      from private.error_cases c join public.subjects s on s.id = c.subject_id
      cross join lateral (select count(*) as reports, count(distinct e.reporter) as students, max(e.created_at) as last_at from private.error_reports e where e.case_id = c.id) r
      cross join lateral (select count(*) as places, count(*) filter (where p.status = 'published') as open_places from private.case_places(c.id) p where p.same) x
      where (p_subject is null or s.code = p_subject) and (p_kind is null or c.kind = p_kind) and position(app.fold(btrim(coalesce(p_search, ''))) in app.fold(c.code)) > 0),
    sorted as (select *, case when status in ('fixed', 'rejected') and not returned then 'closed' else 'open' end as place from cases),
    shown as (select * from sorted where p_state = 'all' or p_state in (place, status) or (p_state = 'late' and place = 'open' and waits))
    select jsonb_build_object('counts', (select jsonb_build_object('open', count(*) filter (where place = 'open'), 'closed', count(*) filter (where place = 'closed'), 'late', count(*) filter (where place = 'open' and waits)) from sorted),
      'total', (select count(*) from shown),
      'items', (select coalesce(jsonb_agg(to_jsonb(p) - 'place' - 'waits' order by p.place desc, p.severity = 'serious' desc, p.students desc, p.last_at desc, p.id), '[]')
        from (select * from shown order by place desc, severity = 'serious' desc, students desc, last_at desc, id offset greatest(p_offset, 0) limit 20) p)));
end $$;

-- Câu nên soát trước, từ 20 học sinh trả lời lần đầu. Chỉ là gợi ý: không đổi đáp án, không đóng đề.
create function private.suspect_questions() returns jsonb
language sql stable set search_path = '' as $$
  with staff as materialized (select s.user_id from private.staff() s),
  dropped as materialized (select c.attempt_id from private.attempt_corrections c where c.reverted_at is null),
  answers as materialized (
    select a.student_id as student, a.subject_id as subject, 'standard' as engine, v.question_id::text as question, coalesce(a.submitted_at, a.updated_at) as at, g.is_correct as ok, r.answer ->> 'option' as choice
      from public.attempts a join public.responses r on r.attempt_id = a.id join public.response_grades g on g.attempt_item_id = r.attempt_item_id join private.attempt_items i on i.id = r.attempt_item_id join private.question_versions v on v.id = i.question_version_id
      where a.status <> 'in_progress' and not a.is_preview and a.student_id not in (select user_id from staff) and a.id not in (select attempt_id from dropped) and not private.is_blank(r.answer)
    union all
    select t.user_id, c.subject_id, 'reading', coalesce(q.copied_from, q.id), t.submitted_at, x.is_correct, case when length(x.choice) = 1 and x.choice between 'A' and 'D' then x.choice end
      from private.thpt_attempts t join private.thpt_attempt_answers x on x.attempt_id = t.id join private.thpt_questions q on q.id = x.question_id join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id
      where t.submitted_at is not null and not t.is_preview and t.user_id not in (select user_id from staff) and t.id not in (select attempt_id from dropped) and x.is_correct is not null and coalesce(x.choice, '') not in ('', '----')),
  firsts as materialized (select distinct on (a.student, a.question) a.* from answers a order by a.student, a.question, a.at),
  -- Học sinh giỏi: một phần tư đứng đầu theo tỉ lệ đúng lần đầu của môn, từ 20 câu trở lên.
  ranked as (select f.student, f.subject, percent_rank() over (partition by f.subject order by avg(f.ok::integer) desc) as place from firsts f group by f.student, f.subject having count(*) >= 20),
  marked as (select f.*, coalesce(r.place <= 0.25, false) as strong from firsts f left join ranked r on r.student = f.student and r.subject = f.subject),
  totals as (select m.engine, m.question, m.subject, count(*) as answers, count(*) filter (where not m.ok) as wrong, count(*) filter (where m.strong) as strong, count(*) filter (where m.strong and m.ok) as strong_right,
      mode() within group (order by m.choice) filter (where m.strong and not m.ok and m.choice is not null) as rival from marked m group by m.engine, m.question, m.subject having count(*) >= 20),
  rivals as (select t.question, t.engine, count(*) as picked from totals t join marked m on m.question = t.question and m.engine = t.engine and m.strong and not m.ok and m.choice = t.rival group by 1, 2),
  facts as (select t.*, coalesce(v.picked, 0) as picked, coalesce(q.external_id, t.question) as code, k.exam_id as exam, q.difficulty,
      (select count(distinct e.reporter) from private.error_cases c join private.error_reports e on e.case_id = c.id where c.engine = t.engine and c.question = t.question and c.status not in ('fixed', 'rejected')) as reports,
      case t.engine when 'standard' then exists (select 1 from private.review_issues i where i.question_id = q.id and i.code = 'answer_differs' and i.resolved_at is null) else coalesce((select a.review_note from private.thpt_answers a where a.question_id = k.id), '') <> '' end as differs
    from totals t left join rivals v on v.question = t.question and v.engine = t.engine left join private.questions q on t.engine = 'standard' and q.id::text = t.question left join private.thpt_questions k on t.engine = 'reading' and k.id = t.question),
  signals as (select f.*, f.wrong::numeric / f.answers >= case f.difficulty when 1 then 0.5 when 2 then 0.65 when 3 then 0.8 when 4 then 0.9 else 0.75 end as is_hard, f.picked >= 5 and f.picked > f.strong_right and f.picked * 2 >= f.strong as is_rival from facts f)
  select coalesce(jsonb_agg(jsonb_build_object('engine', x.engine, 'code', x.code, 'exam', x.exam, 'subject', (select s.code from public.subjects s where s.id = x.subject), 'answers', x.answers, 'wrong', x.wrong, 'reports', x.reports, 'difficulty', x.difficulty,
      'strong', x.strong, 'strong_right', x.strong_right, 'rival', case when x.is_rival then x.rival end, 'picked', x.picked, 'is_hard', x.is_hard, 'differs', x.differs) order by x.n), '[]')
    from (select s.*, row_number() over (order by s.reports > 0 desc, s.reports desc, s.is_rival desc, s.is_hard desc, s.wrong::numeric / s.answers desc, s.code) as n from signals s where s.reports > 0 or s.is_hard or s.is_rival or s.differs) x where x.n <= 50
$$;

create function public.admin_suspects() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return private.suspect_questions();
end $$;

-- ---------- Giáo viên ----------

-- idle: ngày gần nhất em ấy bắt đầu hoặc nộp bài của môn này, khi đã từ 7 ngày trở lên hoặc chưa làm bài nào từ lúc vào lớp 7 ngày trước.
-- falling: ba đề luyện gần nhất có điểm giảm dần. mistakes: dạng cả lớp đạt điểm thấp nhất trong 30 ngày, từ 3 em và 10 lần trả lời.
-- Không trả về điểm mục tiêu, lý do sai tự ghi hay link thách đấu của học sinh.
create function public.class_focus(p_class uuid, p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); today date := private.today();
begin
  if not (app.is_admin() or app.is_teacher() and exists (select 1 from public.class_teachers t where t.class_id = p_class and t.teacher_id = me and t.subject_id = subject)) then
    perform app.fail(403, 'Bạn không phụ trách môn này của lớp');
  end if;
  return (with members as materialized (select s.student_id as id, private.local_day(s.joined_at) as joined from public.class_students s where s.class_id = p_class and s.left_at is null),
    work as materialized (select m.id as student, a.* from members m cross join lateral private.stat_attempts(m.id) a where a.subject_id = subject),
    last as (select m.id, m.joined, (select max(greatest(private.local_day(w.started_at), private.local_day(w.submitted_at))) from work w where w.student = m.id) as day from members m),
    exams as (select w.student, round(w.score * 10 / nullif(w.max_score, 0), 2) as score, row_number() over (partition by w.student order by w.submitted_at desc, w.id) as n from work w where w.kind = 'exam' and w.state = 'graded'),
    three as (select e.student, array_agg(e.score order by e.n desc) as scores from exams e where e.n <= 3 group by e.student having count(*) = 3),
    skills as (select h.skill, min(h.skill_title) as title, min(h.topic) as resource, count(*) as answered, count(distinct m.id) as students, count(distinct m.id) filter (where h.points < h.max_points) as wrong_students, sum(h.points) / nullif(sum(h.max_points), 0) as share
      from members m cross join lateral private.stat_answers(m.id, subject) h where not h.blank and h.skill is not null and private.local_day(h.answered_at) > today - 30 group by h.skill)
    select jsonb_build_object(
      'idle', (select coalesce(jsonb_agg(jsonb_build_object('student', l.id, 'days', case when l.day is not null then today - l.day end) order by l.day nulls first, l.id), '[]') from last l where coalesce(l.day, l.joined) <= today - 7),
      'falling', (select coalesce(jsonb_agg(jsonb_build_object('student', t.student, 'scores', to_jsonb(t.scores)) order by t.scores[3] - t.scores[1], t.student), '[]') from three t where t.scores[1] > t.scores[2] and t.scores[2] > t.scores[3]),
      'mistakes', (select coalesce(jsonb_agg(jsonb_build_object('title', k.title, 'resource_id', k.resource, 'answered', k.answered, 'students', k.students, 'wrong_students', k.wrong_students, 'share', round(k.share, 2)) order by k.share, k.title), '[]')
        from (select * from skills s where s.answered >= 10 and s.students >= 3 and s.share < 0.7 order by s.share, s.title limit 3) k)));
end $$;

revoke all on function public.entry_step(integer, text), public.save_signup_source(text), private.staff(), private.active_days(), public.admin_metrics(), public.admin_attention(), private.suspect_questions(), public.admin_suspects(), public.class_focus(uuid, text) from public, anon, authenticated;
grant execute on function public.entry_step(integer, text) to anon, authenticated;
grant execute on function public.save_signup_source(text), public.admin_metrics(), public.admin_attention(), public.admin_suspects(), public.class_focus(uuid, text) to authenticated;
