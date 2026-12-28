-- Tổng quan học liệu của một môn cho trang quản trị: số câu theo trạng thái, ai duyệt, từng chuyên đề, lịch sử thay đổi. Chỉ đọc.
-- Quay lại: drop function public.admin_library_report(text); drop function private.library_questions(uuid). Không có cột hay dữ liệu nào bị đổi.

-- Mỗi câu một dòng. state: published (học sinh có quyền làm được), draft, archived (kể cả câu đã rút khỏi mọi đề).
-- approved_by: person (có tên người duyệt), batch (duyệt cả loạt theo quyền chủ dự án giao), import (đáp án có sẵn trong gói nhập).
create function private.library_questions(p_subject uuid)
returns table (id text, unit text, kind text, state text, form text, is_text boolean, has_answer boolean, approved boolean, approved_by text, needs_look boolean)
language sql stable set search_path = '' as $$
  with batch as materialized (select distinct i.kind, i.target from private.approval_batch_items i join private.approval_batches b on b.id = i.batch_id where b.undone_at is null and i.kind in ('reading_answer', 'question'))
  select q.id, e.id, e.kind, case when 'archived' in (e.status, c.status) then 'archived' when e.status = 'published' and c.status = 'active' then 'published' else 'draft' end, q.skill,
      q.content ->> 'format' = 'text' or q.content ->> 'img' is null, k.correct is not null, coalesce(k.review_status = 'ok', false),
      case when k.review_status = 'ok' then case when k.reviewed_by is not null then 'person' when b.target is not null then 'batch' else 'import' end end,
      coalesce(k.review_note like 'Cần thầy xác nhận%', false)
    from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id
      left join private.thpt_answers k on k.question_id = q.id left join batch b on b.kind = 'reading_answer' and b.target = q.id
    where c.subject_id = p_subject
  union all
  select q.external_id, null, 'exam', case when u.is_open then 'published' when u.is_live then 'draft' else 'archived' end, null,
      q.conversion_status <> 'pending', coalesce(k.status <> 'missing', false), q.review_status = 'approved',
      case when q.review_status = 'approved' then case when b.target is not null then 'batch'
        when exists (select 1 from private.answer_proposals p where p.question_version_id = q.current_version_id and p.reviewed_by is not null) then 'person' else 'import' end end,
      exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null)
    from private.questions q left join private.answer_keys k on k.question_version_id = q.current_version_id left join batch b on b.kind = 'question' and b.target = q.external_id
      left join lateral (select bool_or(e.status = 'published' and c.status = 'active') as is_open, bool_or(e.status <> 'archived' and c.status <> 'archived') as is_live
        from private.exam_items i join public.exams e on e.id = i.exam_id join public.courses c on c.id = e.course_id where i.question_id = q.id and i.included) u on true
    where q.subject_id = p_subject
$$;

create function public.admin_library_report(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_subject uuid;
begin
  perform app.require_admin();
  select id into v_subject from public.subjects where code = p_subject;
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  return (with q as materialized (select * from private.library_questions(v_subject)),
    lesson as (
      select e.id as unit, e.status = 'published' and c.status = 'active' as is_open, not exists (select 1 from jsonb_array_elements(l.pages) p where not p ? 'blocks') as is_text
        from private.thpt_lessons l join private.thpt_exams e on e.id = l.exam_id join public.courses c on c.id = e.course_id where c.subject_id = v_subject and 'archived' not in (e.status, c.status)
      union all select m.id::text, l.status = 'published' and c.status = 'active', true
        from public.lessons l join public.course_modules m on m.id = l.module_id join public.courses c on c.id = m.course_id where c.subject_id = v_subject and 'archived' not in (l.status, c.status)),
    topic as (
      select e.id as unit, e.sort::bigint as sort, e.title, e.status = 'published' and c.status = 'active' as is_open from private.thpt_exams e join public.courses c on c.id = e.course_id
        where c.subject_id = v_subject and e.kind = 'topic' and 'archived' not in (e.status, c.status)
      union all select m.id::text, m.position, m.title, c.status = 'active' from public.course_modules m join public.courses c on c.id = m.course_id where c.subject_id = v_subject and c.kind = 'topic' and c.status <> 'archived'),
    event as (
      select b.created_at as at, 'approve' as kind, format('Duyệt cả loạt %s câu, mở %s mục%s', n.questions, n.units, case when b.undone_at is null then '' else ' (đã hoàn tác)' end) as title, b.note as detail, null::uuid as actor
        from private.approval_batches b cross join lateral (select count(*) filter (where i.kind in ('reading_answer', 'question')) as questions, count(*) filter (where i.kind in ('reading_exam', 'exam', 'lesson')) as units
          from private.approval_batch_items i where i.batch_id = b.id and (i.kind in ('reading_answer', 'question') and exists (select 1 from q where q.id = i.target)
            or i.kind = 'reading_exam' and exists (select 1 from private.thpt_exams e join public.courses c on c.id = e.course_id where e.id = i.target and c.subject_id = v_subject)
            or i.kind = 'exam' and exists (select 1 from public.exams e join public.courses c on c.id = e.course_id where e.code = i.target and c.subject_id = v_subject)
            or i.kind = 'lesson' and exists (select 1 from public.lessons l join public.course_modules m on m.id = l.module_id join public.courses c on c.id = m.course_id where l.code = i.target and c.subject_id = v_subject))) n
        where n.questions + n.units > 0
      union all select max(v.replaced_at), 'lesson', format('Thay hoặc thêm %s bài lý thuyết%s', count(*), case when bool_and(v.undone_at is not null) then ' (đã hoàn tác)' else '' end), v.batch, null
        from private.thpt_lesson_versions v where exists (select 1 from private.thpt_lessons l join private.thpt_exams e on e.id = l.exam_id join public.courses c on c.id = e.course_id where l.id = v.lesson_id and c.subject_id = v_subject) group by v.batch
      union all select max(r.applied_at), 'replace', format('Thay %s câu trong đề %s', count(*), e.code), string_agg(distinct r.reason, '; '), null
        from private.exam_item_replacements r join public.exams e on e.id = r.exam_id join public.courses c on c.id = e.course_id where c.subject_id = v_subject and r.reverted_at is null group by e.code, date_trunc('hour', r.applied_at)
      union all select max(h.replaced_at), 'edit', format('Sửa nội dung %s câu', count(distinct h.target_id)), null, null
        from private.thpt_history h where h.kind = 'question' and exists (select 1 from q where q.id = h.target_id) group by date_trunc('hour', h.replaced_at)
      union all select a.created_at, 'edit', 'Sửa câu ' || a.target_id, null, a.actor_id from public.audit_logs a where a.target_type = 'thpt_questions' and exists (select 1 from q where q.id = a.target_id))
    select jsonb_build_object(
      'questions', (select coalesce(jsonb_object_agg(state, n), '{}') from (select state, jsonb_build_object('total', count(*), 'text', count(*) filter (where is_text), 'answered', count(*) filter (where has_answer),
          'approved', count(*) filter (where approved), 'by_person', count(*) filter (where approved_by = 'person'), 'by_batch', count(*) filter (where approved_by = 'batch'), 'by_import', count(*) filter (where approved_by = 'import'),
          'needs_look', count(*) filter (where needs_look)) as n from q group by state) x),
      'units', (select jsonb_build_object('exams_open', count(*) filter (where u.kind = 'exam' and u.status = 'published' and u.course_open), 'exams_draft', count(*) filter (where u.kind = 'exam' and u.status <> 'archived' and not (u.status = 'published' and u.course_open)),
          'exams_archived', count(*) filter (where u.kind = 'exam' and u.status = 'archived')) from (select 'exam' as kind, x.* from private.library_units(v_subject, 'exam') x) u),
      'lessons', (select jsonb_build_object('total', count(*), 'text', count(*) filter (where is_text), 'open', count(*) filter (where is_open)) from lesson),
      'topics', (select coalesce(jsonb_agg(jsonb_build_object('title', t.title, 'open', t.is_open, 'lessons', (select count(*) from lesson l where l.unit = t.unit), 'questions', n.total, 'approved', n.approved) order by t.sort), '[]')
        from topic t cross join lateral (select nullif(count(*), 0) as total, count(*) filter (where approved) as approved from q where q.unit = t.unit) n),
      'look', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'unit', unit) order by id), '[]') from (select id, unit from q where needs_look and state = 'published' order by id limit 100) x),
      'history', (select coalesce(jsonb_agg(jsonb_build_object('at', x.at, 'kind', x.kind, 'title', x.title, 'detail', x.detail, 'by', p.full_name) order by x.at desc), '[]')
        from (select * from event order by at desc limit 30) x left join public.profiles p on p.user_id = x.actor)));
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.admin_library_report(text) from public, anon;
grant execute on function public.admin_library_report(text) to authenticated;
