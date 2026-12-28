-- Trang chủ và trang môn cho học sinh: mỗi môn hai lối vào Chuyên đề và Đề luyện, kèm trạng thái do máy chủ quyết định.
-- Góc học tập thấy bài gần đây của cả hai bộ câu hỏi.

-- Chuyên đề còn thiếu ở ngân hàng chung cần mã học phần để dẫn học sinh tới đúng trang.
create or replace function private.missing_topics(p_user uuid, p_subject uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('resource_id', i.resource_id, 'title', i.title, 'state', s.state,
      'module', (select m.code from public.course_modules m join public.courses c on c.id = m.course_id join public.topics t on t.id = m.topic_id
        where i.resource_id = 'standard:topic:' || t.code and c.status = 'active' order by c.position, m.position limit 1)) order by i.position), '[]')
  from private.learning_path_items i cross join lateral (select private.topic_state(p_user, i.resource_id) as state) s
  where i.path_id = private.path_of(p_user, p_subject) and i.required and s.state <> 'done' and (private.resource_info(i.resource_id)).release_state = 'released'
$$;

-- Số chuyên đề hoặc đề đã phát hành trong khóa, và số mục người gọi được học.
create function private.course_units(c public.courses, out units integer, out granted integer)
language sql stable set search_path = '' as $$
  select count(*)::integer, (count(*) filter (where ok))::integer from (
    select private.thpt_can_access(auth.uid(), e.id) as ok from private.thpt_exams e where c.engine = 'reading' and e.course_id = c.id and e.kind = c.kind and e.status = 'published'
    union all select app.has_module_access(m.id) from public.course_modules m where c.engine = 'standard' and c.kind = 'topic' and m.course_id = c.id
      and (exists (select 1 from public.lessons l where l.module_id = m.id and l.status = 'published') or exists (select 1 from public.exams e where e.module_id = m.id and e.status = 'published'))
    union all select app.has_exam_access(e.id) from public.exams e where c.engine = 'standard' and c.kind = 'exam' and e.course_id = c.id and e.parent_exam_id is null and e.status = 'published') x
$$;

-- Khách gọi được: chỉ thấy tên khóa và số lượng đã phát hành.
-- state: preparing (chưa có gì để học), guest, resume (có bài dở), code (chưa có quyền), locked (còn thiếu chuyên đề), open.
-- style = 'skills': môn chưa có khóa chuyên đề nhưng luyện được theo dạng bài lấy từ khóa đề.
create function public.study_home(p_subject text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with listed as (
    select s.id as subject_id, s.code as subject, c.kind, c.kind as own_kind, c.code, c.title, c.engine, c.status, c.position, u.units, u.granted
      from public.subjects s join public.courses c on c.subject_id = s.id cross join lateral private.course_units(c) u
      where s.status <> 'hidden' and c.status <> 'archived' and (p_subject is null or s.code = p_subject)),
  offered as (
    select * from listed union all
    select l.subject_id, l.subject, 'topic', 'skills', l.code, l.title, l.engine, l.status, l.position, l.units, l.granted from listed l
      where l.kind = 'exam' and l.engine = 'reading' and not exists (select 1 from listed t where t.subject_id = l.subject_id and t.kind = 'topic')),
  main as (
    select distinct on (subject_id, kind) * from offered
      order by subject_id, kind, (status = 'active' and units > 0) desc, granted > 0 desc, engine = 'reading' desc, position),
  open_work as (
    select distinct on (i.subject_id, split_part(a.resource_id, ':', 2)) i.subject_id, split_part(a.resource_id, ':', 2) as kind, a.id, i.title,
        exists (select 1 from private.thpt_attempts t where t.id = a.id) as is_reading
      from private.study_attempts a cross join lateral private.resource_info(a.resource_id) i
      where a.user_id = auth.uid() and a.is_open and not a.is_preview order by i.subject_id, split_part(a.resource_id, ':', 2), a.started_at desc)
  select coalesce(jsonb_agg(jsonb_build_object('subject', m.subject, 'kind', m.kind, 'style', m.own_kind, 'course', m.code, 'engine', m.engine, 'units', m.units, 'granted', m.granted,
      'missing', x.missing, 'resume', case when w.id is not null then jsonb_build_object('id', w.id, 'title', w.title, 'engine', case when w.is_reading then 'reading' else 'standard' end) end,
      'state', case when m.status <> 'active' or m.units = 0 then 'preparing' when auth.uid() is null then 'guest' when w.id is not null then 'resume'
        when m.granted = 0 then 'code' when x.missing > 0 then 'locked' else 'open' end) order by m.subject, m.kind desc), '[]')
  from main m left join open_work w on w.subject_id = m.subject_id and w.kind = m.kind
  cross join lateral (select case when m.kind = 'exam' and m.granted > 0 then jsonb_array_length(coalesce(private.missing_topics(auth.uid(), m.subject_id), '[]')) else 0 end as missing) x
$$;

-- Bài gần đây của cả hai bộ câu hỏi. engine quyết định trang mở bài.
create function private.recent_attempts(p_user uuid, p_limit integer) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(z.item order by z.started_at desc), '[]') from (
    select * from (
      select a.started_at, private.attempt_header(a) || jsonb_build_object('engine', 'standard', 'score', a.score, 'max_score', a.max_score, 'pending', 0) as item
        from public.attempts a where a.student_id = p_user and not a.is_preview
      union all
      select a.started_at, jsonb_build_object('engine', 'reading', 'id', a.id, 'title', coalesce(e.title, 'Luyện tập: ' || f.name_vi), 'kind', a.mode, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
          'status', case when a.submitted_at is null then 'in_progress' else 'submitted' end, 'score', a.score, 'max_score', 10, 'pending', coalesce(a.pending_count, 0),
          'subject', (select s.code from public.courses c join public.subjects s on s.id = c.subject_id where c.id = (select x.course_id from private.thpt_exams x where x.id = f.exam_id)))
        from private.thpt_attempts a left join private.thpt_exams e on e.id = a.exam_id
        left join lateral (select s.name_vi, q.exam_id from private.thpt_questions q join private.thpt_skills s on s.id = q.skill where q.id = a.question_ids[1]) f on true
        where a.user_id = p_user and not a.is_preview) y order by started_at desc limit p_limit) z
$$;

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
      where p.student_id = me order by t.position) p));
end $$;

-- Dạng bài và trang chuyên đề kèm quyền học, số lượt còn lại.
create or replace function public.thpt_skill_list(p_subject text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return (select jsonb_agg(jsonb_build_object('id', s.id, 'subject', s.subject, 'type', s.type, 'name', s.name_vi, 'access', private.study_access(private.skill_resource(s.id)),
      'question_count', (select count(*) from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id
                         where q.skill = s.id and q.copied_from is null and not q.skill_auto and e.status = 'published' and private.thpt_can_access(u, e.id))) order by s.sort)
    from private.thpt_skills s where p_subject is null or s.subject = p_subject);
end $$;

create or replace function public.module_detail(p_module text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.course_modules; c public.courses;
begin
  perform app.require_user();
  select * into m from public.course_modules where code = p_module;
  if not found then perform app.fail(404, 'Không tìm thấy chuyên đề'); end if;
  select * into c from public.courses where id = m.course_id;
  if c.status = 'archived' then perform app.fail(404, 'Không tìm thấy chuyên đề'); end if;
  return private.module_payload(m) || jsonb_build_object(
    'course', jsonb_build_object('code', c.code, 'title', c.title, 'is_open', c.status = 'active',
      'subject', (select code from public.subjects where id = c.subject_id)),
    -- Luyện ngẫu nhiên trong chuyên đề: dùng khóa đang mở nào có kho câu của chuyên đề này.
    'practice', (select jsonb_build_object('course', x.code, 'topic', t.code, 'access', private.study_access('standard:topic:' || private.topic_root(t.id))) from public.course_topics ct
      join public.courses x on x.id = ct.course_id join public.topics t on t.id = m.topic_id where x.status = 'active' and ct.topic_id = m.topic_id order by x.id = c.id desc, x.position limit 1),
    'lesson_list', (select coalesce(jsonb_agg(jsonb_build_object('code', l.code, 'title', l.title,
        'state', case when l.status <> 'published' then 'draft' when app.has_module_access(m.id) then 'open' else 'locked' end,
        'is_done', exists (select 1 from public.lesson_progress p where p.lesson_id = l.id and p.student_id = app.current_user_id())
      ) order by l.position), '[]') from public.lessons l where l.module_id = m.id),
    -- Danh sách đề dài thì tải theo trang bằng list_exams.
    'exam_list', case when c.kind = 'topic' then (select coalesce(jsonb_agg(private.exam_card(e) order by e.position, e.code), '[]')
      from public.exams e where e.module_id = m.id and e.status <> 'archived'
        and (e.parent_exam_id is null or e.status = 'published')) else '[]' end);
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.study_home(text) from public;
grant execute on function public.study_home(text) to anon, authenticated;
