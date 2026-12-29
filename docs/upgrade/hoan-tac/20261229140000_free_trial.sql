-- Hoàn tác 20261229140000_free_trial.sql và 20261229140100_free_trial_picks.sql: tắt bài thử, tắt đề miễn phí, trả bảy hàm về bản trước.
-- Bài học sinh đã làm ở đề miễn phí vẫn còn. Chỉ muốn tắt tạm thì không cần tệp này: vào Quản trị, Quản lý học liệu, chọn "Tắt đề miễn phí".
begin;
drop function public.trial_home(), public.trial_content(text), public.trial_submit(text, jsonb), public.admin_free_exams(), public.admin_set_free_exam(text, text);

create or replace function app.has_exam_access(target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exams e
    left join public.courses c on c.id = e.course_id
    left join public.course_modules m on m.id = e.module_id
    where e.id = target_exam and e.status = 'published' and (
      ((e.course_id is null or c.status = 'active') and app.has_rule(e.subject_id, e.course_id, m.topic_id, e.id))
      or exists (select 1 from public.assignments a
        where a.exam_id = e.id and a.status = 'published' and a.opens_at <= now() and app.is_assigned(a.id))))
$$;

create or replace function private.course_units(c public.courses, out units integer, out granted integer)
language sql stable set search_path = '' as $$
  select count(*)::integer, (count(*) filter (where ok))::integer from (
    select private.thpt_can_access(auth.uid(), e.id) as ok from private.thpt_exams e where c.engine = 'reading' and e.course_id = c.id and e.kind = c.kind and e.status = 'published'
    union all select app.has_module_access(m.id) from public.course_modules m where c.engine = 'standard' and c.kind = 'topic' and m.course_id = c.id
      and (exists (select 1 from public.lessons l where l.module_id = m.id and l.status = 'published') or exists (select 1 from public.exams e where e.module_id = m.id and e.status = 'published'))
    union all select app.has_exam_access(e.id) from public.exams e where c.engine = 'standard' and c.kind = 'exam' and e.course_id = c.id and e.parent_exam_id is null and e.status = 'published') x
$$;

create or replace function private.study_access(p_resource text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare me uuid := auth.uid(); info record; kind text := split_part(p_resource, ':', 2); key text := split_part(p_resource, ':', 3);
  allowed boolean := false; paused boolean := false; reason text; used integer; top integer; resume uuid; submitted boolean; missing jsonb := '[]'; actions jsonb := '[]'; e public.exams;
begin
  select * into info from private.resource_info(p_resource);
  -- Đề chỉ quản trị viên: với người khác thì như không có, không lộ cả tên đề.
  if p_resource like 'standard:exam:%' and not app.is_admin() and exists (select 1 from public.exams x where (x.code = key or x.code is null and x.id::text = key) and x.restricted_at is not null) then select * into info from private.resource_info(''); end if;
  used := private.attempts_used(me, p_resource);
  top := least(private.attempt_limit(), coalesce(info.max_attempts, private.attempt_limit()));
  select (array_agg(a.id order by a.started_at desc) filter (where a.is_open))[1], coalesce(bool_or(a.submitted_at is not null), false) into resume, submitted
    from private.study_attempts a where a.user_id = me and a.resource_id = p_resource and not a.is_preview;
  if info.release_state is null then reason := 'not_found';
  elsif info.release_state = 'archived' then reason := 'archived';
  elsif info.release_state = 'draft' then reason := 'not_released';
  else
    if p_resource like 'reading:%' then
      allowed := private.thpt_has_grant(p_resource);
    elsif kind = 'exam' then
      select * into e from public.exams x where x.code = key or x.code is null and x.id::text = key;
      allowed := app.has_exam_access(e.id);
      paused := e.mode = 'fixed' and private.exam_paused(e.id);
    else
      allowed := exists (select 1 from public.topics t cross join lateral private.topic_courses(t.id) c where t.code = key and c.status = 'active' and app.has_rule(c.subject_id, c.id, t.id, null))
        or exists (select 1 from public.subjects s join public.courses c on c.subject_id = s.id where s.code || '-khac' = key and c.engine = 'standard' and private.has_course_access(c));
    end if;
    if allowed and kind = 'exam' then missing := coalesce(private.missing_topics(me, info.subject_id), '[]'); end if;
    reason := case when not allowed then 'no_access' when paused then 'paused' when missing <> '[]' then 'locked' when used >= top then 'no_attempts_left' else 'ok' end;
  end if;
  if resume is not null then actions := actions || '["resume"]'; end if;
  if reason = 'ok' then actions := actions || '["start"]'; end if;
  if allowed and kind = 'topic' then actions := actions || '["study"]'; end if;
  if submitted then actions := actions || '["review"]'; end if;
  if app.is_admin() and info.release_state is not null then actions := actions || '["preview"]'; end if;
  return jsonb_build_object('resource_id', p_resource, 'title', info.title, 'release_state', info.release_state, 'access_reason', reason, 'allowed_actions', actions,
    'consumed', used, 'remaining', greatest(top - used, 0), 'limit', top, 'resume_attempt_id', resume, 'missing_topics', missing);
end $$;

create or replace function private.check_new_attempt(p_user uuid, p_resource text) returns void
language plpgsql set search_path = '' as $$
declare info record; missing jsonb; top integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select * into info from private.resource_info(p_resource);
  if split_part(p_resource, ':', 2) = 'exam' then
    missing := coalesce(private.missing_topics(p_user, info.subject_id), '[]');
    if missing <> '[]' then
      perform app.fail(403, format('Bạn cần hoàn thành %s chuyên đề nữa trước khi luyện đề: %s', jsonb_array_length(missing), (select string_agg(m ->> 'title', ', ') from jsonb_array_elements(missing) m)));
    end if;
  end if;
  top := least(private.attempt_limit(), coalesce(info.max_attempts, private.attempt_limit()));
  if private.attempts_used(p_user, p_resource) >= top then
    perform app.fail(409, format('Bạn đã dùng hết %s lượt của %s. Bạn vẫn xem lại được các bài đã làm', top, coalesce(info.title, 'mục này')));
  end if;
  insert into private.learning_path_students (user_id, subject_id, path_id)
    select p_user, p.subject_id, p.id from private.learning_paths p where p.subject_id = info.subject_id and p.status = 'active' on conflict do nothing;
end $$;

create or replace function public.thpt_exam_list(p_subject text default NULL) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  perform private.thpt_close_expired(u);
  return coalesce((select jsonb_agg(jsonb_build_object('access', private.study_access(private.thpt_resource(e.id)), 'id', e.id, 'subject', e.subject, 'collection', e.collection, 'title', e.title,
      'school', e.school, 'province', e.province, 'round', e.round, 'school_year', e.school_year, 'credit', e.credit,
      'duration_minutes', e.duration_minutes, 'question_count', e.question_count, 'status', e.status,
      'has_full_key', not exists (select 1 from private.thpt_questions q join private.thpt_answers k on k.question_id = q.id
                                  where q.exam_id = e.id and (k.correct is null or (k.review_status <> 'ok' and e.subject <> 'anh'))),
      'open_attempt', (select id from private.thpt_attempts where user_id = u and exam_id = e.id and submitted_at is null),
      'attempts', (select count(*) from private.thpt_attempts where user_id = u and exam_id = e.id and submitted_at is not null),
      'pending', (select count(*) from private.thpt_attempts where user_id = u and exam_id = e.id and pending_count > 0),
      'best_score', (select max(score) from private.thpt_attempts where user_id = u and exam_id = e.id)) order by e.sort)
    from private.thpt_exams e where e.kind = 'exam' and (p_subject is null or e.subject = p_subject)
     and e.status <> 'archived' and private.thpt_can_access(u, e.id)), '[]');
end $$;

create or replace function public.thpt_start_exam(p_exam_id text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); e private.thpt_exams; v uuid; ids text[];
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  perform private.thpt_close_expired(u);
  select * into e from private.thpt_exams where id = p_exam_id and kind = 'exam';
  if e.id is null or not private.thpt_can_access(u, p_exam_id) then raise exception 'KHONG_CO_QUYEN' using errcode = '42501'; end if;
  select id into v from private.thpt_attempts where user_id = u
     and (client_id = p_client_id or (exam_id = p_exam_id and submitted_at is null))
     order by (submitted_at is null) desc limit 1;
  if v is null then
    select array_agg(id order by number) into ids from private.thpt_questions where exam_id = e.id;
    insert into private.thpt_attempts (user_id, client_id, mode, exam_id, exam_version, question_ids, answer_key, points_per_question, scoring, deadline_at)
    values (u, p_client_id, 'exam', e.id, e.version, ids, private.thpt_keys(ids), e.points_per_question,
            (select scoring from private.thpt_subjects where id = e.subject), now() + make_interval(mins => e.duration_minutes))
    returning id into v;
  end if;
  return private.thpt_render(v);
end $$;

create or replace function public.thpt_media_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.current_user_id() is not null and (
    private.thpt_can_access(auth.uid(), split_part(p_name, '/', 2))
    or exists (select 1 from private.thpt_attempts a
                where a.user_id = auth.uid() and split_part(split_part(p_name, '/', 3), '.', 1) = any(a.question_ids))
    -- Ảnh của câu trong bài đã nộp của học sinh mình dạy đúng môn.
    or app.is_teacher() and exists (select 1 from public.class_teachers t join public.class_students s on s.class_id = t.class_id and s.left_at is null
                join private.thpt_attempts a on a.user_id = s.student_id and a.submitted_at is not null and not a.is_preview
                where t.teacher_id = auth.uid() and split_part(split_part(p_name, '/', 3), '.', 1) = any (a.question_ids)
                  and t.subject_id = (select c.subject_id from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id where q.id = a.question_ids[1])))
$$;

drop function private.is_free(text), private.thpt_can_open(uuid, text), private.has_exam_rule(uuid), private.trial_problems(uuid, text, text[]), private.trial_guard(),
  private.trial_payload(private.trial_sets, jsonb), private.open_trial(text), private.free_problem(uuid, text);
drop table private.trial_sets, private.free_exams, private.trial_hits, private.trial_salts;
commit;
