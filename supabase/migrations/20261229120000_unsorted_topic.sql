-- Chuyên đề tạm "Chưa phân chuyên đề" (mã chua-phan-loai) là chỗ để câu chưa phân loại của năm môn, không phải chuyên đề để học.
-- Học sinh không thấy nó ở mục luyện theo chuyên đề, thống kê, lộ trình. Câu của nó vào mục "Câu chưa xếp chuyên đề" riêng của từng môn (<mã môn>-khac),
-- vì năm môn dùng chung một mã, để nguyên thì mã tài nguyên của môn này trỏ nhầm sang môn khác.
-- Quay lại: chạy lại các hàm này theo migration trước. Không đổi dữ liệu.

create or replace function private.topic_root(target_topic uuid) returns text
language sql stable set search_path = '' as $$
  with recursive up as (select id, parent_id, code from public.topics where id = target_topic
    union all select t.id, t.parent_id, t.code from public.topics t join up on t.id = up.parent_id)
  select code from up where parent_id is null and code <> 'chua-phan-loai' limit 1
$$;

create or replace function private.stat_answers(p_user uuid, p_subject uuid default null) returns table (attempt_id uuid, subject_id uuid, question text, topic text, skill text, skill_title text, format text,
  points numeric, max_points numeric, correct boolean, blank boolean, answered_at timestamptz, "position" integer)
language sql stable set search_path = '' set join_collapse_limit = 1 as $$
  with attempts as materialized (select a.* from private.stat_attempts(p_user) a where a.submitted_at is not null and (p_subject is null or a.subject_id = p_subject)),
  opened as materialized (select a.* from attempts a where a.engine = 'standard' and app.answers_open(a.id)),
  topics as materialized (select t.id, t.code, t.title, 'standard:topic:' || private.topic_root(t.id) as resource from public.topics t where t.code <> 'chua-phan-loai'),
  skills as materialized (select k.id, k.name_vi, private.skill_resource(k.id) as resource from private.thpt_skills k)
  select a.id, a.subject_id, q.id::text, t.resource, t.code, t.title, q.type, g.points, private.max_points(q.type, i.scoring), g.is_correct,
      private.is_blank(r.answer), a.submitted_at, i.position
    from opened a join private.attempt_items i on i.attempt_id = a.id
    join public.response_grades g on g.attempt_item_id = i.id left join public.responses r on r.attempt_item_id = i.id
    join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id
    left join private.question_topics qt on qt.question_id = q.id and qt.is_primary left join topics t on t.id = qt.topic_id
  union all
  select a.id, a.subject_id, coalesce(q.copied_from, q.id), k.resource, q.skill, k.name_vi,
      case s.type when 'true_false' then 'true_false_group' when 'short_answer' then 'short_answer' else 'single_choice' end,
      coalesce(x.points, 0), private.thpt_max_points(s.type, t.scoring, t.points_per_question), coalesce(x.is_correct, false), coalesce(x.choice, '') in ('', '----'), a.submitted_at, u.n::integer
    from attempts a join private.thpt_attempts t on t.id = a.id cross join lateral unnest(t.question_ids) with ordinality u(id, n)
    join private.thpt_questions q on q.id = u.id join private.thpt_sections s on s.id = q.section_id join skills k on k.id = q.skill
    left join private.thpt_attempt_answers x on x.attempt_id = t.id and x.question_id = q.id
    where a.engine = 'reading' and t.answer_key ? q.id
$$;

create or replace function private.topic_catalog(p_subject uuid) returns table (resource_id text, title text, release_state text, "position" integer)
language sql stable set search_path = '' as $$
  select r.id, i.title, i.release_state, r.pos::integer from (
    select 'reading:topic:' || e.id as id, e.sort as pos from private.thpt_exams e join public.courses c on c.id = e.course_id
      where e.kind = 'topic' and c.subject_id = p_subject and c.status <> 'archived' and e.id !~ '-AN$'
    union all select 'standard:topic:' || t.code, 100000 + t.position from public.topics t where t.subject_id = p_subject and t.parent_id is null and t.code <> 'chua-phan-loai'
      and exists (select 1 from private.topic_courses(t.id) c where c.status <> 'archived')) r cross join lateral private.resource_info(r.id) i
$$;

create or replace function public.course_outline(p_course text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.courses;
begin
  perform app.require_user();
  select * into c from public.courses where code = p_course and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy khóa học'); end if;
  return jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'is_open', c.status = 'active',
    'has_access', private.has_course_access(c),
    'has_practice', c.kind = 'exam' and exists (select 1 from public.course_topics ct join public.topics t on t.id = ct.topic_id where ct.course_id = c.id and t.code <> 'chua-phan-loai'),
    'subject', (select code from public.subjects where id = c.subject_id),
    'modules', (select coalesce(jsonb_agg(private.module_payload(m) order by m.position), '[]')
                from public.course_modules m where m.course_id = c.id));
end $$;

create or replace function public.practice_options(p_course text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); c public.courses; allowed boolean;
begin
  select * into c from public.courses where code = p_course and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy khóa học'); end if;
  allowed := private.has_course_access(c);
  return jsonb_build_object('code', c.code, 'title', c.title, 'subject', (select code from public.subjects where id = c.subject_id),
    'is_open', c.status = 'active', 'has_access', allowed, 'can_preview', app.is_admin(),
    'open_attempt', (select t.id from public.attempts t where t.student_id = me and t.kind = 'practice' and t.status = 'in_progress' and t.settings ->> 'course' = c.code limit 1),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'title', t.title, 'parent', parent.code) order by t.position, t.code), '[]')
      from public.course_topics ct cross join lateral private.topic_tree(ct.topic_id) as tree(id) join public.topics t on t.id = tree.id
      left join public.topics parent on parent.id = t.parent_id where ct.course_id = c.id and t.code <> 'chua-phan-loai'),
    'pool', case when allowed then private.pool_counts(c.id, false, me) else '[]' end,
    'preview_pool', case when app.is_admin() then private.pool_counts(c.id, true, me) else '[]' end);
end $$;

create or replace function public.my_skills(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.correct_units::numeric / x.total_units, x.total_units desc), '[]') from (
    select t.code, t.title, p.title as topic, c.title as chapter, count(*) as questions, max(a.submitted_at) as last_at,
      sum(case when q.type = 'true_false_group' then (select count(*) from jsonb_each(g.detail -> 'statements') s where s.value = 'true') else g.is_correct::integer end)::integer as correct_units,
      sum(case when q.type = 'true_false_group' then (select count(*) from jsonb_each(g.detail -> 'statements')) else 1 end)::integer as total_units
    from public.attempts a
    join public.response_grades g on g.attempt_id = a.id
    join public.responses r on r.attempt_item_id = g.attempt_item_id and r.answer <> '{}'
    join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id
    join private.question_topics qt on qt.question_id = q.id and qt.is_primary
    join public.topics t on t.id = qt.topic_id left join public.topics p on p.id = t.parent_id left join public.topics c on c.id = p.parent_id
    where a.student_id = me and not a.is_preview and a.subject_id = (select id from public.subjects where code = p_subject)
      and a.status <> 'in_progress' and app.answers_open(a.id) and t.code <> 'chua-phan-loai'
    group by t.code, t.title, p.title, c.title) x);
end $$;

create or replace function public.my_learning() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  perform private.thpt_close_expired(me);
  return jsonb_build_object(
    'name', (select full_name from public.profiles where user_id = me),
    'roles', (select jsonb_agg(role order by role) from public.user_roles where user_id = me),
    'classes', (select coalesce(jsonb_agg(c.name order by c.name), '[]') from public.class_students s
                join public.classes c on c.id = s.class_id where s.student_id = me and s.left_at is null),
    'attempts', private.recent_attempts(me, 30),
    'mistakes', (select coalesce(jsonb_agg(m), '[]') from (
      select s.code as subject, s.name, count(*) filter (where m.mastered_at is null) as remaining, count(*) filter (where m.mastered_at is not null) as mastered
      from public.mistakes m join public.subjects s on s.id = m.subject_id where m.student_id = me group by s.code, s.name, s.position order by s.position) m),
    'topics', (select coalesce(jsonb_agg(p), '[]') from (
      select t.title, p.answered, p.correct from public.topic_progress p join public.topics t on t.id = p.topic_id
      where p.student_id = me and t.code <> 'chua-phan-loai' order by t.position) p));
end $$;
