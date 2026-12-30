-- Hoàn tác 20261230140000_programs.sql: bỏ kỳ thi riêng và đề trọn bộ. Bài đã làm và điểm giữ nguyên, thành bài làm riêng từng phần.
-- Các môn của kỳ thi chuyển sang trạng thái ẩn, câu hỏi và đề con không bị xóa.
begin;
do $$ begin
  if exists (select 1 from public.exam_set_attempts a where a.status = 'in_progress') then raise exception 'Còn lượt trọn bộ đang làm dở'; end if;
end $$;
update public.subjects set status = 'hidden' where program_id is not null;
drop policy read_subjects on public.subjects;
create policy read_subjects on public.subjects for select to authenticated using (
  (select app.current_user_id()) is not null and (status <> 'hidden' or (select app.is_staff())));
drop trigger guard_set_exam on public.exams;

-- Các hàm trở về bản trước.
CREATE OR REPLACE FUNCTION public.admin_free_exams()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('subject', s.code, 'track', k.track, 'current', f.resource_id, 'updated_at', f.updated_at,
      'problem', case when f.resource_id is not null then private.free_problem(s.id, f.resource_id) end, 'options', o.list,
      'trial', case when t.subject_id is not null then jsonb_build_object('questions', to_jsonb(t.questions), 'minutes', t.minutes,
        'problems', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question, 'problem', p.problem)), '[]') from private.trial_problems(t.subject_id, t.engine, t.questions) p)) end) order by s.position, k.track), '[]')
    from public.subjects s cross join lateral (select x.track from private.trial_sets x where x.subject_id = s.id union select x.track from private.free_exams x where x.subject_id = s.id union select '' where not exists (select 1 from private.trial_sets x where x.subject_id = s.id union all select 1 from private.free_exams x where x.subject_id = s.id)) k
    left join private.free_exams f on f.subject_id = s.id and f.track = k.track left join private.trial_sets t on t.subject_id = s.id and t.track = k.track
    cross join lateral (select jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'title', x.title) order by x.sort, x.code) as list from (
      select 'reading:exam:' || e.id as id, e.id as code, e.title, e.sort::integer as sort from private.thpt_exams e join public.courses c on c.id = e.course_id
        where c.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and c.status = 'active' and e.id not like '%-AN'
      union all select 'standard:exam:' || e.code, e.code, e.title, e.position from public.exams e left join public.courses c on c.id = e.course_id
        where e.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and e.mode = 'fixed' and e.parent_exam_id is null and coalesce(c.status, 'active') = 'active') x) o
    where s.status <> 'hidden' and (o.list is not null or f.resource_id is not null or t.subject_id is not null));
end $function$;
CREATE OR REPLACE FUNCTION app.answers_open(target_attempt uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.attempts t
    left join public.exams e on e.id = t.exam_id
    left join public.assignments a on a.id = t.assignment_id
    where t.id = target_attempt and t.status <> 'in_progress'
      and exists (select 1 from public.responses r where r.attempt_id = t.id and r.answer <> '{}')
      and (t.kind = 'practice' or e.answer_policy = 'after_submit'
        or (e.answer_policy = 'after_due' and a.due_at < now())
        or a.answers_released_at <= now() or e.answers_released_at <= now()))
$function$;
CREATE OR REPLACE FUNCTION app.has_exam_access(target_exam uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.has_exam_rule(target_exam) or private.is_free((select 'standard:exam:' || e.code from public.exams e where e.id = target_exam))
$function$;
CREATE OR REPLACE FUNCTION app.has_rule(target_subject uuid, target_course uuid, target_topic uuid, target_exam uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.access_rules r
    where (r.subject_id = target_subject or r.course_id = target_course or r.topic_id = target_topic or r.exam_id = target_exam)
      and now() >= r.starts_at and (r.expires_at is null or now() < r.expires_at)
      and (r.student_id = app.current_user_id()
        or r.class_id in (select s.class_id from public.class_students s where s.student_id = app.current_user_id() and s.left_at is null)))
$function$;
CREATE OR REPLACE FUNCTION public.course_catalog(p_subject text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'code', c.code, 'title', c.title, 'kind', c.kind, 'engine', c.engine, 'is_open', c.status = 'active',
      'has_access', c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null),
      'modules', case c.engine when 'reading' then b.topics else (select count(*) from public.course_modules m where m.course_id = c.id) end,
      'lessons', case c.engine when 'reading' then (select count(*) from private.thpt_lessons l join private.thpt_exams e on e.id = l.exam_id where e.course_id = c.id and e.status = 'published')
        else (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id) end,
      'exams', case c.engine when 'reading' then b.exams
        else (select count(*) from public.exams e where e.course_id = c.id and e.parent_exam_id is null and e.status <> 'archived' and (e.restricted_at is null or app.is_admin())) end,
      'questions', case c.engine when 'reading' then b.questions
        else (select count(*) from private.exam_items i join public.exams e on e.id = i.exam_id
              where e.course_id = c.id and e.parent_exam_id is null and i.included and (e.restricted_at is null or app.is_admin())) end
    ) order by c.position, c.title), '[]')
  from public.courses c join public.subjects s on s.id = c.subject_id
  cross join lateral (select count(*) filter (where e.kind = 'topic') as topics, count(*) filter (where e.kind = 'exam') as exams, coalesce(sum(e.question_count), 0) as questions
    from private.thpt_exams e where e.course_id = c.id and e.status = 'published') b
  where s.code = p_subject and s.status <> 'hidden' and c.status <> 'archived'
$function$;
CREATE OR REPLACE FUNCTION public.exam_intro(p_exam text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.exams; me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  select * into e from public.exams where code = p_exam and status <> 'archived' and (restricted_at is null or app.is_admin());
  if not found then perform app.fail(404, 'Không tìm thấy bài'); end if;
  return private.exam_card(e) || jsonb_build_object(
    'can_preview', app.is_admin(), 'is_generated', e.mode = 'generated',
    'max_attempts', e.max_attempts, 'answer_policy', e.answer_policy,
    'total_points', (select sum(private.max_points(coalesce(s.question_type, 'single_choice'), s.scoring) * private.section_size(s.id))
      from public.exam_sections s where s.exam_id = e.id),
    'sections', (select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'type', s.question_type, 'scoring', s.scoring,
        'questions', private.section_size(s.id)) order by s.position), '[]')
      from public.exam_sections s where s.exam_id = e.id),
    'module', (select jsonb_build_object('code', code, 'title', title) from public.course_modules where id = e.module_id),
    'course', (select jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'subject', s.code)
               from public.courses c join public.subjects s on s.id = c.subject_id where c.id = e.course_id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'submitted_at', t.submitted_at, 'score', t.score,
        'max_score', t.max_score, 'status', t.status) order by t.submitted_at desc), '[]')
      from (select * from public.attempts where exam_id = e.id and student_id = me and status <> 'in_progress' and not is_preview
            order by submitted_at desc limit 10) t));
end $function$;
CREATE OR REPLACE FUNCTION private.attempt_header(t attempts)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', t.id, 'status', t.status, 'is_preview', t.is_preview, 'started_at', t.started_at,
    'expires_at', t.expires_at, 'submitted_at', t.submitted_at, 'server_now', clock_timestamp(), 'exam_version', t.exam_version,
    'title', coalesce(e.title, t.title, 'Luyện lại câu sai'), 'origin', t.origin, 'mock', case when t.origin = 'mock' then split_part(t.resource_id, ':', 3) end, 'mock_sent', t.origin = 'mock' and private.mock_sent(t.id) is not null, 'kind', coalesce(e.kind, 'practice'), 'exam_code', e.code,
    'practice_course', t.settings ->> 'course', 'seed', t.settings ->> 'seed',
    'filter', case when t.settings ->> 'course' is not null then t.settings -> 'rules' -> 0 end,
    'module', case when m.id is not null then jsonb_build_object('code', m.code, 'title', m.title) end,
    'course', case when c.id is not null then jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind) end,
    'subject', (select code from public.subjects where id = t.subject_id))
  from (select 1) one left join public.exams e on e.id = t.exam_id
  left join public.course_modules m on m.id = e.module_id left join public.courses c on c.id = e.course_id
$function$;
CREATE OR REPLACE FUNCTION private.challenge_subjects(p_user uuid)
 RETURNS TABLE(id uuid, code text, topics jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select s.id, s.code, (select coalesce(jsonb_agg(jsonb_build_object('id', t.topic, 'title', t.title) order by t.title), '[]') from (
      select p.topic, min(p.title) as title from private.challenge_pool(p_user, s.id) p where p.title is not null and (p.passage is null or p.size > 1)
        group by p.topic having count(distinct p.unit) >= 5 or max(p.size) = 5) t)
    from public.subjects s where s.status <> 'hidden' and (select count(*) from private.public_questions(s.id)) >= 30
$function$;
CREATE OR REPLACE FUNCTION private.ensure_plan(p_user uuid)
 RETURNS private.study_plans
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r private.study_plans; c private.study_choices; wanted jsonb; fresh jsonb; subject_code text; today date := private.today(); monday date := date_trunc('week', private.today()::timestamp)::date; exam date := (select d.starts_on from private.exam_day d); is_new boolean;
begin
  select * into c from private.study_choices x where x.student_id = p_user;
  if not found or exam is null or exam <= today then return null; end if;
  wanted := jsonb_build_object('exam', exam, 'subjects', (select jsonb_agg(s.code order by s.position) from public.subjects s where s.status <> 'hidden' and (s.code = 'toan' or s.code = any (c.subjects))), 'tracks', c.tracks, 'goals', c.goals, 'minutes', c.minutes_per_day);
  select * into r from private.study_plans x where x.student_id = p_user;
  if found and r.settings = wanted and r.since >= monday then return r; end if;
  perform pg_advisory_xact_lock(hashtextextended('plan' || p_user::text, 0));
  select * into r from private.study_plans x where x.student_id = p_user;
  if found and r.settings = wanted and r.since >= monday then return r; end if;
  is_new := r.student_id is null or r.since < monday;
  if is_new then
    r.carried := r.student_id is not null and exists (select 1 from jsonb_array_elements(private.plan_progress(p_user, r.plan, r.since)) i where (i ->> 'done')::integer < (i ->> 'questions')::integer);
    r.since := case when r.student_id is null then today else monday end;
    r.basis := '{}';
  end if;
  fresh := '{}';
  -- Đổi cài đặt giữa tuần: môn đã có thì giữ trạng thái chụp đầu tuần, để việc đã làm trong tuần vẫn được tính.
  for subject_code in select jsonb_array_elements_text(wanted -> 'subjects') loop
    fresh := fresh || jsonb_build_object(subject_code, case when not is_new and r.basis ? subject_code and r.settings -> 'tracks' -> subject_code is not distinct from wanted -> 'tracks' -> subject_code then r.basis -> subject_code
      else private.plan_basis(p_user, (select s.id from public.subjects s where s.code = subject_code)) end);
  end loop;
  r.moves := (select coalesce(jsonb_object_agg(m.key, m.value), '{}') from jsonb_each(coalesce(r.moves, '{}')) m where (m.value #>> '{}')::date >= monday);
  insert into private.study_plans as x (student_id, since, settings, basis, moves, plan, carried) values (p_user, r.since, wanted, fresh, r.moves, private.build_plan(private.plan_input(r.since, wanted, fresh, r.moves)), r.carried)
    on conflict (student_id) do update set since = excluded.since, settings = excluded.settings, basis = excluded.basis, moves = excluded.moves, plan = excluded.plan, carried = excluded.carried, updated_at = now() returning * into r;
  return r;
end $function$;
CREATE OR REPLACE FUNCTION private.exam_card(e exams)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('access', private.study_access(private.exam_resource(e.id)), 'code', e.code, 'title', e.title, 'kind', e.kind, 'duration_seconds', e.duration_seconds,
    'admin_only', e.status = 'admin_only',
    'state', case when e.status <> 'published' then 'draft' when app.has_exam_access(e.id) then 'open' else 'locked' end,
    'questions', (select coalesce(sum(private.section_size(id)), 0) from public.exam_sections where exam_id = e.id),
    'types', (select coalesce(jsonb_agg(jsonb_build_object('type', s.question_type, 'count', private.section_size(s.id)) order by s.position), '[]')
      from public.exam_sections s where s.exam_id = e.id),
    'open_attempt', (select t.id from public.attempts t where t.exam_id = e.id and t.student_id = app.current_user_id()
                     and t.status = 'in_progress' and (t.expires_at is null or t.expires_at > now()) limit 1),
    'attempts', count(t.id), 'best_score', max(t.score), 'max_score', max(t.max_score))
  from (select 1) one left join public.attempts t on t.exam_id = e.id and t.student_id = app.current_user_id()
    and t.status <> 'in_progress' and not t.is_preview
$function$;
CREATE OR REPLACE FUNCTION private.finalize_attempt(target uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  t public.attempts;
  totals record;
begin
  select * into t from public.attempts where id = target for update;
  if t.status <> 'in_progress' then return; end if;
  if t.origin = 'mock' and private.hold_mock(t.id) then return; end if;

  -- Câu chưa có đáp án chỉ có trong lượt làm thử của quản trị: không chấm, không tính vào điểm tối đa.
  insert into public.response_grades (attempt_item_id, attempt_id, is_correct, points, detail)
    select i.id, t.id, g.is_correct, g.points, g.detail
    from private.attempt_items i
    join private.question_versions v on v.id = i.question_version_id
    join private.questions q on q.id = v.question_id
    left join public.responses r on r.attempt_item_id = i.id
    cross join lateral private.grade_answer(q.type, i.answer_key, coalesce(r.answer, '{}'), i.scoring) g
    where i.attempt_id = t.id and i.answer_key is not null;

  select coalesce(sum(g.points), 0) as score, coalesce(sum(private.max_points(q.type, i.scoring)), 0) as max_score into totals
    from public.response_grades g
    join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    join private.questions q on q.id = v.question_id
    where g.attempt_id = t.id;

  update public.attempts set score = totals.score, max_score = totals.max_score,
      status = case when clock_timestamp() > t.expires_at and private.mock_sent(t.id) is null then 'expired' else 'submitted' end,
      submitted_at = coalesce(private.mock_sent(t.id), least(clock_timestamp(), t.expires_at))
    where id = t.id;

  -- Sổ câu sai và tiến độ cho biết câu nào sai, nên chỉ ghi khi đáp án của lượt này được mở.
  if t.is_preview or not app.answers_open(t.id) then return; end if;

  insert into public.mistakes as m (student_id, question_id, subject_id)
    select t.student_id, v.question_id, t.subject_id
    from public.response_grades g join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    where g.attempt_id = t.id and not g.is_correct
    on conflict (student_id, question_id) do update
      set wrong_count = m.wrong_count + 1, last_wrong_at = now(), mastered_at = null;
  update public.mistakes m set mastered_at = now()
    from public.response_grades g join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    where g.attempt_id = t.id and g.is_correct and m.student_id = t.student_id and m.question_id = v.question_id and m.mastered_at is null;

  insert into public.topic_progress as p (student_id, topic_id, subject_id, answered, correct)
    select t.student_id, qt.topic_id, t.subject_id, count(*), count(*) filter (where g.is_correct)
    from public.response_grades g join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    join public.responses r on r.attempt_item_id = i.id and r.answer <> '{}'
    join private.question_topics qt on qt.question_id = v.question_id and qt.is_primary
    where g.attempt_id = t.id group by qt.topic_id
    on conflict (student_id, topic_id) do update
      set answered = p.answered + excluded.answered, correct = p.correct + excluded.correct, last_activity_at = now();
end $function$;
CREATE OR REPLACE FUNCTION private.finalize_expired(target_student uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare target uuid;
begin
  for target in select id from public.attempts
    where student_id = target_student and status = 'in_progress' and expires_at < now() loop
    perform private.finalize_attempt(target);
  end loop;
end $function$;
CREATE OR REPLACE FUNCTION private.mission_subjects(p_user uuid, p_day date)
 RETURNS TABLE(subject_id uuid, code text, n bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with chosen as (select s.id, s.code, s.position from public.subjects s where s.status <> 'hidden' and (s.code = 'toan'
      or case when exists (select 1 from private.study_choices c where c.student_id = p_user) then s.code in (select unnest(c.subjects) from private.study_choices c where c.student_id = p_user)
        else s.id in (select a.subject_id from private.stat_attempts(p_user) a where a.submitted_at is not null) end)),
  given as (select m.subject_id, max(m.day) as last from private.missions m where m.student_id = p_user and m.day < p_day group by m.subject_id),
  before as (select m.next_subject_id as id from private.missions m where m.student_id = p_user and m.day = p_day - 1),
  scored as (select c.*, g.last, (select count(*) from private.notebook_rows(p_user, c.id) r where r.is_main and r.step between 1 and 4 and r.due <= p_day and not r.withdrawn) as due from chosen c left join given g on g.subject_id = c.id)
  select s.id, s.code, row_number() over (order by coalesce(s.id = (select id from before), false) desc, s.due >= 5 and s.last is distinct from p_day - 1 desc, s.last nulls first, s.due desc, s.position) from scored s
$function$;
CREATE OR REPLACE FUNCTION private.recent_attempts(p_user uuid, p_limit integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(z.item order by z.started_at desc), '[]') from (
    select * from (
      select a.started_at, private.attempt_header(a) || jsonb_build_object('engine', 'standard', 'score', a.score, 'max_score', a.max_score, 'pending', 0) as item
        from public.attempts a where a.student_id = p_user and not a.is_preview and (a.origin <> 'mock' or a.submitted_at is not null)
      union all
      select a.started_at, jsonb_build_object('engine', 'reading', 'id', a.id, 'title', coalesce(e.title, private.set_title(a.origin, a.resource_id, a.origin_attempt, a.started_at), 'Luyện tập: ' || f.name_vi), 'kind', a.mode, 'origin', a.origin, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
          'status', case when a.submitted_at is null then 'in_progress' else 'submitted' end, 'score', a.score, 'max_score', 10, 'pending', coalesce(a.pending_count, 0),
          'subject', (select s.code from public.courses c join public.subjects s on s.id = c.subject_id where c.id = (select x.course_id from private.thpt_exams x where x.id = f.exam_id)))
        from private.thpt_attempts a left join private.thpt_exams e on e.id = a.exam_id
        left join lateral (select s.name_vi, q.exam_id from private.thpt_questions q join private.thpt_skills s on s.id = q.skill where q.id = a.question_ids[1]) f on true
        where a.user_id = p_user and not a.is_preview and (a.origin <> 'mock' or a.submitted_at is not null)) y order by started_at desc limit p_limit) z
$function$;
CREATE OR REPLACE FUNCTION private.resource_info(p_resource text, OUT subject_id uuid, OUT title text, OUT release_state text, OUT max_attempts integer)
 RETURNS record
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare engine text := split_part(p_resource, ':', 1); kind text := split_part(p_resource, ':', 2); key text := split_part(p_resource, ':', 3);
begin
  if engine = 'reading' then
    select c.subject_id, e.title, case when 'archived' in (e.status, c.status) then 'archived' when e.status = 'published' and c.status = 'active' then 'released' else 'draft' end
      into subject_id, title, release_state from private.thpt_exams e join public.courses c on c.id = e.course_id where e.id = key and e.kind = split_part(p_resource, ':', 2);
    if not found and kind = 'topic' then
      select (select c.subject_id from private.thpt_exams e join public.courses c on c.id = e.course_id where e.subject = s.subject limit 1), s.name_vi,
          case when exists (select 1 from private.thpt_exams e join public.courses c on c.id = e.course_id where e.subject = s.subject and e.status = 'published' and c.status = 'active') then 'released' else 'draft' end
        into subject_id, title, release_state from private.thpt_skills s where s.id = key;
    end if;
  elsif engine = 'standard' and kind = 'exam' then
    select e.subject_id, e.title, case when 'archived' in (e.status, coalesce(c.status, 'active')) then 'archived' when e.status = 'published' and coalesce(c.status, 'active') = 'active' then 'released' else 'draft' end, e.max_attempts
      into subject_id, title, release_state, max_attempts from public.exams e left join public.courses c on c.id = e.course_id
      where e.code = key or e.code is null and e.id::text = key;
  elsif engine = 'standard' and kind = 'topic' then
    select t.subject_id, t.title, case when not exists (select 1 from private.topic_courses(t.id) c where c.status <> 'archived') then 'archived'
        when exists (select 1 from private.topic_courses(t.id) c where c.status = 'active') then 'released' else 'draft' end
      into subject_id, title, release_state from public.topics t where t.code = key and t.parent_id is null;
    if not found then
      select s.id, 'Câu chưa xếp chuyên đề', case when exists (select 1 from public.courses c where c.subject_id = s.id and c.engine = 'standard' and c.status = 'active') then 'released' else 'draft' end
        into subject_id, title, release_state from public.subjects s where s.code || '-khac' = key;
    end if;
  end if;
end $function$;
CREATE OR REPLACE FUNCTION private.stat_subject(p_subject text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare found_id uuid;
begin
  select id into found_id from public.subjects where code = p_subject and status <> 'hidden';
  if found_id is null then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  return found_id;
end $function$;
CREATE OR REPLACE FUNCTION public.result_review(p_attempt uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := app.require_user(); s record; mine boolean; fix integer := 0; base text; next jsonb; time jsonb; past jsonb;
begin
  select * into s from private.review_source(p_attempt);
  mine := s.owner = me;
  if s.owner is null or not s.done or not mine and (s.is_preview or not (app.is_admin() or app.teaches_student(s.owner, s.subject_id))) then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  if not s.reveal then return jsonb_build_object('open', false, 'items', '[]'::jsonb); end if;
  if mine and not s.is_preview then
    base := private.review_base(s.resource_id);
    if private.study_access(base) ->> 'access_reason' in ('ok', 'no_attempts_left') then select count(*) into fix from private.unfixed_answers(me, p_attempt, s.subject_id); end if;
    if s.resource_id like '%:mission:%' or s.resource_id like '%:mock:%' or s.resource_id like '%:review:due:%' then next := private.next_topic(me, s.subject_id);
    elsif fix = 0 then next := private.next_study(me, s.subject_id, base); end if;
  end if;
  select jsonb_build_object('seconds', extract(epoch from a.submitted_at - a.started_at)::integer, 'seconds_limit', extract(epoch from a.ends_at - a.started_at)::integer, 'timed_out', a.timed_out) into time
    from (select b.started_at, b.submitted_at, b.expires_at as ends_at, b.status = 'expired' as timed_out from public.attempts b where b.id = p_attempt
      union all select b.started_at, b.submitted_at, b.deadline_at, coalesce(b.submitted_at >= b.deadline_at, false) from private.thpt_attempts b where b.id = p_attempt) a;
  -- Phần trăm điểm của tối đa ba bài trước đó, cùng môn, cùng loại, mới nhất trước.
  select coalesce(jsonb_agg(h.percent order by h.submitted_at desc), '[]') into past from (select round(o.score * 100 / o.max_score, 2) as percent, o.submitted_at
    from private.stat_attempts(s.owner) o join private.stat_attempts(s.owner) this on this.id = p_attempt and o.subject_id = this.subject_id and o.kind = this.kind and o.submitted_at < this.submitted_at
    where o.id <> p_attempt and o.state = 'graded' and o.max_score > 0 order by o.submitted_at desc limit 3) h;
  return time || jsonb_build_object('open', true, 'fix', fix, 'next', next, 'mission', (select jsonb_build_object('due', count(*), 'fixed', count(*) filter (where w.correct)) from private.practice_picks p join private.attempt_answers(p_attempt) w on w.question = p.question
      where p.attempt_id = p_attempt and p.reason = 'due' and s.resource_id like '%:mission:%' having s.resource_id like '%:mission:%'), 'history', past, 'items', (select coalesce(jsonb_agg(jsonb_build_object('position', a.position, 'part', a.part, 'format', a.format, 'topic', a.topic, 'skill', a.skill,
    'difficulty', a.difficulty, 'points', a.points, 'max_points', a.max_points, 'correct', a.correct, 'blank', a.blank) order by a.position), '[]') from private.attempt_answers(p_attempt) a));
end $function$;
CREATE OR REPLACE FUNCTION public.save_study_choice(p_subjects text[], p_block text DEFAULT NULL::text, p_tracks jsonb DEFAULT '{}'::jsonb, p_keep boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := app.require_user();
begin
  if p_subjects is null or cardinality(p_subjects) <> 2 or p_subjects[1] = p_subjects[2] or 'toan' = any (p_subjects)
    or (select count(*) from public.subjects where code = any (p_subjects) and status <> 'hidden') <> 2 then perform app.fail(400, 'Bạn chọn đúng hai môn khác nhau, ngoài Toán và Ngữ văn'); end if;
  if p_block is not null and p_block !~ '^[A-Z][A-Z0-9]{1,3}$' then perform app.fail(400, 'Khối không hợp lệ'); end if;
  if p_tracks is null or jsonb_typeof(p_tracks) <> 'object' or exists (select 1 from jsonb_each(p_tracks) t where t.key <> all (p_subjects) or jsonb_typeof(t.value) <> 'string' or t.value #>> '{}' !~ '^[a-z][a-z-]{0,30}$') then
    perform app.fail(400, 'Định hướng không hợp lệ');
  end if;
  insert into private.study_choices as c (student_id, block, subjects, tracks) values (me, p_block, p_subjects, p_tracks)
    on conflict (student_id) do update set block = excluded.block, subjects = excluded.subjects, tracks = excluded.tracks, updated_at = now() where not p_keep;
  return public.entry_state();
end $function$;
CREATE OR REPLACE FUNCTION public.start_attempt(p_exam text, p_client_id uuid, p_preview boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  e public.exams;
  me uuid := app.require_user();
  existing public.attempts;
  created uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0)); -- bấm hai lần hoặc hai máy cùng lúc chỉ tạo một lượt
  perform private.finalize_expired(me);
  select * into e from public.exams where code = p_exam and status <> 'archived' and (restricted_at is null or app.is_admin());
  if not found then perform app.fail(404, 'Không tìm thấy bài'); end if;

  select * into existing from public.attempts where student_id = me and client_id = p_client_id;
  if found then
    if existing.exam_id is distinct from e.id then perform app.fail(409, 'Mã lượt làm đã được dùng'); end if;
    return existing.id;
  end if;
  select * into existing from public.attempts
    where student_id = me and exam_id = e.id and assignment_id is null and status = 'in_progress';
  if found then
    if existing.is_preview = p_preview then return existing.id; end if;
    perform app.fail(409, 'Bạn đang có một lượt làm dở của bài này, hãy nộp lượt đó trước');
  end if;

  if p_preview then
    if not app.is_admin() then perform app.fail(403, 'Chỉ quản trị được làm thử'); end if;
  else
    if not app.has_exam_access(e.id) then
      perform app.fail(403, case when e.status = 'published' then 'Bạn chưa được cấp quyền làm bài này' else 'Bài này chưa được mở' end);
    end if;
    -- Đề tự tạo báo thiếu câu ngay lúc chọn câu, không cần thử trước.
    if e.mode = 'fixed' and private.exam_paused(e.id) then
      perform app.fail(409, 'Bài đang được chỉnh sửa, bạn quay lại sau nhé');
    end if;
    if e.max_attempts <= (select count(*) from public.attempts where student_id = me and exam_id = e.id and not is_preview) then
      perform app.fail(409, 'Bạn đã dùng hết số lượt làm bài này');
    end if;
  end if;

  insert into public.attempts (student_id, subject_id, kind, exam_id, client_id, expires_at, is_preview, exam_version)
    values (me, e.subject_id, 'exam', e.id, p_client_id, now() + make_interval(secs => e.duration_seconds), p_preview, e.version)
    returning id into created;
  perform private.create_attempt_items(created, p_preview);
  return created;
end $function$;
CREATE OR REPLACE FUNCTION public.study_home(p_subject text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION public.submit_attempt(p_attempt uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists (select 1 from public.attempts where id = p_attempt and student_id = app.require_user()) then
    perform app.fail(404, 'Không tìm thấy lượt làm bài');
  end if;
  perform private.finalize_attempt(p_attempt);
end $function$;
CREATE OR REPLACE FUNCTION public.teacher_classes()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := app.require_user();
begin
  if not app.is_staff() then perform app.fail(403, 'Trang này dành cho giáo viên'); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'year', y.code,
      'students', (select count(*) from public.class_students s where s.class_id = c.id and s.left_at is null),
      'subjects', (select coalesce(jsonb_agg(jsonb_build_object('code', b.code, 'can_assign', app.is_admin() or exists (select 1 from public.class_teachers t where t.class_id = c.id and t.teacher_id = me and t.subject_id = b.id and t.can_assign)) order by b.position), '[]')
        from public.subjects b where b.status <> 'hidden' and (app.is_admin() or exists (select 1 from public.class_teachers t where t.class_id = c.id and t.teacher_id = me and t.subject_id = b.id)))) order by y.code desc, c.name), '[]')
    from public.classes c join public.academic_years y on y.id = c.academic_year_id
    where c.status = 'active' and (app.teaches_class(c.id) or app.is_admin()));
end $function$;
CREATE OR REPLACE FUNCTION public.trial_home()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with tracks as (select subject_id, track from private.trial_sets union select subject_id, track from private.free_exams),
  offers as (select k.subject_id, k.track, private.free_offer(k.subject_id, k.track) as free,
      case when t.subject_id is not null and not exists (select 1 from private.trial_problems(t.subject_id, t.engine, t.questions)) then jsonb_build_object('questions', cardinality(t.questions), 'minutes', t.minutes) end as trial
    from tracks k left join private.trial_sets t on t.subject_id = k.subject_id and t.track = k.track)
  select coalesce(jsonb_agg(row order by position), '[]') from (
    -- trial, free: lối vào chung của môn. tracks: riêng từng định hướng, thiếu phần nào thì dùng phần chung.
    select s.position, jsonb_build_object('subject', s.code, 'trial', (array_agg(o.trial order by o.track) filter (where o.trial is not null))[1], 'free', (array_agg(o.free order by o.track) filter (where o.free is not null))[1])
        || case when bool_or(o.track <> '') then jsonb_build_object('tracks', jsonb_agg(jsonb_build_object('code', o.track, 'trial', o.trial, 'free', o.free) order by o.track) filter (where o.track <> '')) else '{}' end as row
      from public.subjects s join offers o on o.subject_id = s.id where s.status <> 'hidden' group by s.id, s.code, s.position
      having bool_or(o.trial is not null or o.free is not null) or bool_or(exists (select 1 from private.trial_sets t where t.subject_id = s.id))) x
$function$;
drop function if exists app.program_open(uuid);
drop function if exists public.enter_set_part(uuid,integer,text);
drop function if exists private.close_set(uuid,text);
drop function if exists private.grade_attempt(uuid);
drop function if exists private.own_set(uuid);
drop function if exists private.record_learning(uuid);
drop function if exists private.set_idle_hours();
drop function if exists private.set_problems(uuid,boolean);
drop function if exists private.set_refusal(uuid,exam_sets);
drop function if exists private.sync_set(uuid);
drop function if exists public.set_state(uuid);
drop function if exists public.start_set(text,uuid,boolean);
drop function if exists public.stop_set(uuid);

drop index public.attempts_one_open;
create unique index attempts_one_open on public.attempts (student_id, exam_id, assignment_id) nulls not distinct where status = 'in_progress' and kind = 'exam';
alter table public.attempts drop constraint attempts_set_check, drop constraint attempts_set_fkey, drop constraint attempts_origin_check;
update public.attempts set origin = 'normal' where origin = 'set';
alter table public.attempts drop column set_attempt_id, drop column set_slot, add constraint attempts_origin_check check (origin in ('normal', 'notebook', 'mission', 'mock'));
drop table public.exam_set_attempts, public.exam_set_parts, public.exam_sets;
alter table public.subjects drop column program_id;
drop table public.programs;
drop function if exists private.guard_exam_set();
drop function if exists private.guard_set_exam();
drop function if exists private.guard_set_part();
commit;
