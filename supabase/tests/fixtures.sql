-- Dữ liệu giả cho kiểm thử. Không dùng dữ liệu thật ở đây.
-- Người dùng: a1, a2 học sinh lớp A; b1 học sinh lớp B; e1 đã rời lớp A; f1 bị khóa.
-- c1 dạy Toán lớp A; c2 dạy Vật lý lớp A; d1 quản trị.
insert into auth.users select ('00000000-0000-0000-0000-0000000000' || s)::uuid
  from unnest(array['a1', 'a2', 'b1', 'e1', 'f1', 'c1', 'c2', 'd1']) s;
-- Trigger đã tạo hồ sơ và vai trò học sinh; ở đây đặt lại tên và vai trò cho phép thử.
delete from public.user_roles;
update public.profiles set full_name = 'Người thử ' || right(user_id::text, 2);
insert into public.user_roles (user_id, role) select id,
  case when id::text ~ 'c.$' then 'teacher' when id::text ~ 'd1$' then 'admin' else 'student' end from auth.users;
update public.profiles set status = 'suspended' where user_id::text ~ 'f1$';

insert into public.academic_years (code, starts_on, ends_on) values ('2026-2027', '2026-09-01', '2027-06-30');
insert into public.classes (id, academic_year_id, name)
  select ('10000000-0000-0000-0000-0000000000' || c)::uuid, y.id, 'Lớp ' || c from public.academic_years y, unnest(array['0a', '0b']) c;
insert into public.class_students (class_id, student_id, joined_at, left_at) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', now(), null),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', now(), null),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000f1', now(), null),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000e1', now() - interval '9 days', now()),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', now(), null);
insert into public.class_teachers (class_id, teacher_id, subject_id)
  select '10000000-0000-0000-0000-00000000000a', t::uuid, s.id
  from (values ('00000000-0000-0000-0000-0000000000c1', 'toan'), ('00000000-0000-0000-0000-0000000000c2', 'vat-ly')) v(t, code)
  join public.subjects s on s.code = v.code;
insert into public.access_rules (class_id, subject_id)
  select '10000000-0000-0000-0000-00000000000a', id from public.subjects where code = 'toan';

insert into private.source_documents (id, external_id, subject_id, title, file_name, sha256, page_count)
  select '20000000-0000-0000-0000-000000000001', 'toan-gia', id, 'Tài liệu giả', 'gia.pdf', repeat('a', 64), 10
  from public.subjects where code = 'toan';

-- Ba câu giả: q1 một đáp án, q2 đúng sai, q3 trả lời ngắn chưa có đáp án.
insert into private.questions (id, external_id, subject_id, type)
  select ('30000000-0000-0000-0000-00000000000' || n)::uuid, 'toan-gia.c00' || n, s.id, t
  from public.subjects s, (values (1, 'single_choice'), (2, 'true_false_group'), (3, 'short_answer')) v(n, t) where s.code = 'toan';
insert into private.question_versions (id, question_id, version, stem, content_hash)
  select ('40000000-0000-0000-0000-00000000000' || right(id::text, 1))::uuid, id, 1,
    '[{"kind": "text", "text": "Câu giả"}]', repeat(right(id::text, 1), 64) from private.questions;
insert into private.question_parts (question_version_id, kind, key, content, position)
  select ('40000000-0000-0000-0000-00000000000' || v)::uuid, kind, key, '[{"kind": "text", "text": "Nội dung giả"}]', p
  from (values (1, 'option', 'A', 1), (1, 'option', 'B', 2), (1, 'option', 'C', 3),
    (2, 'statement', 'a', 1), (2, 'statement', 'b', 2)) t(v, kind, key, p);
insert into private.answer_keys (question_version_id, status, answer, source_document_id, page_start, page_end) values
  ('40000000-0000-0000-0000-000000000001', 'from_source', '{"type": "single_choice", "option": "B"}', '20000000-0000-0000-0000-000000000001', 9, 9),
  ('40000000-0000-0000-0000-000000000002', 'from_source', '{"type": "true_false_group", "statements": {"a": true, "b": false}}', '20000000-0000-0000-0000-000000000001', 9, 9);
insert into private.answer_keys (question_version_id, status) values ('40000000-0000-0000-0000-000000000003', 'missing');
insert into private.solutions (question_version_id, origin, content)
  select id, 'teacher', '[{"kind": "text", "text": "Lời giải giả"}]' from private.question_versions;
insert into private.question_sources (question_id, source_document_id, page_start, page_end)
  select id, '20000000-0000-0000-0000-000000000001', 2, 2 from private.questions;
update private.question_versions set sealed_at = now();
update private.questions q set current_version_id = v.id, review_status = 'approved'
  from private.question_versions v where v.question_id = q.id;

-- Đề đã phát hành gồm q1, mở đáp án sau khi nộp.
insert into public.exams (id, subject_id, mode, title, duration_seconds)
  select '50000000-0000-0000-0000-000000000001', id, 'fixed', 'Đề giả', 5400 from public.subjects where code = 'toan';
insert into public.exam_sections (id, exam_id, position, title, question_type, scoring) values
  ('60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 1, 'Phần I', 'single_choice', '{"points_per_question": 0.25}');
insert into private.exam_items (exam_id, exam_section_id, question_id, question_version_id, position) values
  ('50000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
   '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 1);
update public.exams set status = 'published';

-- a1 và a2 đang làm, còn giờ; a1 đã trả lời và (giả sử) đã có điểm từng câu.
insert into public.attempts (id, student_id, subject_id, kind, exam_id, client_id, expires_at)
  select ('70000000-0000-0000-0000-0000000000' || s)::uuid, ('00000000-0000-0000-0000-0000000000' || s)::uuid,
    e.subject_id, 'exam', e.id, gen_random_uuid(), now() + interval '90 minutes'
  from public.exams e, unnest(array['a1', 'a2']) s;
insert into private.attempt_items (id, attempt_id, question_version_id, position)
  select ('80000000-0000-0000-0000-0000000000' || right(id::text, 2))::uuid, id, '40000000-0000-0000-0000-000000000001', 1 from public.attempts;
insert into public.responses (attempt_item_id, attempt_id, student_id, answer) values
  ('80000000-0000-0000-0000-0000000000a1', '70000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', '{"option": "A"}');
insert into public.response_grades (attempt_item_id, attempt_id, is_correct, points) values
  ('80000000-0000-0000-0000-0000000000a1', '70000000-0000-0000-0000-0000000000a1', false, 0);
