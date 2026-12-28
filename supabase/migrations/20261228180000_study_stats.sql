-- Thống kê học tập, một cách tính cho cả hai kho bài. Định nghĩa từng chỉ số: docs/STATISTICS.md.
-- Chỉ thêm hàm, không đổi bảng hay dữ liệu.

-- Lượt được tính: bỏ lượt quản trị làm thử và lượt đã bị loại vì tạo trùng.
create function private.stat_attempts(p_user uuid)
returns table (id uuid, engine text, subject_id uuid, resource_id text, kind text, title text, started_at timestamptz, submitted_at timestamptz, state text, score numeric, max_score numeric, pending integer)
language sql stable set search_path = '' as $$
  select x.id, x.engine, x.subject_id, x.resource_id, coalesce(split_part(x.resource_id, ':', 2), 'topic'), x.title, x.started_at, x.submitted_at,
    case when x.submitted_at is null then 'in_progress' when x.score is null then 'pending' else 'graded' end, x.score, x.max_score, x.pending
  from (
    select a.id, 'standard' as engine, a.subject_id, a.resource_id, coalesce(e.title, a.title, 'Luyện lại câu sai') as title, a.started_at,
      case when a.status <> 'in_progress' then coalesce(a.submitted_at, a.updated_at) end as submitted_at, case when a.status <> 'in_progress' then a.score end as score, a.max_score, 0 as pending
      from public.attempts a left join public.exams e on e.id = a.exam_id where a.student_id = p_user and not a.is_preview
    union all
    select a.id, 'reading', f.subject_id, a.resource_id, coalesce(e.title, 'Luyện tập: ' || f.name_vi), a.started_at, a.submitted_at,
      case when a.submitted_at is not null and coalesce(a.pending_count, 0) = 0 then a.score end,
      -- Điểm mỗi câu của bộ luyện là 10 chia số câu, đã làm tròn, nên tổng có thể lệch vài phần nghìn.
      case when abs(m.total - 10) < 0.05 then 10 else m.total end, coalesce(a.pending_count, 0)
      from private.thpt_attempts a left join private.thpt_exams e on e.id = a.exam_id
      left join lateral (select s.name_vi, c.subject_id from private.thpt_questions q join private.thpt_skills s on s.id = q.skill
        join private.thpt_exams x on x.id = q.exam_id join public.courses c on c.id = x.course_id where q.id = a.question_ids[1]) f on true
      cross join lateral (select sum(private.thpt_max_points(s.type, a.scoring, a.points_per_question)) as total
        from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = any (a.question_ids)) m
      where a.user_id = p_user and not a.is_preview) x
  where not exists (select 1 from private.attempt_corrections c where c.attempt_id = x.id and c.reverted_at is null)
$$;

create function private.is_blank(p_answer jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p_answer is null or not exists (select 1 from jsonb_path_query(p_answer, 'strict $.**') x where jsonb_typeof(x) in ('string', 'boolean', 'number') and btrim(x #>> '{}') <> '')
$$;

-- Từng câu đã chấm trong các bài đã nộp và đã được xem đáp án. question là mã câu gốc, nên câu dùng lại ở nhiều đề vẫn là một câu.
create function private.stat_answers(p_user uuid)
returns table (attempt_id uuid, subject_id uuid, question text, topic text, skill text, skill_title text, format text, points numeric, max_points numeric, correct boolean, blank boolean, answered_at timestamptz, "position" integer)
language sql stable set search_path = '' as $$
  select a.id, a.subject_id, q.id::text, 'standard:topic:' || private.topic_root(t.id), t.code, t.title, q.type, g.points, private.max_points(q.type, i.scoring), g.is_correct,
      private.is_blank(r.answer), a.submitted_at, i.position
    from private.stat_attempts(p_user) a join private.attempt_items i on i.attempt_id = a.id
    join public.response_grades g on g.attempt_item_id = i.id left join public.responses r on r.attempt_item_id = i.id
    join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id
    left join private.question_topics qt on qt.question_id = q.id and qt.is_primary left join public.topics t on t.id = qt.topic_id
    where a.engine = 'standard' and a.submitted_at is not null and app.answers_open(a.id)
  union all
  select a.id, a.subject_id, coalesce(q.copied_from, q.id), private.skill_resource(q.skill), q.skill, k.name_vi,
      case s.type when 'true_false' then 'true_false_group' when 'short_answer' then 'short_answer' else 'single_choice' end,
      coalesce(x.points, 0), private.thpt_max_points(s.type, t.scoring, t.points_per_question), coalesce(x.is_correct, false), coalesce(x.choice, '') in ('', '----'), a.submitted_at, u.n::integer
    from private.stat_attempts(p_user) a join private.thpt_attempts t on t.id = a.id cross join lateral unnest(t.question_ids) with ordinality u(id, n)
    join private.thpt_questions q on q.id = u.id join private.thpt_sections s on s.id = q.section_id join private.thpt_skills k on k.id = q.skill
    left join private.thpt_attempt_answers x on x.attempt_id = t.id and x.question_id = q.id
    where a.engine = 'reading' and a.submitted_at is not null and t.answer_key ? q.id
$$;

create function private.local_day(p_time timestamptz) returns date
language sql stable set search_path = '' as $$ select (p_time at time zone 'Asia/Ho_Chi_Minh')::date $$;

-- Chuyên đề phải hoàn thành: theo lộ trình của học sinh; môn chưa bật lộ trình thì mọi chuyên đề đang mở.
create function private.topic_progress_list(p_user uuid, p_subject uuid) returns table (resource_id text, title text, state text, "position" integer)
language sql stable set search_path = '' as $$
  select r.resource_id, r.title, private.topic_state(p_user, r.resource_id), r.position from (
    select i.resource_id, i.title, i.position from private.learning_path_items i
      where i.path_id = private.path_of(p_user, p_subject) and i.required and (private.resource_info(i.resource_id)).release_state = 'released'
    union all select c.resource_id, c.title, c.position from private.topic_catalog(p_subject) c
      where private.path_of(p_user, p_subject) is null and c.release_state = 'released') r
$$;

-- Dùng chung cho học sinh và giáo viên, nên hai bên luôn ra cùng số.
create function private.study_stats(p_user uuid, p_subject uuid, p_from date, p_to date, p_topic text) returns jsonb
language sql stable set search_path = '' as $$
  with attempts as materialized (
    select a.*, private.local_day(coalesce(a.submitted_at, a.started_at)) as day from private.stat_attempts(p_user) a where a.subject_id = p_subject),
  picked as (select * from attempts where (p_from is null or day >= p_from) and (p_to is null or day <= p_to) and (p_topic is null or resource_id = p_topic)),
  history as materialized (
    -- Lần đầu tính trên toàn bộ lịch sử, trước khi lọc ngày.
    select x.*, private.local_day(x.answered_at) as day, not x.blank and row_number() over (partition by x.question, x.blank order by x.answered_at, x.attempt_id, x.position) = 1 as is_first
      from private.stat_answers(p_user) x where x.subject_id = p_subject),
  answers as materialized (
    select h.*, row_number() over (partition by h.question, h.blank order by h.answered_at desc, h.attempt_id desc, h.position desc) = 1 as is_latest,
        row_number() over (partition by h.skill, h.blank order by h.answered_at desc, h.attempt_id desc, h.position desc) <= 10 as is_recent
      from history h where (p_from is null or h.day >= p_from) and (p_to is null or h.day <= p_to) and (p_topic is null or h.topic = p_topic))
  select jsonb_build_object(
    'attempts', (select jsonb_object_agg(k.kind, (select jsonb_build_object('created', count(*), 'submitted', count(*) filter (where p.state <> 'in_progress'), 'pending', count(*) filter (where p.state = 'pending'),
        'graded', count(*) filter (where p.state = 'graded'), 'average', round(avg(p.score * 10 / nullif(p.max_score, 0)) filter (where p.state = 'graded'), 2)) from picked p where p.kind = k.kind)) from (values ('exam'), ('topic')) k(kind)),
    'last_at', (select max(submitted_at) from picked),
    'answers', (select jsonb_build_object('answered', count(*) filter (where not blank), 'blank', count(*) filter (where blank), 'correct', count(*) filter (where not blank and correct),
        'points', coalesce(sum(points) filter (where not blank), 0), 'max_points', coalesce(sum(max_points) filter (where not blank), 0), 'unique', count(distinct question) filter (where not blank),
        'first', jsonb_build_object('answered', count(*) filter (where is_first), 'correct', count(*) filter (where is_first and correct)),
        'again', jsonb_build_object('answered', count(*) filter (where not blank and not is_first), 'correct', count(*) filter (where not blank and not is_first and correct)),
        'latest_correct', count(*) filter (where not blank and is_latest and correct)) from answers),
    'formats', (select coalesce(jsonb_agg(to_jsonb(f) order by f.format desc), '[]') from (
      select format, count(*) as answered, count(*) filter (where correct) as correct, sum(points) as points, sum(max_points) as max_points from answers where not blank group by format) f),
    'skills', (select coalesce(jsonb_agg(to_jsonb(s) order by s.points / nullif(s.max_points, 0), s.skill), '[]') from (
      select skill, skill_title as title, topic, count(*) as answered, count(distinct question) as unique, count(*) filter (where correct) as correct, count(*) filter (where is_latest and correct) as latest_correct,
        sum(points) as points, sum(max_points) as max_points, count(*) filter (where is_recent) as recent, count(*) filter (where is_recent and not correct) as recent_wrong, max(answered_at) as last_at
        from answers where not blank and skill is not null group by skill, skill_title, topic) s),
    'trend', (select coalesce(jsonb_agg(to_jsonb(d) order by d.day, d.kind), '[]') from (
      select day, kind, count(*) as graded, round(avg(score * 10 / nullif(max_score, 0)), 2) as average from picked where state = 'graded' group by day, kind order by day desc, kind limit 20) d),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('resource_id', t.resource_id, 'title', t.title, 'state', t.state,
        'last_at', (select max(a.submitted_at) from attempts a where a.resource_id = t.resource_id)) order by t.position), '[]') from private.topic_progress_list(p_user, p_subject) t),
    'required', private.path_of(p_user, p_subject) is not null)
$$;

create function private.stat_subject(p_subject text) returns uuid
language plpgsql stable set search_path = '' as $$
declare found_id uuid;
begin
  select id into found_id from public.subjects where code = p_subject and status <> 'hidden';
  if found_id is null then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  return found_id;
end $$;

-- Học sinh xem của chính mình. Gợi ý ôn: dạng đã trả lời từ 10 câu, đạt dưới 70% số điểm.
create function public.study_stats(p_subject text, p_from date default null, p_to date default null, p_topic text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); result jsonb;
begin
  perform private.finalize_expired(me);
  perform private.thpt_close_expired(me);
  result := private.study_stats(me, subject, p_from, p_to, p_topic);
  return result || jsonb_build_object('advice', (select coalesce(jsonb_agg(s.item || jsonb_build_object('access', private.study_access(s.item ->> 'topic'),
      'course', (select c.code from public.topics t cross join lateral private.topic_courses(t.id) c where s.item ->> 'topic' = 'standard:topic:' || t.code and c.status = 'active' order by c.position limit 1),
      'module', (select m.code from public.topics t join public.course_modules m on m.topic_id = t.id join public.courses c on c.id = m.course_id
        where s.item ->> 'topic' = 'standard:topic:' || t.code and c.status = 'active' order by c.position, m.position limit 1)) order by s.rate, s.wrong desc), '[]')
    from (select item, (item ->> 'points')::numeric / nullif((item ->> 'max_points')::numeric, 0) as rate, (item ->> 'recent_wrong')::integer as wrong
      from jsonb_array_elements(result -> 'skills') item where (item ->> 'answered')::integer >= 10
        and (item ->> 'points')::numeric < 0.7 * (item ->> 'max_points')::numeric order by 2, 3 desc limit 3) s));
end $$;

-- Lịch sử có phân trang, cùng bộ lọc với study_stats.
create function public.study_history(p_subject text default null, p_from date default null, p_to date default null, p_topic text default null, p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := case when p_subject is not null then private.stat_subject(p_subject) end;
begin
  perform private.finalize_expired(me);
  perform private.thpt_close_expired(me);
  return (with picked as materialized (
      select a.*, s.code as subject from private.stat_attempts(me) a left join public.subjects s on s.id = a.subject_id
        cross join lateral private.local_day(coalesce(a.submitted_at, a.started_at)) d(day)
       where (subject is null or a.subject_id = subject) and (p_from is null or d.day >= p_from) and (p_to is null or d.day <= p_to) and (p_topic is null or a.resource_id = p_topic))
    select jsonb_build_object('total', (select count(*) from picked), 'items', coalesce(jsonb_agg(to_jsonb(p) - 'subject_id' order by p.started_at desc, p.id), '[]'))
      from (select * from picked order by started_at desc, id limit 20 offset greatest(coalesce(p_offset, 0), 0)) p);
end $$;

-- Tổng hợp lớp theo môn: chỉ giáo viên được phân công đúng lớp và đúng môn, hoặc quản trị. Không trả tới trang học sinh.
create function public.class_stats(p_class uuid, p_subject text, p_from date default null, p_to date default null, p_topic text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); student uuid;
begin
  if not (app.is_admin() or app.is_teacher() and exists (select 1 from public.class_teachers t where t.class_id = p_class and t.teacher_id = me and t.subject_id = subject)) then
    perform app.fail(403, 'Bạn không phụ trách môn này của lớp');
  end if;
  for student in select student_id from public.class_students where class_id = p_class and left_at is null loop
    perform private.finalize_expired(student);
    perform private.thpt_close_expired(student);
  end loop;
  return jsonb_build_object('name', (select name from public.classes where id = p_class),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.full_name, 'stats', private.study_stats(p.user_id, subject, p_from, p_to, p_topic)) order by p.full_name, p.user_id), '[]')
      from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = p_class and s.left_at is null));
end $$;

do $$
declare f regprocedure;
begin
  foreach f in array array['private.stat_attempts(uuid)', 'private.stat_answers(uuid)', 'private.is_blank(jsonb)', 'private.local_day(timestamptz)', 'private.topic_progress_list(uuid,uuid)', 'private.study_stats(uuid,uuid,date,date,text)',
      'private.stat_subject(text)', 'public.study_stats(text,date,date,text)', 'public.study_history(text,date,date,text,integer)', 'public.class_stats(uuid,text,date,date,text)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.study_stats(text, date, date, text), public.study_history(text, date, date, text, integer), public.class_stats(uuid, text, date, date, text) to authenticated;
