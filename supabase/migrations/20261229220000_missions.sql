-- Lịch ôn câu sai 1, 3, 7, 14 ngày; nhiệm vụ mỗi ngày; bản đồ chuyên đề.
-- Lịch ôn suy ra từ lịch sử làm bài lúc đọc, không lưu trạng thái. Bộ câu của nhiệm vụ do máy chủ chọn và khóa theo ngày.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261229220000_missions.sql.

alter table public.attempts drop constraint attempts_origin_check, add constraint attempts_origin_check check (origin in ('normal', 'notebook', 'mission'));
alter table private.thpt_attempts drop constraint thpt_attempts_origin_check, add constraint thpt_attempts_origin_check check (origin in ('normal', 'notebook', 'mission'));
comment on column public.attempts.origin is 'notebook: bộ luyện câu sai; mission: nhiệm vụ hôm nay. Cả hai không trừ lượt';
comment on column private.thpt_attempts.origin is 'notebook: bộ luyện câu sai; mission: nhiệm vụ hôm nay. Cả hai không trừ lượt';
alter table private.practice_picks drop constraint practice_picks_reason_check, add constraint practice_picks_reason_check check (reason in ('weak_skill', 'open', 'pinned', 'review', 'due', 'weak', 'new', 'again'));

create table private.missions (
  student_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  subject_id uuid not null references public.subjects (id),
  engine text not null check (engine in ('standard', 'reading')),
  is_full boolean not null, -- false: chỉ chọn trong kho công khai
  picks jsonb not null, -- [{question, pick, reason, n}]
  attempt_id uuid, -- không khóa ngoại: lượt làm nằm ở một trong hai bảng
  has_switched boolean not null default false,
  next_subject_id uuid references public.subjects (id), -- môn đã hẹn cho ngày mai
  created_at timestamptz not null default now(),
  primary key (student_id, day)
);
create index on private.missions (subject_id);
create index on private.missions (next_subject_id);
create unique index on private.missions (attempt_id);
comment on table private.missions is 'Nhiệm vụ hôm nay: mỗi học sinh một dòng mỗi ngày theo giờ Việt Nam';

create table private.mistake_reasons (
  user_id uuid not null references auth.users (id) on delete cascade,
  question text not null, -- mã câu gốc như trong private.stat_answers
  reason text not null check (reason in ('method', 'slip', 'misread', 'time')),
  updated_at timestamptz not null default now(),
  primary key (user_id, question)
);
alter table private.missions enable row level security;
alter table private.mistake_reasons enable row level security;
revoke all on private.missions, private.mistake_reasons from public, anon, authenticated;

-- Lịch ôn ------------------------------------------------------------------------------------------

-- Trạng thái {bậc, ngày đến hạn tính từ 1/1/2000}. Bậc 1 đến 4 chờ mốc 1, 3, 7, 14 ngày; bậc 5 là đã vững.
-- Làm đúng trước hạn không được tính là một mốc, vì chưa qua khoảng nghỉ.
create function private.review_step(s integer[], p_ok boolean, p_day date) returns integer[]
language sql immutable set search_path = '' as $$
  select case when not p_ok then array[1, p_day - date '2000-01-01' + 1]
    when s[1] between 1 and 4 and p_day - date '2000-01-01' >= s[2] then array[s[1] + 1, p_day - date '2000-01-01' + (array[1, 3, 7, 14])[s[1] + 1]]
    else s end
$$;
create aggregate private.review_plan(boolean, date) (sfunc = private.review_step, stype = integer[]);

drop function private.notebook_rows(uuid, uuid);
create function private.notebook_rows(p_user uuid, p_subject uuid) returns table (question text, version text, engine text, state text, pinned boolean, withdrawn boolean, pick text, weak boolean,
  topic text, skill text, skill_title text, format text, wrong_count integer, last_wrong_at timestamptz, last_at timestamptz, attempt_id uuid, "position" integer, seen text, reason text, encounters jsonb, step integer, due date, is_main boolean)
language sql stable set search_path = '' as $$
  with events as materialized (select * from private.notebook_events(p_user, p_subject)),
  -- Dạng yếu: cùng ngưỡng với gợi ý ôn trong thống kê.
  weak as (select e.skill from events e where not e.blank and e.skill is not null group by e.skill having count(*) >= 10 and sum(e.points) < 0.7 * sum(e.max_points)),
  latest as (select distinct on (e.question, e.version) e.* from events e order by e.question, e.version, e.blank, e.answered_at desc, e.attempt_id desc, e.position desc),
  totals as (select e.question, e.version, min(e.answered_at) filter (where e.blank) as first_blank, count(*) filter (where not e.blank and not e.correct)::integer as wrong_count,
      max(e.answered_at) filter (where not e.blank and not e.correct) as last_wrong_at, max(e.answered_at) as last_at,
      jsonb_agg(jsonb_build_object('attempt_id', e.attempt_id, 'engine', e.engine, 'title', e.title, 'position', e.position, 'question_id', case when e.engine = 'reading' then e.seen end, 'at', e.answered_at,
        'result', case when e.blank then 'blank' when e.correct then 'right' when e.points > 0 then 'partial' else 'wrong' end) order by e.answered_at desc, e.attempt_id) as encounters from events e group by e.question, e.version),
  -- Lịch ôn theo câu gốc. Câu bỏ trống chỉ mở lịch khi chưa có lần trả lời nào trước đó, cùng cách với trạng thái bên dưới.
  plans as (select e.question, private.review_plan(e.correct and not e.blank, private.local_day(e.answered_at) order by e.answered_at, e.attempt_id, e.position) as plan
    from (select x.*, min(x.answered_at) filter (where not x.blank) over (partition by x.question) as first_answer from events x) e
    where not e.blank or e.answered_at < coalesce(e.first_answer, 'infinity') group by e.question),
  entries as (select l.*, t.wrong_count, t.last_wrong_at, t.last_at, t.encounters, p.question is not null as pinned,
      case
        -- Câu đã sửa nội dung và bản sau làm đúng thì bản cũ cũng coi là đã khắc phục.
        when not (l.correct and not l.blank) and exists (select 1 from latest n where n.question = l.question and n.answered_at > l.answered_at and n.correct and not n.blank) then 'fixed'
        when l.blank then 'blank' when l.correct and (t.wrong_count > 0 or t.first_blank < l.answered_at) then 'fixed' when l.correct then 'correct' when l.points > 0 then 'partial' else 'wrong' end as state
    from latest l join totals t using (question, version) left join private.question_pins p on p.user_id = p_user and p.question = l.question),
  -- Quyền xét một lần cho mỗi đề.
  open_exams as materialized (select x.id, x.subject, private.thpt_can_access(p_user, x.id) as allowed from private.thpt_exams x where x.status = 'published'),
  found as (select e.*, coalesce(r.withdrawn, s.withdrawn, true) as withdrawn, case when e.engine = 'reading' then r.pick else s.pick end as pick, e.skill is not null and e.skill in (select skill from weak) as weak
    from entries e
    left join lateral (select false as withdrawn, min(q.id) filter (where x.allowed) as pick
      from (select m.id, m.exam_id from private.thpt_questions m where m.id = e.question union all select m.id, m.exam_id from private.thpt_questions m where m.copied_from = e.question) q
      join open_exams x on x.id = q.exam_id join private.thpt_answers k on k.question_id = q.id
      where e.engine = 'reading' and k.correct is not null and (k.review_status = 'ok' or x.subject = 'anh') having count(*) > 0) r on true
    left join lateral (select false as withdrawn, q.current_version_id::text as pick from private.questions q
      where e.engine = 'standard' and q.id = case when e.engine = 'standard' then e.question::uuid end and q.review_status = 'approved'
        and exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing')) s on true)
  -- reason: lý do được chọn vào bộ luyện. Mỗi câu gốc chỉ có ở một dòng, dòng có nội dung làm gần nhất.
  select e.question, e.version, e.engine, e.state, e.pinned, e.withdrawn, e.pick, e.weak, e.topic, e.skill, e.skill_title, e.format, e.wrong_count, e.last_wrong_at, e.last_at, e.attempt_id, e.position, e.seen,
      case when e.pick is null or row_number() over (partition by e.question order by e.last_at desc, e.version) > 1 then null
        when e.state in ('wrong', 'partial', 'blank') then case when e.weak then 'weak_skill' else 'open' end when e.pinned then 'pinned' when e.state = 'fixed' then 'review' end, e.encounters,
      p.plan[1], date '2000-01-01' + p.plan[2], row_number() over (partition by e.question order by e.last_at desc, e.version) = 1
    from found e left join plans p on p.question = e.question
$$;

-- Phạm vi câu học sinh được làm ---------------------------------------------------------------------

create function private.subject_engine(p_subject uuid) returns text
language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.courses c where c.subject_id = p_subject and c.engine = 'reading' and c.status = 'active') then 'reading' else 'standard' end
$$;

-- Định hướng của học sinh ở môn này, theo mã ghi ở topics.track; trống nếu môn không chia hoặc chưa chọn.
create function private.subject_track(p_user uuid, p_subject uuid) returns text
language sql stable set search_path = '' as $$
  select case c.tracks ->> s.code when 'khoa-hoc-may-tinh' then 'cs' when 'tin-hoc-ung-dung' then 'ict' else c.tracks ->> s.code end
    from private.study_choices c join public.subjects s on s.id = p_subject where c.student_id = p_user
$$;

-- Chuyên đề gốc của ngân hàng chung mà người đang gọi được mở bằng mã học.
create function private.granted_roots(p_subject uuid) returns table (id uuid, code text, track text)
language sql stable set search_path = '' as $$
  select t.id, t.code, t.track from public.topics t where t.subject_id = p_subject and t.parent_id is null
    and exists (select 1 from private.topic_courses(t.id) c where c.status = 'active' and app.has_rule(c.subject_id, c.id, t.id, null))
$$;

create function private.has_subject(p_user uuid, p_subject uuid) returns boolean
language sql stable set search_path = '' as $$
  select case private.subject_engine(p_subject)
    when 'reading' then exists (select 1 from private.thpt_exams e join public.courses c on c.id = e.course_id where c.subject_id = p_subject and e.status = 'published' and private.thpt_can_access(p_user, e.id))
    else exists (select 1 from private.granted_roots(p_subject)) end
$$;

-- Câu được đưa vào nhiệm vụ và bộ ôn. p_full: có mã học; không có thì chỉ câu trong kho công khai.
-- unit: các câu phải đi cùng nhau (đoạn điền ô trống) hoặc trùng nội dung (cùng cụm), mỗi bộ lấy một lần. size: số câu của unit khi làm.
create function private.open_questions(p_user uuid, p_subject uuid, p_full boolean) returns table (question text, pick text, unit text, size integer, topic text, topic_title text, skill text, skill_title text, format text, difficulty integer)
language plpgsql stable set search_path = '' as $$
declare my_track text := private.subject_track(p_user, p_subject);
begin
  if private.subject_engine(p_subject) = 'reading' then
    return query with exams as materialized (select e.id, e.subject from private.thpt_exams e join public.courses c on c.id = e.course_id
        where c.subject_id = p_subject and e.status = 'published' and c.status = 'active' and (not p_full or private.thpt_can_access(p_user, e.id))),
      pool as materialized (select u.question as id from private.public_questions(p_subject) u where not p_full and u.engine = 'reading'),
      faulty as materialized (select q.id from private.error_cases r join private.thpt_questions q on q.id = r.question or q.copied_from = r.question where r.engine = 'reading' and r.blocking and r.version = private.thpt_mark(q.id)),
      skills as materialized (select k.id, k.name_vi, private.skill_resource(k.id) as resource from private.thpt_skills k),
      listed as (select q.id, coalesce(q.copied_from, q.id) as root, s.id as section, s.type, q.skill from exams e join private.thpt_questions q on q.exam_id = e.id
          join private.thpt_sections s on s.id = q.section_id join private.thpt_answers k on k.question_id = q.id
        where k.correct is not null and (k.review_status = 'ok' or e.subject = 'anh') and (p_full or q.id in (select id from pool)) and q.id not in (select id from faulty)),
      sections as materialized (select s.id, count(*)::integer as n from private.thpt_sections s join private.thpt_questions q on q.section_id = s.id where s.type like 'cloze\_%' group by s.id),
      whole as (select l.*, count(*) over (partition by l.section) as open_count from listed l)
      select distinct on (l.root) l.root, l.id, coalesce(s.id, l.root), coalesce(s.n, 1), k.resource, k.name_vi, l.skill, k.name_vi,
          case l.type when 'true_false' then 'true_false_group' when 'short_answer' then 'short_answer' else 'single_choice' end, null::integer
        from whole l join skills k on k.id = l.skill left join sections s on s.id = l.section
        where s.id is null or l.open_count = s.n order by l.root, l.id;
  else
    return query with recursive tree as (select t.id, t.id as root from public.topics t where t.subject_id = p_subject and t.parent_id is null
        union all select t.id, tree.root from public.topics t join tree on t.parent_id = tree.id),
      roots as materialized (select g.id from private.granted_roots(p_subject) g where p_full),
      listed as (
        select distinct on (p.question_id) p.question_id, p.version_id, p.cluster, p.topic_id, p.type, p.difficulty from public.courses c cross join lateral private.practice_pool(c.id, false) p
          where p_full and c.subject_id = p_subject and c.engine = 'standard' and c.status = 'active'
        union all select q.id, q.current_version_id, coalesce(q.duplicate_cluster, q.external_id), qt.topic_id, q.type, q.difficulty from private.public_questions(p_subject) u join private.questions q on q.external_id = u.question
          left join private.question_topics qt on qt.question_id = q.id and qt.is_primary where not p_full and u.engine = 'standard')
      select l.question_id::text, l.version_id::text, l.cluster, 1, 'standard:topic:' || case when r.code = 'chua-phan-loai' or r.code is null then (select s.code from public.subjects s where s.id = p_subject) || '-khac' else r.code end, r.title,
          t.code, t.title, l.type, l.difficulty::integer
        from listed l left join tree x on x.id = l.topic_id left join public.topics t on t.id = l.topic_id left join public.topics r on r.id = x.root
        where (not p_full or x.root in (select id from roots)) and (r.track is null or my_track is null or r.track = my_track);
  end if;
end $$;

-- Câu trong lịch ôn đã tới hạn vào ngày p_day và học sinh còn được làm.
create function private.due_questions(p_user uuid, p_subject uuid, p_day date) returns table (question text, pick text, unit text, size integer, due date, n bigint)
language sql stable set search_path = '' as $$
  select o.question, o.pick, o.unit, o.size, r.due, row_number() over (order by r.due, r.step, r.question)
    from (select x.question, x.due, x.step from private.notebook_rows(p_user, p_subject) x where x.is_main and x.step between 1 and 4 and x.due <= p_day) r
    join private.open_questions(p_user, p_subject, private.has_subject(p_user, p_subject)) o on o.question = r.question
$$;

drop function private.new_review_set(uuid, uuid, text, jsonb, text, uuid, text, uuid, uuid);
create function private.new_review_set(p_user uuid, p_subject uuid, p_engine text, p_picked jsonb, p_resource text, p_client_id uuid, p_title text, p_topic uuid, p_source uuid, p_origin text default 'notebook') returns uuid
language plpgsql set search_path = '' as $$
declare created uuid; ids text[]; w numeric;
begin
  if p_engine = 'reading' then
    -- Bài điền ô trống phải làm trọn cả đoạn, nên một câu kéo theo các ô còn lại của đoạn.
    select array_agg(z.id order by z.n, z.number) into ids from (select distinct on (m.id) m.id, m.number, (p ->> 'n')::integer as n
      from jsonb_array_elements(p_picked) p join private.thpt_questions q on q.id = p ->> 'pick' join private.thpt_sections s on s.id = q.section_id
      join private.thpt_questions m on m.id = q.id or (s.type like 'cloze\_%' and m.section_id = s.id) order by m.id, (p ->> 'n')::integer) z;
    w := round(10.0 / cardinality(ids), 4);
    insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question, scoring, resource_id, origin, origin_attempt)
      values (p_user, p_client_id, 'practice', ids, private.thpt_keys(ids), w,
        jsonb_build_object('single_choice', w, 'short_answer', w, 'true_false', jsonb_build_array(0, w / 4, w / 2, w * 3 / 4, w)), p_resource, p_origin, p_source) returning id into created;
  else
    insert into public.attempts (student_id, subject_id, kind, client_id, topic_id, title, resource_id, origin, origin_attempt)
      values (p_user, p_subject, 'practice', p_client_id, p_topic, p_title, p_resource, p_origin, p_source) returning id into created;
    insert into private.attempt_items (attempt_id, question_version_id, position, section_title, scoring, answer_key, answer_revision, note)
      select created, v.id, (p ->> 'n')::integer, case p_origin when 'mission' then 'Câu hỏi' else 'Câu trong sổ' end, '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}', k.answer, k.revision, private.question_note(v.id, null, false)
      from jsonb_array_elements(p_picked) p join private.question_versions v on v.id::text = p ->> 'pick' join private.answer_keys k on k.question_version_id = v.id;
  end if;
  insert into private.practice_picks (attempt_id, question, position, reason) select created, p ->> 'question', (p ->> 'n')::integer, p ->> 'reason' from jsonb_array_elements(p_picked) p;
  return created;
end $$;

create or replace function private.count_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.origin = 'normal' or new.resource_id is null then new.resource_id := private.attempt_resource(new); end if;
  if new.is_preview then return new; end if;
  if new.resource_id is null then perform app.fail(400, 'Chọn một chuyên đề trước khi luyện'); end if;
  -- Nhiệm vụ: mỗi ngày một bộ, đã giữ bằng khóa chính của private.missions.
  if new.origin = 'notebook' then perform private.check_new_review(new.student_id);
  elsif new.origin = 'normal' then perform private.check_new_attempt(new.student_id, new.resource_id); end if;
  return new;
end $$;

create or replace function private.count_thpt_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.resource_id := coalesce(new.resource_id, private.thpt_attempt_resource(new));
  new.is_preview := private.thpt_is_staff(new.user_id);
  if new.is_preview then return new; end if;
  if new.resource_id is null then perform app.fail(400, 'Chọn một chuyên đề trước khi luyện'); end if;
  if new.origin = 'notebook' then perform private.check_new_review(new.user_id);
  elsif new.origin = 'normal' then perform private.check_new_attempt(new.user_id, new.resource_id); end if;
  return new;
end $$;

-- Lý do sai và trang Câu sai ------------------------------------------------------------------------

-- p_reason để trống thì bỏ lý do đã ghi.
create function public.set_mistake_reason(p_attempt uuid, p_position integer, p_reason text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); target text := private.question_at(me, p_attempt, p_position);
begin
  if target is null then perform app.fail(404, 'Không tìm thấy câu này trong bài đã nộp của bạn'); end if;
  if p_reason is null then delete from private.mistake_reasons where user_id = me and question = target; return null; end if;
  if p_reason not in ('method', 'slip', 'misread', 'time') then perform app.fail(400, 'Lý do không hợp lệ'); end if;
  insert into private.mistake_reasons (user_id, question, reason) values (me, target, p_reason) on conflict (user_id, question) do update set reason = excluded.reason, updated_at = now();
  return p_reason;
end $$;

create or replace function public.notebook(p_subject text, p_topic text default null, p_skill text default null, p_state text default 'open', p_days integer default null, p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); result jsonb;
begin
  if p_state not in ('open', 'wrong', 'partial', 'blank', 'fixed', 'pinned', 'all', 'due', 'soon', 'solid') then perform app.fail(400, 'Bộ lọc không hợp lệ'); end if;
  perform private.finalize_expired(me);
  perform private.thpt_close_expired(me);
  with entries as materialized (select r.*, m.reason as why from private.notebook_rows(me, subject) r left join private.mistake_reasons m on m.user_id = me and m.question = r.question where r.state <> 'correct' or r.pinned),
  -- Chỉ tính là đến hạn khi câu còn luyện được, nên số trên nút bằng số câu thật của bộ ôn.
  ready as materialized (select d.question from private.due_questions(me, subject, private.today()) d),
  grouped as materialized (select e.*, case when not e.is_main then null when e.step = 5 then 'solid' when e.question in (select question from ready) then 'due' when e.due > private.today() and e.pick is not null then 'soon' end as plan_group from entries e),
  shown as materialized (select e.* from grouped e where (p_topic is null or e.topic = p_topic) and (p_skill is null or e.skill = p_skill)
    and (p_days is null or e.last_wrong_at >= now() - make_interval(days => p_days))
    and case when p_state = 'all' then true when p_state = 'pinned' then e.pinned when p_state in ('due', 'soon', 'solid') then coalesce(e.plan_group = p_state, false) when p_state = 'open' then e.state in ('wrong', 'partial', 'blank') else e.state = p_state end),
  page as (select * from shown order by case when p_state in ('due', 'soon') then due end, last_wrong_at desc nulls last, last_at desc, question, version limit 20 offset greatest(p_offset, 0))
  select jsonb_build_object(
    'counts', (select jsonb_build_object('wrong', count(*) filter (where state = 'wrong'), 'partial', count(*) filter (where state = 'partial'), 'blank', count(*) filter (where state = 'blank'),
        'fixed', count(*) filter (where state = 'fixed'), 'pinned', count(*) filter (where pinned)) from entries),
    'schedule', (select jsonb_build_object('due', count(*) filter (where plan_group = 'due'), 'soon', count(*) filter (where plan_group = 'soon'), 'solid', count(*) filter (where plan_group = 'solid'), 'next_day', min(due) filter (where plan_group = 'soon')) from grouped),
    'reasons', (select coalesce(jsonb_object_agg(why, n), '{}') from (select why, count(distinct question) as n from entries where why is not null group by why) w),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('resource_id', t.topic, 'title', (private.resource_info(t.topic)).title, 'entries', t.n, 'ready', t.ready, 'ready_all', t.ready_all, 'access', private.study_access(t.topic)) order by t.topic), '[]')
      from (select e.topic, count(*) as n, count(*) filter (where e.reason <> 'review') as ready, count(e.reason) as ready_all from entries e group by e.topic) t),
    'skills', (select coalesce(jsonb_agg(jsonb_build_object('skill', skill, 'title', skill_title, 'topic', topic) order by skill), '[]') from (select distinct skill, skill_title, topic from entries where skill is not null) k),
    'total', (select count(*) from shown),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question, 'state', p.state, 'pinned', p.pinned, 'withdrawn', p.withdrawn, 'changed', p.version <> 'current', 'topic', (private.resource_info(p.topic)).title,
        'skill', p.skill_title, 'format', p.format, 'wrong_count', p.wrong_count, 'last_wrong_at', p.last_wrong_at, 'step', p.step, 'due', p.due, 'why', p.why, 'attempt_id', p.attempt_id, 'position', p.position,
        'stem', case when p.engine = 'standard' then (select v.stem from private.question_versions v where v.id::text = p.seen)
          else (select coalesce(private.thpt_old('question', q.id, a.started_at) -> 'content' -> 'blocks', q.content -> 'blocks') from private.thpt_questions q join private.thpt_attempts a on a.id = p.attempt_id where q.id = p.seen) end,
        'stem_html', case when p.engine = 'reading' then (select q.stem_html from private.thpt_questions q where q.id = p.seen) end,
        'encounters', p.encounters) order by case when p_state in ('due', 'soon') then p.due end, p.last_wrong_at desc nulls last, p.last_at desc, p.question, p.version), '[]') from page p))
  into result;
  return result;
end $$;

-- Bộ ôn mọi câu đến hạn của một môn, tối đa 20 câu. Bộ đang làm dở thì mở lại.
create function public.start_due_practice(p_subject text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); kind text := private.subject_engine(subject); resource text := kind || ':review:due:' || p_subject; created uuid; picked jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select a.id into created from public.attempts a where a.student_id = me and a.client_id = p_client_id;
  if not found then select a.id into created from private.thpt_attempts a where a.user_id = me and a.client_id = p_client_id; end if;
  if created is null then select a.id into created from private.study_attempts a where a.user_id = me and a.resource_id = resource and a.is_open limit 1; end if;
  if created is not null then return jsonb_build_object('engine', kind, 'id', created); end if;
  select jsonb_agg(jsonb_build_object('question', x.question, 'pick', x.pick, 'reason', 'due', 'n', x.n) order by x.n) into picked
    from (select d.*, sum(d.size) filter (where d.is_first) over (order by d.n) as total from (select z.*, row_number() over (partition by z.unit order by z.n) = 1 as is_first from private.due_questions(me, subject, private.today()) z) d) x where x.total <= 20 or x.n = 1;
  if picked is null then perform app.fail(409, 'Hôm nay môn này không còn câu nào đến hạn'); end if;
  created := private.new_review_set(me, subject, kind, picked, resource, p_client_id, 'Ôn câu đến hạn', null, null);
  return jsonb_build_object('engine', kind, 'id', created);
end $$;

-- Nhiệm vụ hôm nay ----------------------------------------------------------------------------------

-- Chọn câu: khoảng một nửa đến hạn, ba phần mười thuộc dạng cần ôn, còn lại câu mới. Nhóm nào thiếu thì các nhóm sau bù theo thứ tự.
create function private.mission_pick(p_user uuid, p_subject uuid, p_day date, p_full boolean) returns jsonb
language plpgsql stable set search_path = '' as $$
declare r record; total integer := 0; picked jsonb := '[]'; units text[] := '{}'; target integer := case when p_full then 10 else 5 end; quota_due integer := target / 2; quota_weak integer := round(target * 0.3);
begin
  for r in
    with pool as materialized (select * from private.open_questions(p_user, p_subject, p_full)),
    history as materialized (select h.question, h.skill, h.points, h.max_points, h.correct and not h.blank as ok, h.blank, private.local_day(h.answered_at) as day from private.stat_answers(p_user, p_subject) h),
    known as materialized (select h.question, bool_or(not h.blank) as answered, max(h.day) filter (where h.ok) as last_ok from history h group by h.question),
    plan as materialized (select x.question, x.step, x.due from private.notebook_rows(p_user, p_subject) x where x.is_main and x.step between 1 and 4),
    starter as (select count(*) < 10 as is_new from history h where not h.blank),
    weak as materialized (select h.skill from history h where not h.blank and h.skill is not null group by h.skill having count(*) >= 10 and sum(h.points) < 0.7 * sum(h.max_points)),
    -- Chưa đủ dữ liệu thì dựa vào các câu sai của bài đầu vào gần nhất.
    entry as materialized (select distinct i ->> 'topic' as title from (select e.items from private.entry_results e where e.student_id = p_user and e.subject_id = p_subject order by e.created_at desc limit 1) z
      cross join lateral jsonb_array_elements(z.items) i where (select is_new from starter) and not (i ->> 'is_correct')::boolean and i ->> 'topic' is not null),
    grouped as (select p.*, coalesce(k.answered, false) as answered, n.due, n.step, md5(p.question || p_user || p_day) as dice,
        case when n.due <= p_day then 1
          when n.question is not null or k.last_ok > p_day - 14 then null
          when p.skill in (select skill from weak) or p.topic_title in (select title from entry) or p.skill_title in (select title from entry) then 2
          when not coalesce(k.answered, false) then 3 else 4 end as grp
      from pool p left join known k on k.question = p.question left join plan n on n.question = p.question),
    -- Rải đều các dạng và chuyên đề. Người mới gặp câu dễ trước; câu chưa có độ khó thì lấy trắc nghiệm trước.
    spread as (select g.*, (select is_new from starter) and g.grp >= 2 and case when g.difficulty is null then g.format <> 'single_choice' else g.difficulty > 2 end as is_hard,
        row_number() over (partition by g.grp, case when g.grp = 2 then g.skill else g.topic end, g.answered, g.difficulty > 2, g.format = 'single_choice' order by g.dice) as turn from grouped g where g.grp is not null),
    ranked as (select s.*, row_number() over (order by s.grp, s.due, s.step, s.is_hard, case when s.grp = 2 then s.answered end, case when s.grp > 1 then s.turn end, s.dice) as place from spread s),
    counted as (select c.*, sum(c.size) over (partition by c.grp order by c.place) as so_far from ranked c)
    select c.question, c.pick, c.unit, c.size, c.grp from counted c
      order by case c.grp when 1 then c.so_far > quota_due when 2 then c.so_far > quota_weak when 3 then c.so_far > target - quota_due - quota_weak else true end, c.place
  loop
    exit when total >= target;
    continue when r.unit = any (units) or total + r.size > target;
    total := total + r.size; units := units || r.unit;
    picked := picked || jsonb_build_object('question', r.question, 'pick', r.pick, 'unit', r.unit, 'size', r.size, 'reason', (array['due', 'weak', 'new', 'again'])[r.grp]);
  end loop;
  return (select coalesce(jsonb_agg(x.item || jsonb_build_object('n', x.n) order by x.n), '[]') from (
    select i.item, row_number() over (order by array_position(array['due', 'weak', 'new', 'again'], i.item ->> 'reason'), i.at) as n from jsonb_array_elements(picked) with ordinality i(item, at)) x);
end $$;

create function private.mission_size(p_picks jsonb) returns integer
language sql immutable set search_path = '' as $$ select coalesce(sum((p ->> 'size')::integer), 0)::integer from jsonb_array_elements(p_picks) p $$;

-- Các môn của học sinh theo thứ tự nên giao vào ngày p_day: môn đã hẹn từ hôm trước, môn có từ 5 câu đến hạn (trừ môn vừa giao hôm trước), rồi môn lâu chưa giao nhất.
-- Chưa chọn môn thì lấy Toán và các môn đã làm bài.
create function private.mission_subjects(p_user uuid, p_day date) returns table (subject_id uuid, code text, n bigint)
language sql stable set search_path = '' as $$
  with chosen as (select s.id, s.code, s.position from public.subjects s where s.status <> 'hidden' and (s.code = 'toan'
      or case when exists (select 1 from private.study_choices c where c.student_id = p_user) then s.code in (select unnest(c.subjects) from private.study_choices c where c.student_id = p_user)
        else s.id in (select a.subject_id from private.stat_attempts(p_user) a where a.submitted_at is not null) end)),
  given as (select m.subject_id, max(m.day) as last from private.missions m where m.student_id = p_user and m.day < p_day group by m.subject_id),
  before as (select m.next_subject_id as id from private.missions m where m.student_id = p_user and m.day = p_day - 1),
  scored as (select c.*, g.last, (select count(*) from private.notebook_rows(p_user, c.id) r where r.is_main and r.step between 1 and 4 and r.due <= p_day and not r.withdrawn) as due from chosen c left join given g on g.subject_id = c.id)
  select s.id, s.code, row_number() over (order by coalesce(s.id = (select id from before), false) desc, s.due >= 5 and s.last is distinct from p_day - 1 desc, s.last nulls first, s.due desc, s.position) from scored s
$$;

-- Dòng nhiệm vụ của hôm nay, tạo khi học sinh mở lần đầu trong ngày. Chưa bắt đầu mà quyền học đổi hoặc có câu bị thu hồi thì chọn lại, vẫn giữ môn.
create function private.today_mission(p_user uuid, p_check boolean default false) returns private.missions
language plpgsql set search_path = '' as $$
declare m private.missions; s record; full_now boolean; new_picks jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select * into m from private.missions x where x.student_id = p_user and x.day = private.today();
  if found then
    if m.attempt_id is not null then return m; end if;
    full_now := private.has_subject(p_user, m.subject_id);
    if m.is_full = full_now and not (p_check and exists (select 1 from jsonb_array_elements(m.picks) p where not exists (select 1 from private.open_questions(p_user, m.subject_id, full_now) o where o.pick = p ->> 'pick'))) then return m; end if;
    new_picks := private.mission_pick(p_user, m.subject_id, m.day, full_now);
    if private.mission_size(new_picks) >= 3 then
      update private.missions x set picks = new_picks, is_full = full_now, engine = private.subject_engine(x.subject_id) where x.student_id = p_user and x.day = m.day returning * into m;
      return m;
    end if;
    delete from private.missions x where x.student_id = p_user and x.day = m.day;
  end if;
  for s in select * from private.mission_subjects(p_user, private.today()) x order by x.n loop
    full_now := private.has_subject(p_user, s.subject_id);
    new_picks := private.mission_pick(p_user, s.subject_id, private.today(), full_now);
    if private.mission_size(new_picks) >= 3 then
      insert into private.missions (student_id, day, subject_id, engine, is_full, picks) values (p_user, private.today(), s.subject_id, private.subject_engine(s.subject_id), full_now, new_picks) returning * into m;
      return m;
    end if;
  end loop;
  return null;
end $$;

-- Bộ câu lấy bằng mã học thì chỉ mở được khi mã học còn hiệu lực.
create function private.mission_open(p_attempt uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select not m.is_full or private.has_subject(m.student_id, m.subject_id) from private.missions m where m.attempt_id = p_attempt), false)
$$;

create function private.mission_view(m private.missions) returns jsonb
language plpgsql stable set search_path = '' as $$
declare a record; state text := 'ready';
begin
  if m.student_id is null then return '{"state": "empty"}'; end if;
  if m.attempt_id is not null then
    select x.submitted_at is not null as done into a from private.study_attempts x where x.id = m.attempt_id;
    state := case when a.done then 'done' when private.mission_open(m.attempt_id) then 'doing' else 'locked' end;
  end if;
  return jsonb_build_object('state', state, 'subject', (select s.code from public.subjects s where s.id = m.subject_id), 'count', private.mission_size(m.picks), 'is_full', m.is_full,
    'mix', (select jsonb_object_agg(g.reason, g.n) from (select p ->> 'reason' as reason, sum((p ->> 'size')::integer) as n from jsonb_array_elements(m.picks) p group by 1) g),
    'attempt', case when state in ('doing', 'done') then jsonb_build_object('engine', m.engine, 'id', m.attempt_id) end,
    'choices', case when state = 'ready' and not m.has_switched then (select coalesce(jsonb_agg(x.code order by x.n), '[]') from private.mission_subjects(m.student_id, m.day) x where x.subject_id <> m.subject_id) else '[]' end,
    'tomorrow', (select s.code from public.subjects s where s.id = m.next_subject_id));
end $$;

-- Trạng thái: ready, doing, done, locked (mất quyền giữa chừng), empty (chưa đủ câu để giao).
create function public.mission_today() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); m private.missions; s record;
begin
  m := private.today_mission(me);
  -- Làm xong thì hẹn luôn môn của ngày mai và giữ lời hẹn đó.
  if m.attempt_id is not null and m.next_subject_id is null and exists (select 1 from private.study_attempts a where a.id = m.attempt_id and a.submitted_at is not null) then
    for s in select * from private.mission_subjects(me, m.day + 1) x order by x.n loop
      if private.mission_size(private.mission_pick(me, s.subject_id, m.day + 1, private.has_subject(me, s.subject_id))) >= 3 then
        update private.missions x set next_subject_id = s.subject_id where x.student_id = me and x.day = m.day returning * into m;
        exit;
      end if;
    end loop;
  end if;
  return private.mission_view(m);
end $$;

create function public.switch_mission(p_subject text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); m private.missions; full_now boolean; new_picks jsonb;
begin
  m := private.today_mission(me);
  if m.student_id is null then perform app.fail(409, 'Hôm nay chưa có nhiệm vụ để đổi môn'); end if;
  if m.subject_id = subject then return private.mission_view(m); end if;
  if m.attempt_id is not null then perform app.fail(409, 'Bạn đã bắt đầu nhiệm vụ hôm nay nên không đổi môn được nữa'); end if;
  if m.has_switched then perform app.fail(409, 'Mỗi ngày đổi môn được một lần'); end if;
  if not exists (select 1 from private.mission_subjects(me, m.day) x where x.subject_id = subject) then perform app.fail(400, 'Môn này không nằm trong các môn bạn đã chọn'); end if;
  full_now := private.has_subject(me, subject);
  new_picks := private.mission_pick(me, subject, m.day, full_now);
  if private.mission_size(new_picks) < 3 then perform app.fail(409, 'Môn này chưa đủ câu để giao nhiệm vụ. Bạn chọn môn khác nhé'); end if;
  update private.missions x set subject_id = subject, engine = private.subject_engine(subject), is_full = full_now, picks = new_picks, has_switched = true where x.student_id = me and x.day = m.day returning * into m;
  return private.mission_view(m);
end $$;

create function public.start_mission(p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); m private.missions; created uuid;
begin
  m := private.today_mission(me, true);
  if m.student_id is null then perform app.fail(409, 'Hôm nay chưa đủ câu để giao nhiệm vụ'); end if;
  if m.attempt_id is null then
    created := private.new_review_set(me, m.subject_id, m.engine, m.picks, m.engine || ':mission:' || (select s.code from public.subjects s where s.id = m.subject_id), p_client_id,
      'Nhiệm vụ ngày ' || to_char(m.day, 'DD/MM'), null, null, 'mission');
    update private.missions x set attempt_id = created where x.student_id = me and x.day = m.day returning * into m;
  elsif not private.mission_open(m.attempt_id) and not exists (select 1 from private.study_attempts a where a.id = m.attempt_id and a.submitted_at is not null) then
    perform app.fail(403, 'Mã học của môn này đã hết hiệu lực nên bộ câu này đang khóa');
  end if;
  return jsonb_build_object('engine', m.engine, 'id', m.attempt_id);
end $$;

-- Bản đồ chuyên đề ----------------------------------------------------------------------------------

-- Trạng thái theo 20 và 10 câu trả lời gần nhất của chuyên đề. Định nghĩa ở docs/STATISTICS.md.
create function private.topic_level(p_answered bigint, p_last10 numeric, p_last20 numeric) returns text
language sql immutable set search_path = '' as $$
  select case when p_answered < 10 then 'unknown' when p_last10 < 0.7 then 'review' when p_last10 >= 0.85 and p_last20 >= 0.85 then 'solid' else 'rising' end
$$;

create function public.topic_map(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); my_subject uuid := private.stat_subject(p_subject); bank text := private.subject_engine(my_subject); my_track text := private.subject_track(me, my_subject);
begin
  return (with catalog as (select c.resource_id, c.title, c.position from private.topic_catalog(my_subject) c where c.release_state = 'released' and split_part(c.resource_id, ':', 1) = bank),
    -- Môn không có chuyên đề thì dùng dạng bài.
    listed as (select * from catalog union all
      select private.skill_resource(k.id), k.name_vi, row_number() over (order by k.id)::integer from private.thpt_skills k where bank = 'reading' and not exists (select 1 from catalog)
        and exists (select 1 from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id where q.skill = k.id and e.status = 'published' and c.subject_id = my_subject)),
    answers as materialized (select h.topic, h.points, h.max_points, row_number() over (partition by h.topic order by h.answered_at desc, h.attempt_id desc, h.position desc) as n from private.stat_answers(me, my_subject) h where not h.blank),
    rates as (select a.topic, count(*) as answered, sum(a.points) filter (where a.n <= 10) / nullif(sum(a.max_points) filter (where a.n <= 10), 0) as last10, sum(a.points) filter (where a.n <= 20) / nullif(sum(a.max_points) filter (where a.n <= 20), 0) as last20
      from answers a group by a.topic)
    select coalesce(jsonb_agg(jsonb_build_object('resource_id', l.resource_id, 'title', l.title, 'state', private.topic_level(coalesce(r.answered, 0), r.last10, r.last20), 'answered', coalesce(r.answered, 0), 'last10', round(r.last10, 2), 'last20', round(r.last20, 2),
      'access', private.study_access(l.resource_id), 'is_skill', l.resource_id like 'reading:topic:%' and not exists (select 1 from catalog),
      'course', (select c.code from public.topics t cross join lateral private.topic_courses(t.id) c where l.resource_id = 'standard:topic:' || t.code and c.status = 'active' order by c.position limit 1)) order by l.position, l.resource_id), '[]')
    from listed l left join rates r on r.topic = l.resource_id left join public.topics t on l.resource_id = 'standard:topic:' || t.code and t.subject_id = my_subject
    where t.track is null or my_track is null or t.track = my_track);
end $$;

-- Chuyên đề nên học thêm sau nhiệm vụ: chuyên đề cần ôn có tỉ lệ thấp nhất mà học sinh được mở, không có thì chuyên đề chưa học.
create function private.next_topic(p_user uuid, p_subject uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare item jsonb;
begin
  select x into item from jsonb_array_elements(public.topic_map((select s.code from public.subjects s where s.id = p_subject))) x
    where x ->> 'state' = 'review' and x -> 'access' ->> 'access_reason' = 'ok' order by (x ->> 'last10')::numeric, x ->> 'resource_id' limit 1;
  if item is null then return private.next_study(p_user, p_subject, private.subject_engine(p_subject) || ':topic:'); end if;
  return jsonb_build_object('resource_id', item ->> 'resource_id', 'title', item ->> 'title', 'kind', 'topic', 'module',
    (select m.code from public.course_modules m join public.courses c on c.id = m.course_id join public.topics t on t.id = m.topic_id where item ->> 'resource_id' = 'standard:topic:' || t.code and c.status = 'active' order by c.position, m.position limit 1),
    'course', item ->> 'course', 'is_skill', item ->> 'resource_id' like 'reading:topic:%' and not exists (select 1 from private.thpt_exams e where e.kind = 'topic' and e.id = split_part(item ->> 'resource_id', ':', 3)));
end $$;

-- Tên của bộ câu ở kho thpt_*: bảng này không có cột tên.
create function private.set_title(p_origin text, p_resource text, p_source uuid, p_started timestamptz) returns text
language sql stable set search_path = '' as $$
  select case when p_origin = 'mission' then 'Nhiệm vụ ngày ' || to_char(private.local_day(p_started), 'DD/MM') when p_resource like '%:review:due:%' then 'Ôn câu đến hạn' when p_source is not null then 'Sửa câu sai' end
$$;

-- Các hàm có sẵn: tên bộ câu, khóa nhiệm vụ khi mất quyền, kết quả nhiệm vụ, không đưa nhiệm vụ vào bảng điểm lớp ---------
do $patch$
declare p record; body text;
begin
  for p in select * from (values
    ('private.stat_attempts(uuid)', $a$case when a.origin_attempt is not null then 'Sửa câu sai' end$a$, 'private.set_title(a.origin, a.resource_id, a.origin_attempt, a.started_at)'),
    ('private.thpt_render(uuid)', $a$case when a.origin_attempt is not null then 'Sửa câu sai' end$a$, 'private.set_title(a.origin, a.resource_id, a.origin_attempt, a.started_at)'),
    ('private.recent_attempts(uuid,integer)', $a$coalesce(e.title, 'Luyện tập: ' || f.name_vi), 'kind', a.mode,$a$, $b$coalesce(e.title, private.set_title(a.origin, a.resource_id, a.origin_attempt, a.started_at), 'Luyện tập: ' || f.name_vi), 'kind', a.mode, 'origin', a.origin,$b$),
    ('public.class_board(uuid,text,date,date)', $a$a.kind <> 'review'$a$, $b$a.kind not in ('review', 'mission')$b$),
    ('public.admin_attempts(text,text,integer)', $a$split_part(coalesce(a.resource_id, ''), ':', 2) <> 'review'$a$, $b$split_part(coalesce(a.resource_id, ''), ':', 2) not in ('review', 'mission')$b$),
    ('public.attempt_content(uuid)', $a$return private.attempt_header(t); end if;$a$, $b$return private.attempt_header(t); end if;
  if t.origin = 'mission' and not private.mission_open(t.id) then perform app.fail(403, 'Mã học của môn này đã hết hiệu lực nên bộ câu này đang khóa'); end if;$b$),
    ('public.thpt_get_attempt(uuid)', $a$perform private.thpt_close_expired(a.user_id);$a$, $b$perform private.thpt_close_expired(a.user_id);
  if a.origin = 'mission' and a.submitted_at is null and not private.mission_open(a.id) then perform app.fail(403, 'Mã học của môn này đã hết hiệu lực nên bộ câu này đang khóa'); end if;$b$),
    ('public.result_review(uuid)', $a$if fix = 0 then next := private.next_study(me, s.subject_id, base); end if;$a$, $b$if s.resource_id like '%:mission:%' or s.resource_id like '%:review:due:%' then next := private.next_topic(me, s.subject_id);
    elsif fix = 0 then next := private.next_study(me, s.subject_id, base); end if;$b$),
    ('public.result_review(uuid)', $a$'fix', fix, 'next', next,$a$, $b$'fix', fix, 'next', next, 'mission', (select jsonb_build_object('due', count(*), 'fixed', count(*) filter (where w.correct)) from private.practice_picks p join private.attempt_answers(p_attempt) w on w.question = p.question
      where p.attempt_id = p_attempt and p.reason = 'due' and s.resource_id like '%:mission:%' having s.resource_id like '%:mission:%'),$b$)
  ) x(target, old, new) loop
    body := pg_get_functiondef(p.target::regprocedure);
    if (length(body) - length(replace(body, p.old, ''))) <> length(p.old) then raise exception 'Không vá được %', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.proname in ('review_step', 'review_plan', 'notebook_rows', 'subject_engine', 'subject_track', 'granted_roots', 'has_subject', 'open_questions', 'due_questions', 'new_review_set', 'set_mistake_reason', 'start_due_practice',
        'mission_pick', 'mission_size', 'mission_subjects', 'today_mission', 'mission_open', 'mission_view', 'mission_today', 'switch_mission', 'start_mission', 'topic_level', 'topic_map', 'next_topic', 'set_title') loop
    execute format('revoke all on routine %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.set_mistake_reason(uuid, integer, text), public.start_due_practice(text, uuid), public.mission_today(), public.switch_mission(text), public.start_mission(uuid), public.topic_map(text) to authenticated;
