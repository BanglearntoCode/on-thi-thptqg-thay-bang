-- Hoàn tác 20261230190000_program_practice.sql: bỏ chế độ luyện tập của kỳ thi riêng. Bài luyện đã nộp vẫn giữ điểm; bài luyện đang dở thành bài không giới hạn giờ.
begin;

-- Các hàm trở về bản trước.
CREATE OR REPLACE FUNCTION app.can_read_media(object_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from private.media_assets m where m.storage_path = object_name and (
      app.is_admin() or app.teaches_subject(m.subject_id)
      or exists (select 1 from private.question_media qm
        join private.attempt_items i on i.question_version_id = qm.question_version_id
        join public.attempts t on t.id = i.attempt_id
        where qm.media_id = m.id and t.student_id = app.current_user_id())
      or exists (select 1 from private.question_group_media gm
        join private.question_versions v on v.group_version_id = gm.group_version_id
        join private.attempt_items i on i.question_version_id = v.id
        join public.attempts t on t.id = i.attempt_id
        where gm.media_id = m.id and t.student_id = app.current_user_id())
      or exists (select 1 from private.question_references r
        join private.question_versions v on v.question_id = r.question_id
        join private.solutions s on s.question_version_id = v.id
        join private.attempt_items i on i.question_version_id = v.id
        join public.attempts t on t.id = i.attempt_id
        where r.media_id = m.id and t.student_id = app.current_user_id()
          and m.external_id in (select private.media_ids(s.content)) and app.answers_open(t.id))
      or exists (select 1 from private.solution_media r
        join private.attempt_items i on i.question_version_id = r.question_version_id
        join public.attempts t on t.id = i.attempt_id
        where r.media_id = m.id and t.student_id = app.current_user_id() and app.answers_open(t.id))
      or exists (select 1 from private.lesson_media lm join public.lessons l on l.id = lm.lesson_id
        where lm.media_id = m.id and l.status = 'published' and app.has_module_access(l.module_id))))
$function$;
CREATE OR REPLACE FUNCTION public.attempt_content(p_attempt uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.attempts; me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  select * into t from public.attempts where id = p_attempt and student_id = me;
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm bài'); end if;
  if t.status <> 'in_progress' then return private.attempt_header(t); end if;
  if t.origin = 'mission' and not private.mission_open(t.id) then perform app.fail(403, 'Mã học của môn này đã hết hiệu lực nên bộ câu này đang khóa'); end if;
  return private.attempt_header(t) || jsonb_build_object('items', (
    select jsonb_agg(private.question_payload(i.question_version_id) || jsonb_build_object('id', i.id, 'position', i.position,
        'section', i.section_title, 'note', i.note, 'answer', coalesce(r.answer, '{}'), 'revision', coalesce(r.revision, 0)) order by i.position)
    from private.attempt_items i left join public.responses r on r.attempt_item_id = i.id where i.attempt_id = t.id));
end $function$;
CREATE OR REPLACE FUNCTION private.attempt_header(t attempts)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', t.id, 'status', t.status, 'is_preview', t.is_preview, 'started_at', t.started_at,
    'expires_at', t.expires_at, 'submitted_at', t.submitted_at, 'server_now', clock_timestamp(), 'exam_version', t.exam_version,
    'title', coalesce(e.title, t.title, 'Luyện lại câu sai'), 'origin', t.origin, 'set', case when t.set_attempt_id is not null then jsonb_build_object('id', t.set_attempt_id, 'slot', t.set_slot) end, 'mock', case when t.origin = 'mock' then split_part(t.resource_id, ':', 3) end, 'mock_sent', t.origin = 'mock' and private.mock_sent(t.id) is not null, 'kind', coalesce(e.kind, 'practice'), 'exam_code', e.code,
    'practice_course', t.settings ->> 'course', 'seed', t.settings ->> 'seed',
    'filter', case when t.settings ->> 'course' is not null then t.settings -> 'rules' -> 0 end,
    'module', case when m.id is not null then jsonb_build_object('code', m.code, 'title', m.title) end,
    'course', case when c.id is not null then jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind) end,
    'subject', (select code from public.subjects where id = t.subject_id))
  from (select 1) one left join public.exams e on e.id = t.exam_id
  left join public.course_modules m on m.id = e.module_id left join public.courses c on c.id = e.course_id
$function$;
CREATE OR REPLACE FUNCTION public.save_response(p_attempt uuid, p_item uuid, p_answer jsonb, p_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := app.require_user();
  t public.attempts;
  q record;
  saved public.responses;
  cleaned jsonb;
begin
  select * into t from public.attempts where id = p_attempt and student_id = me for update;
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm bài'); end if;
  if t.status <> 'in_progress' or clock_timestamp() > t.expires_at or t.origin = 'mock' and private.mock_sent(t.id) is not null then
    return jsonb_build_object('status', 'closed');
  end if;
  select i.question_version_id as version_id, questions.type into q from private.attempt_items i
    join private.question_versions v on v.id = i.question_version_id join private.questions on questions.id = v.question_id
    where i.id = p_item and i.attempt_id = t.id;
  if not found then perform app.fail(400, 'Câu này không thuộc lượt làm bài'); end if;
  cleaned := private.clean_response(q.type, q.version_id, p_answer);

  select * into saved from public.responses where attempt_item_id = p_item;
  if coalesce(saved.revision, 0) <> p_revision and saved.answer is distinct from cleaned then
    return jsonb_build_object('status', 'conflict', 'answer', coalesce(saved.answer, '{}'), 'revision', coalesce(saved.revision, 0));
  end if;
  insert into public.responses as r (attempt_item_id, attempt_id, student_id, answer) values (p_item, t.id, me, cleaned)
    on conflict (attempt_item_id) do update set answer = excluded.answer,
      revision = r.revision + (r.answer <> excluded.answer)::integer
    returning * into saved;
  return jsonb_build_object('status', 'saved', 'revision', saved.revision, 'saved_at', saved.updated_at);
end $function$;
drop function if exists public.check_item(uuid,uuid);
drop function if exists private.item_review(uuid);
drop function if exists public.start_part_practice(text,uuid,boolean);

alter table public.attempts drop constraint attempts_practice_check, drop column mode;
alter table private.attempt_items drop column revealed_at;

commit;
