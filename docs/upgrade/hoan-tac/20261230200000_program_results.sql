-- Hoàn tác 20261230200000_program_results.sql: bỏ phần chấm chi tiết của kỳ thi riêng. Điểm và câu trả lời không đổi; thời gian từng câu đã ghi sẽ mất.
begin;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'thong-ke-cau-ky-thi';
  end if;
end $$;

-- Các hàm trở về bản trước.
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
        'section', i.section_title, 'note', i.note, 'answer', coalesce(r.answer, '{}'), 'revision', coalesce(r.revision, 0))
        || case when i.revealed_at is null then '{}'::jsonb else jsonb_build_object('review', private.item_review(i.id)) end order by i.position)
    from private.attempt_items i left join public.responses r on r.attempt_item_id = i.id where i.attempt_id = t.id));
end $function$;
CREATE OR REPLACE FUNCTION public.attempt_result(p_attempt uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := app.require_user();
  t public.attempts;
  staff boolean;
  reveal boolean;
begin
  select * into t from public.attempts where id = p_attempt;
  staff := app.is_admin() or app.teaches_student(t.student_id, t.subject_id);
  if t.id is null or (t.student_id <> me and not staff) then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  if t.status = 'in_progress' and t.expires_at < now() then
    perform private.finalize_attempt(t.id);
    select * into t from public.attempts where id = p_attempt;
  end if;
  if t.status = 'in_progress' then return private.attempt_header(t); end if;
  reveal := app.answers_open(t.id) or (staff and (t.student_id <> me or t.is_preview));
  return private.attempt_header(t) || jsonb_build_object('score', t.score, 'max_score', t.max_score, 'answers_open', reveal,
    'student', case when t.student_id <> me then (select full_name from public.profiles where user_id = t.student_id) end,
    'items', (select jsonb_agg(payload.value || jsonb_build_object(
          'position', i.position, 'section', i.section_title, 'note', i.note, 'response', coalesce(r.answer, '{}'))
        || case when not reveal then '{}' else jsonb_build_object('is_correct', g.is_correct, 'points', g.points, 'detail', g.detail,
          'max_points', private.max_points(q.type, i.scoring), 'answer', i.answer_key, 'solution', solution.content,
          'media', (payload.value -> 'media') || private.media_payload(array(select m.id from private.media_assets m
            where m.external_id in (select private.media_ids(solution.content)))))
        end order by i.position)
      from private.attempt_items i
      join private.question_versions v on v.id = i.question_version_id
      join private.questions q on q.id = v.question_id
      cross join lateral (select private.question_payload(v.id) as value) payload
      left join lateral (select coalesce(
          (select s.content from private.solutions s where s.question_version_id = v.id order by s.origin = 'teacher' desc limit 1),
          (select private.text_blocks(p.explanation) from private.answer_proposals p
            where t.is_preview and p.question_version_id = v.id and p.explanation <> '' and p.status <> 'rejected' order by p.revision desc limit 1)) as content
        where reveal) solution on true
      left join public.responses r on r.attempt_item_id = i.id
      left join public.response_grades g on g.attempt_item_id = i.id
      where i.attempt_id = t.id));
end $function$;
drop function if exists private.missed_by_one(boolean,jsonb,jsonb);
drop function if exists private.program_item_extras(uuid);
drop function if exists private.program_items(uuid);
drop function if exists private.program_part(attempts);
drop function if exists private.refresh_question_stats();
drop function if exists public.program_review(uuid,uuid);
drop function if exists public.save_activity(uuid,jsonb);
drop function if exists public.start_program_practice(uuid,text,uuid);

drop table private.attempt_item_activity, private.question_stats;

commit;
