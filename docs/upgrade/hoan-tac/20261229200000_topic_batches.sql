-- Hoàn tác 20261229200000_topic_batches.sql: gỡ công cụ xếp chuyên đề theo đợt. Muốn trả nhãn cũ thì chạy private.undo_batch cho từng đợt trước khi chạy tệp này.
begin;
drop function private.batch_topics, private.set_question_topics, private.undo_topics, public.import_topics;
delete from private.approval_batch_items where kind in ('topic', 'course_topic', 'question_topic');
alter table private.approval_batch_items drop constraint approval_batch_items_kind_check;
alter table private.approval_batch_items add constraint approval_batch_items_kind_check
  check (kind in ('reading_answer', 'reading_exam', 'question', 'issue', 'exam', 'lesson'));
alter table public.topics drop column track;

create or replace function private.undo_batch(p_code text) returns jsonb
language plpgsql set search_path = '' as $$
declare b private.approval_batches; result jsonb;
begin
  select * into b from private.approval_batches where code = p_code and undone_at is null for update;
  if not found then perform app.fail(404, 'Không có đợt này hoặc đã hoàn tác'); end if;
  update private.thpt_exams e set status = i.before ->> 'status', updated_at = now() from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'reading_exam' and i.target = e.id and e.status = 'published';
  update private.thpt_answers k set review_status = i.before ->> 'review_status', reviewed_by = (i.before ->> 'reviewed_by')::uuid, reviewed_at = (i.before ->> 'reviewed_at')::timestamptz
    from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'reading_answer' and i.target = k.question_id and k.reviewed_by is null;
  update public.exams e set restricted_at = null, status = case when exists (select 1 from public.attempts a where a.exam_id = e.id and not a.is_preview) then 'archived' else i.before ->> 'status' end
    from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'exam' and not i.before ? 'mark' and i.target = e.code
      and (e.status in ('published', 'admin_only') or e.status = i.before ->> 'after');
  update public.lessons l set status = i.before ->> 'status' from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'lesson' and i.target = l.code and l.status = 'published';
  update private.questions q set review_status = i.before ->> 'review_status' from private.approval_batch_items i
    where i.batch_id = b.id and i.kind = 'question' and i.target = q.external_id and q.review_status = 'approved';
  delete from private.review_issues r using private.approval_batch_items i where i.batch_id = b.id and i.kind = 'issue' and i.before ? 'added' and i.target = r.id::text;
  update private.review_issues r set resolved_at = null, resolution_note = null from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'issue' and i.target = r.id::text;
  update private.approval_batches set undone_at = now() where id = b.id;
  select jsonb_object_agg(kind, n) into result from (select kind, count(*) as n from private.approval_batch_items where batch_id = b.id group by kind) x;
  return coalesce(result, '{}');
end $$;

commit;
