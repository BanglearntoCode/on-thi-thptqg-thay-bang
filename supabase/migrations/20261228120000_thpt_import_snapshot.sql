-- Chụp lại nội dung đang có trước khi nhập đè, để quay lại được. Chỉ đọc, chỉ công cụ nhập (service_role) gọi được.
-- Trả về {"status": {mã: trạng thái}, "sizes": {mã: số câu}, "exams": [{exam, key}]} cho p_ids và phần đang ẩn "-AN" của chúng.
create function public.thpt_import_snapshot(p_subject text, p_ids jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'subject', p_subject,
    'status', (select coalesce(jsonb_object_agg(e.id, e.status), '{}') from private.thpt_exams e where e.subject = p_subject),
    'sizes', (select coalesce(jsonb_object_agg(e.id, (select count(*) from private.thpt_questions q where q.exam_id = e.id)), '{}') from private.thpt_exams e where e.subject = p_subject),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object(
      'exam', jsonb_build_object(
        'exam', to_jsonb(e) - array['course_id', 'version', 'created_at', 'updated_at'] || jsonb_build_object('course', c.code,
          'question_count', (select count(*) from private.thpt_questions q where q.exam_id = e.id)),
        'sections', (select coalesce(jsonb_agg(to_jsonb(s) order by s.position), '[]') from private.thpt_sections s where s.exam_id = e.id),
        'questions', (select coalesce(jsonb_agg(to_jsonb(q) order by q.number), '[]') from private.thpt_questions q where q.exam_id = e.id),
        'lessons', (select coalesce(jsonb_agg(to_jsonb(l) order by l.position), '[]') from private.thpt_lessons l where l.exam_id = e.id)),
      'key', jsonb_build_object('exam_id', e.id, 'translations', '{}'::jsonb,
        'answers', (select coalesce(jsonb_agg(to_jsonb(k) - array['reviewed_by', 'reviewed_at'] order by q.number), '[]')
                      from private.thpt_answers k join private.thpt_questions q on q.id = k.question_id where q.exam_id = e.id))) order by e.id), '[]')
      from private.thpt_exams e left join public.courses c on c.id = e.course_id
     where e.subject = p_subject and p_ids ? regexp_replace(e.id, '-AN$', '')))
$$;

-- Khi quay lại: bài lý thuyết thêm sau bản chụp dời sang đề ẩn "-AN" thay vì xóa, để giữ dấu đã đọc.
-- p_keep: {"mã đề": ["mã bài", ...]}. Đề chưa có phần "-AN" thì để nguyên bài. Trả về số bài.
create function public.thpt_import_hold_lessons(p_keep jsonb, p_apply boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare extra text[];
begin
  select coalesce(array_agg(l.id), '{}') into extra from private.thpt_lessons l
   where p_keep ? l.exam_id and not p_keep -> l.exam_id ? l.id and (not p_apply or exists (select 1 from private.thpt_exams e where e.id = l.exam_id || '-AN'));
  if p_apply then update private.thpt_lessons set exam_id = exam_id || '-AN' where id = any(extra); end if;
  return cardinality(extra);
end $$;

revoke all on function public.thpt_import_snapshot(text, jsonb), public.thpt_import_hold_lessons(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.thpt_import_snapshot(text, jsonb), public.thpt_import_hold_lessons(jsonb, boolean) to service_role;
