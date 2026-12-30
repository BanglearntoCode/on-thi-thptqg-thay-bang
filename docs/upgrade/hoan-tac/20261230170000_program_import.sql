-- Hoàn tác 20261230170000_program_import.sql: bỏ đường nhập đề kỳ thi riêng và phần ghi chú của câu. Câu, đề đã nhập giữ nguyên; muốn bỏ thì gọi undo_program_import cho từng đợt trước.
begin;

-- Các hàm trở về bản trước.
CREATE OR REPLACE FUNCTION public.admin_question(p_question text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q private.questions; payload jsonb;
begin
  perform app.require_admin();
  q := private.find_question(p_question);
  payload := private.question_payload(q.current_version_id);
  return payload || jsonb_build_object('code', q.external_id, 'status', q.review_status, 'is_vetted', q.is_vetted,
    'approval_note', (select b.note from private.approval_batch_items a join private.approval_batches b on b.id = a.batch_id
      where a.kind = 'question' and a.target = q.external_id and b.undone_at is null order by b.created_at desc limit 1),
    'difficulty', q.difficulty, 'expected_seconds', q.expected_seconds,
    'topic', (select concat_ws(' › ', c.title, p.title, t.title) from private.question_topics qt join public.topics t on t.id = qt.topic_id
      left join public.topics p on p.id = t.parent_id left join public.topics c on c.id = p.parent_id where qt.question_id = q.id and qt.is_primary),
    'media', (payload -> 'media') || private.media_payload(array(
      select media_id from private.question_references where question_id = q.id and media_id is not null
      union select m.id from private.answer_proposals p cross join lateral private.media_ids(private.text_blocks(p.explanation)) x join private.media_assets m on m.external_id = x
        where p.question_version_id = q.current_version_id
      union select m.id from private.question_references r join private.media_assets m on m.id = r.media_id where r.question_id = q.id)),
    'references', (select coalesce(jsonb_object_agg(r.role, jsonb_build_object('media', m.external_id, 'text', r.source_text, 'position', r.position)), '{}')
      from private.question_references r left join private.media_assets m on m.id = r.media_id where r.question_id = q.id),
    'context_members', (select coalesce(jsonb_agg(external_id order by group_position), '[]') from private.questions where group_id = q.group_id),
    'duplicates', (select coalesce(jsonb_agg(jsonb_build_object('code', o.external_id, 'score', d.score, 'decision', d.decision) order by d.score desc, o.external_id), '[]')
      from private.duplicate_candidates d join private.questions o on o.id = case when d.question_id = q.id then d.other_question_id else d.question_id end
      where q.id in (d.question_id, d.other_question_id)),
    'version', (select version from private.question_versions where id = q.current_version_id),
    'search_text', (select search_text from private.question_versions where id = q.current_version_id),
    'sources', (select jsonb_agg(jsonb_build_object('title', d.title, 'author', d.publisher, 'file_name', d.file_name, 'label', s.label, 'unit', s.unit,
        'page_start', s.page_start, 'page_end', s.page_end, 'regions', s.regions))
      from private.question_sources s join private.source_documents d on d.id = s.source_document_id where s.question_id = q.id),
    'key', (select jsonb_build_object('answer', answer, 'revision', revision, 'status', status, 'updated_at', updated_at)
            from private.answer_keys where question_version_id = q.current_version_id),
    'solution', (select content from private.solutions where question_version_id = q.current_version_id order by origin = 'teacher' desc limit 1),
    'proposals', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'revision', revision, 'answer', answer, 'explanation', explanation,
        'explanation_blocks', private.text_blocks(explanation), 'checked_parts', to_jsonb(checked_parts),
        'provenance', provenance, 'status', status, 'created_at', created_at) order by revision desc), '[]')
      from private.answer_proposals where question_version_id = q.current_version_id),
    'issues', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'detail', detail, 'resolved_at', resolved_at, 'note', resolution_note) order by created_at, code), '[]')
      from private.review_issues where question_id = q.id),
    'versions', (select jsonb_agg(jsonb_build_object('version', version, 'created_at', created_at, 'origin', origin) order by version desc) from private.question_versions where question_id = q.id),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('code', e.code, 'title', e.title, 'status', e.status, 'included', i.included, 'position', i.position) order by e.code), '[]')
      from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('to', r.to_status, 'at', r.created_at, 'by', (select full_name from public.profiles where user_id = r.actor_id)) order by r.created_at desc), '[]')
      from private.review_events r where r.question_id = q.id));
end $function$;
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
      or exists (select 1 from private.lesson_media lm join public.lessons l on l.id = lm.lesson_id
        where lm.media_id = m.id and l.status = 'published' and app.has_module_access(l.module_id))))
$function$;
CREATE OR REPLACE FUNCTION public.import_content(p_kind text, p_rows jsonb, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '120s'
AS $function$
declare item jsonb; result record; report jsonb := '[]';
begin
  if p_kind = 'exam' then return private.import_base(p_kind, private.with_replacements(p_rows), p_apply); end if;
  if p_kind in ('course', 'module', 'media', 'lesson', 'issue') then return private.import_base(p_kind, p_rows, p_apply); end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    if p_kind like 'release%' then select * into result from private.import_release_row(p_kind, item, p_apply);
    elsif p_kind like 'topic\_%' then select * into result from private.import_topic_row(p_kind, item, p_apply);
    else select * into result from private.import_row(p_kind, item, p_apply); end if;
    report := report || jsonb_build_object('id', item ->> 'code', 'action', result.action, 'message', result.message);
  end loop;
  if p_apply and report @> '[{"action": "error"}]' then
    raise exception 'Có xung đột, chưa ghi gì: %', (select value from jsonb_array_elements(report) where value ->> 'action' = 'error' limit 1);
  end if;
  return report;
end $function$;
CREATE OR REPLACE FUNCTION private.exam_findings(target_exam uuid)
 RETURNS TABLE(question_code text, code text, message text, stage text, blocking boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with items as (
    select q.id, q.external_id as code, q.type, q.review_status, q.conversion_status, q.current_version_id, q.duplicate_cluster, i.question_version_id as version_id,
           v.sealed_at, v.stem, s.question_type, k.id as key_id, p.answer as draft, p.explanation, private.question_fingerprint(v.id) as fingerprint
    from private.exam_items i
    join private.questions q on q.id = i.question_id
    join private.question_versions v on v.id = i.question_version_id
    join public.exam_sections s on s.id = i.exam_section_id
    left join private.answer_keys k on k.question_version_id = v.id and k.status <> 'missing'
    left join lateral (select x.answer, x.explanation from private.answer_proposals x where x.question_version_id = v.id and x.status <> 'rejected' order by x.revision desc limit 1) p on true
    where i.exam_id = target_exam and i.included
  )
  select null, 'empty_section', 'Phần "' || s.title || '" chưa có câu hỏi', 'technical', true from public.exam_sections s
    where s.exam_id = target_exam and private.section_size(s.id) = 0
  union all select null, 'no_section', 'Đề chưa có phần nào', 'technical', true
    where not exists (select 1 from public.exam_sections where exam_id = target_exam)
  union all select null, 'no_scale', 'Phần "' || s.title || '" thiếu thang điểm cho câu đúng sai', 'technical', true from public.exam_sections s
    where s.exam_id = target_exam and s.question_type = 'true_false_group'
      and not coalesce((s.scoring ->> 'all_or_nothing')::boolean, false) and jsonb_array_length(coalesce(s.scoring -> 'true_false_scale', '[]')) = 0
  union all select null, 'blueprint', p.problem, 'technical', true from (select private.blueprint_problem(e.id) as problem from public.exams e where e.id = target_exam and e.mode = 'generated') p
    where p.problem is not null
  union all select i.code, 'not_text', 'Câu còn là ảnh chụp, chưa thành chữ', 'technical', true from items i where not private.has_text(i.stem)
  union all select i.code, 'broken_math', 'Công thức thiếu dấu đóng', 'technical', true from items i where private.broken_math(i.stem)
    or exists (select 1 from private.question_parts p where p.question_version_id = i.version_id and private.broken_math(p.content))
  union all select i.code, 'missing_media', 'Thiếu ảnh', 'technical', true from items i where exists (
    select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id
    where qm.question_version_id = i.version_id and m.verified_at is null)
  union all select i.code, 'no_answer', 'Chưa có đáp án', 'technical', true from items i where i.key_id is null and i.draft is null
  union all select i.code, 'bad_answer', 'Đáp án không khớp với các phần của câu hỏi', 'technical', true from items i
    where i.key_id is null and i.draft is not null and cardinality(private.answer_shape_problems(i.version_id, i.draft)) > 0
  union all select i.code, 'no_solution', 'Chưa có lời giải', 'technical', true from items i
    where coalesce(i.explanation, '') = '' and not exists (select 1 from private.solutions s where s.question_version_id = i.version_id)
  union all select i.code, 'duplicate', 'Trùng nội dung với ' || o.code || ' trong cùng đề', 'technical', true from items i join items o on o.fingerprint = i.fingerprint and o.code <> i.code
  union all select i.code, 'near_duplicate', 'Gần giống ' || o.code || ' trong cùng đề', 'technical', false from items i
    join items o on o.duplicate_cluster = i.duplicate_cluster and o.code <> i.code and o.fingerprint <> i.fingerprint
  union all select i.code, 'type_mismatch', 'Dạng câu không khớp với phần', 'technical', true from items i where question_type is not null and question_type <> type
  union all select i.code, 'type_unsupported', 'Dạng câu này chưa làm được trên website', 'technical', true from items i
    where type = 'numeric'
  union all select i.code, 'open_issue', 'Còn cờ kiểm duyệt chưa xử lý', 'review', true from items i where exists (
    select 1 from private.review_issues r where r.question_id = i.id and r.resolved_at is null)
  union all select distinct i.code, 'reported_error', 'Lỗi đã được xác nhận từ báo lỗi, chưa sửa xong', 'review', true from items i join private.error_cases c on c.question = i.id::text
    where c.blocking and c.version = private.bank_mark(i.version_id)
  union all select i.code, 'not_approved', 'Nội dung chưa duyệt', case when review_status = 'needs_review' then 'review' else 'release' end, true from items i where review_status <> 'approved'
  union all select i.code, 'old_version', 'Đề đang dùng phiên bản cũ của câu', 'release', true from items i where current_version_id is distinct from version_id
  union all select i.code, 'not_sealed', 'Phiên bản câu chưa khóa', 'release', true from items i where sealed_at is null
  union all select i.code, 'answer_not_approved', 'Chưa có đáp án được duyệt', 'release', true from items i where key_id is null
  union all select null, 'note_pending', 'Chưa xác nhận các hằng số in ở đầu đề', 'release', true from private.exam_notes where exam_id = target_exam and confirmed_at is null
  union all select i.code, 'source_note_pending', 'Chưa xác nhận hằng số in ở đầu đề gốc của câu này', 'release', true from items i where private.source_note_pending(i.id, target_exam)
  union all select null, 'rights_pending', 'Chưa xác nhận quyền sử dụng tài liệu nguồn', 'release', true where exists (select 1 from items where private.rights_pending(items.id))
$function$;
drop function if exists private.exam_overlap(uuid);
drop function if exists private.fill_program_exam(uuid,uuid,jsonb);
drop function if exists private.import_program_row(text,jsonb,boolean);
drop function if exists private.log_program_import(text,text,text,jsonb);
drop function if exists private.next_group_version(uuid);
drop function if exists public.program_bank_duplicates(text,boolean);
drop function if exists public.program_report(text);
drop function if exists public.undo_program_import(text,boolean);

drop table private.solution_media, private.program_import_items, private.program_imports, private.question_extras;

commit;
