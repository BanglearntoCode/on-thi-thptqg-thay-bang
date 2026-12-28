-- Dữ liệu giả để đo tải, bảy môn, cỡ gần bằng hệ thống thật. Chỉ nạp vào Supabase trên máy; tests/load/run.mjs kiểm tra địa chỉ trước.
-- Mọi tên, câu hỏi, điểm đều do máy sinh. Tắt trigger để nạp nhanh, nên các cột trigger thường điền phải ghi ở đây.
begin;
set local session_replication_role = replica;
set local statement_timeout = 0;
select setseed(0.42);
create function pg_temp.uid(k text) returns uuid language sql immutable as $$ select md5('do-tai:' || k)::uuid $$;
create function pg_temp.words(n integer, salt text) returns text language sql immutable as $$ select string_agg(substr(md5(salt || i), 1, 4 + i % 5), ' ') from generate_series(1, n) i $$;

-- Người dùng: 300 học sinh, 8 giáo viên, 1 quản trị; học sinh 1 làm rất nhiều.
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '@do-tai.local', now(), now()
  from (select 'hs' || i as k from generate_series(1, 300) i union all select 'gv' || i from generate_series(1, 8) i union all select 'qt1') x;
insert into public.profiles (user_id, full_name) select id, 'Tài khoản thử ' || split_part(email, '@', 1) from auth.users where email like '%@do-tai.local'
  on conflict (user_id) do update set full_name = excluded.full_name;
insert into public.user_roles (user_id, role) select id, case left(email, 2) when 'hs' then 'student' when 'gv' then 'teacher' else 'admin' end
  from auth.users where email like '%@do-tai.local' on conflict do nothing;

-- Mười lớp, mỗi lớp 30 học sinh, có mã học của cả bảy môn.
insert into public.academic_years (id, code, starts_on, ends_on) values (pg_temp.uid('nam'), '2098-2099', '2098-08-01', '2099-07-31');
insert into public.classes (id, academic_year_id, name) select pg_temp.uid('lop' || i), pg_temp.uid('nam'), 'Lớp thử ' || i from generate_series(1, 10) i;
insert into public.class_students (class_id, student_id) select pg_temp.uid('lop' || 1 + (i - 1) / 30), pg_temp.uid('hs' || i) from generate_series(1, 300) i;
insert into public.class_teachers (class_id, teacher_id, subject_id, can_assign)
  select pg_temp.uid('lop' || 1 + (i - 1) % 10), pg_temp.uid('gv' || i), s.id, true from generate_series(1, 8) i, public.subjects s;
insert into public.access_rules (class_id, subject_id) select pg_temp.uid('lop' || i), s.id from generate_series(1, 10) i, public.subjects s;
update public.subjects set status = 'active' where status = 'coming_soon';
update public.courses set status = 'active' where engine = 'reading';

-- Toán và Tiếng Anh: bộ bảng thpt_*. Toán 49 đề và 12 chuyên đề, Tiếng Anh 45 đề.
create temp table bo on commit drop as
  select 'DOTAI-T' || lpad(i::text, 2, '0') as id, 'toan' as subject, 'exam' as kind, i, 22 as n, 'toan-de-thi-2026' as course from generate_series(1, 49) i
  union all select 'TOAN-CD' || lpad(i::text, 2, '0'), 'toan', 'topic', i, 60, 'toan-theo-chuyen-de-2026' from generate_series(1, 12) i
  union all select 'DOTAI-A' || lpad(i::text, 2, '0'), 'anh', 'exam', i, 40, 'anh-luyen-de-2026' from generate_series(1, 45) i;
insert into private.thpt_exams (id, sort, title, school, province, school_year, duration_minutes, question_count, points_per_question, status, subject, kind, course_id)
  select b.id, 900000 + 1000 * (b.subject = 'anh')::int + 500 * (b.kind = 'topic')::int + i, 'Đề thử ' || b.id, 'Trường thử', 'Tỉnh thử', '2098-2099', case when b.kind = 'exam' then 90 end, n, 0.25, 'published', b.subject, b.kind,
    (select id from public.courses where code = b.course) from bo b;
insert into private.thpt_sections (id, exam_id, position, type, instruction, first_no, last_no)
  select id || '-S' || p, id, p, case when subject = 'anh' then 'arrangement' else (array['single_choice', 'true_false', 'short_answer'])[p] end, 'Phần ' || p,
    (array[1, n * 12 / 22 + 1, n * 16 / 22 + 1])[p], case when p = parts then n else (array[n * 12 / 22, n * 16 / 22])[p] end
  from (select *, case when subject = 'anh' then 1 else 3 end as parts from bo) b, generate_series(1, 3) p where p <= parts;
insert into private.thpt_questions (id, exam_id, section_id, number, skill, options, content, skill_auto)
  select b.id || '-' || lpad(q::text, 3, '0'), b.id, s.id, q,
    case when b.subject = 'anh' then (array['arrange_dialogue', 'arrange_letter', 'arrange_paragraph'])[1 + q % 3] else 'toan_cd' || lpad((case when b.kind = 'topic' then b.i else 1 + (q + b.i) % 12 end)::text, 2, '0') end,
    case when s.type in ('single_choice', 'arrangement') then to_jsonb(array(select pg_temp.words(5, b.id || q || o) from generate_series(1, 4) o)) else '[]' end,
    jsonb_build_object('format', 'text', 'blocks', jsonb_build_array(jsonb_build_object('type', 'text', 'text', pg_temp.words(150, b.id || q)))), false
  from bo b join private.thpt_sections s on s.exam_id = b.id, generate_series(s.first_no, s.last_no) q;
insert into private.thpt_answers (question_id, correct, explanation, key_source, explanation_source, review_status)
  select q.id, case s.type when 'true_false' then 'TFFT' when 'short_answer' then '12' else 'B' end, jsonb_build_array(pg_temp.words(60, q.id)), 'giao_vien', 'bien_soan', 'ok'
  from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id join bo on bo.id = q.exam_id;

-- Năm môn còn lại: ngân hàng chung, mỗi môn 30 đề 28 câu và 10 chuyên đề.
create temp table mon on commit drop as select id, code, row_number() over (order by position) as k from public.subjects where code not in ('toan', 'tieng-anh') and status = 'active';
insert into public.courses (id, subject_id, code, title, status, kind, position, engine) select pg_temp.uid('khoa' || code), id, 'do-tai-' || code, 'Luyện đề thử', 'active', 'exam', 90, 'standard' from mon;
insert into public.topics (id, subject_id, code, title, position) select pg_temp.uid('cd' || code || i), id, 'do-tai-' || code || '-' || i, 'Chuyên đề thử ' || i, 900 + i from mon, generate_series(1, 10) i;
insert into public.course_topics (course_id, topic_id, subject_id, position) select pg_temp.uid('khoa' || code), pg_temp.uid('cd' || code || i), id, i from mon, generate_series(1, 10) i;
create temp table de on commit drop as select 'DOTAI-' || k || '-' || lpad(i::text, 2, '0') as code, m.id as subject_id, m.code as mon, i from mon m, generate_series(1, 30) i;
insert into public.exams (id, subject_id, course_id, code, mode, title, duration_seconds, max_attempts, status, kind, position, settings_confirmed_at)
  select pg_temp.uid(code), subject_id, pg_temp.uid('khoa' || mon), code, 'fixed', 'Đề thử ' || i, 3000, 15, 'published', 'exam', i, now() from de;
insert into public.exam_sections (id, exam_id, position, title, question_type, scoring)
  select pg_temp.uid(code || '/' || p), pg_temp.uid(code), p, 'Phần ' || p, (array['single_choice', 'true_false_group', 'short_answer'])[p],
    (array['{"points_per_question":0.25}', '{"points_per_question":1,"true_false_scale":[0.1,0.25,0.5,1]}', '{"points_per_question":0.25}']::jsonb[])[p] from de, generate_series(1, 3) p;
create temp table cau on commit drop as
  select d.*, q, d.code || '-' || lpad(q::text, 2, '0') as ma, case when q <= 18 then 1 when q <= 22 then 2 else 3 end as p from de d, generate_series(1, 28) q;
insert into private.questions (id, external_id, subject_id, type, review_status, current_version_id, is_vetted)
  select pg_temp.uid(ma), ma, subject_id, (array['single_choice', 'true_false_group', 'short_answer'])[p], 'approved', pg_temp.uid('v' || ma), true from cau;
insert into private.question_versions (id, question_id, version, stem, content_hash, search_text, sealed_at)
  select pg_temp.uid('v' || ma), pg_temp.uid(ma), 1, jsonb_build_array(jsonb_build_object('kind', 'text', 'text', pg_temp.words(90, ma))), encode(sha256(ma::bytea), 'hex'), pg_temp.words(90, ma), now() from cau;
insert into private.question_parts (question_version_id, kind, key, content, position)
  select pg_temp.uid('v' || ma), case p when 1 then 'option' else 'statement' end, case p when 1 then chr(64 + o) else chr(96 + o) end, jsonb_build_array(jsonb_build_object('kind', 'text', 'text', pg_temp.words(6, ma || o))), o
  from cau, generate_series(1, 4) o where p < 3;
insert into private.answer_keys (question_version_id, status, answer, confirmed_by)
  select pg_temp.uid('v' || ma), 'teacher_confirmed', (array['{"type":"single_choice","option":"B"}', '{"type":"true_false_group","statements":{"a":true,"b":false,"c":true,"d":false}}', '{"type":"short_answer","accepted":["2.5"]}']::jsonb[])[p], 'Dữ liệu thử' from cau;
insert into private.question_topics (question_id, topic_id, subject_id, is_primary) select pg_temp.uid(ma), pg_temp.uid('cd' || mon || 1 + (q + i) % 10), subject_id, true from cau;
insert into private.exam_items (exam_id, exam_section_id, question_id, question_version_id, position) select pg_temp.uid(code), pg_temp.uid(code || '/' || p), pg_temp.uid(ma), pg_temp.uid('v' || ma), q from cau;

-- Lịch sử làm bài: mỗi học sinh 10 lượt ở mỗi bộ bảng; học sinh 1 làm 40 đề, mỗi đề đủ 15 lượt.
create temp table luot on commit drop as
  select 'hs' || s as hs, n, 1 + (s * 7 + n * 3) % 94 as e, 1 + (s * 11 + n * 5) % 150 as d from generate_series(2, 300) s, generate_series(1, 10) n
  union all select 'hs1', e * 100 + n, e, e from generate_series(1, 40) e, generate_series(1, 15) n;
create temp table ds on commit drop as select id, row_number() over (order by subject desc, i) as e from bo where kind = 'exam';
create temp table dd on commit drop as select code, subject_id, row_number() over (order by code) as d from de;
insert into private.thpt_attempts (id, user_id, client_id, mode, exam_id, exam_version, question_ids, answer_key, points_per_question, scoring, started_at, deadline_at, submitted_at, correct_count, score, pending_count, resource_id, is_preview)
  select pg_temp.uid('r' || l.hs || '/' || l.n), pg_temp.uid(l.hs), gen_random_uuid(), 'exam', x.id, x.version, k.ids, k.keys, 0.25, s.scoring, t.at, t.at + interval '90 min', t.at + interval '60 min', 12, 6, 0, 'reading:exam:' || x.id, false
  from luot l join ds on ds.e = l.e join private.thpt_exams x on x.id = ds.id join private.thpt_subjects s on s.id = x.subject
  cross join lateral (select now() - (l.n % 100) * interval '1 day' - interval '2 hours' as at) t
  cross join lateral (select array_agg(q.id order by q.number) as ids, jsonb_object_agg(q.id, a.correct) as keys from private.thpt_questions q join private.thpt_answers a on a.question_id = q.id where q.exam_id = x.id) k;
insert into private.thpt_attempt_answers (attempt_id, question_id, choice, is_correct, points)
  select a.id, u.q, case when h % 11 > 0 then a.answer_key ->> u.q end, h % 11 > 0 and h % 3 > 0, 0.25 * (h % 11 > 0 and h % 3 > 0)::int
  from private.thpt_attempts a, unnest(a.question_ids) u(q), lateral (select abs(hashtext(a.id || u.q)) as h) r where a.resource_id like 'reading:exam:DOTAI-%';
insert into public.attempts (id, student_id, subject_id, kind, exam_id, client_id, started_at, expires_at, submitted_at, status, score, max_score, exam_version, title, resource_id)
  select pg_temp.uid('s' || l.hs || '/' || l.n), pg_temp.uid(l.hs), dd.subject_id, 'exam', pg_temp.uid(dd.code), gen_random_uuid(), t.at, t.at + interval '50 min', t.at + interval '40 min', 'submitted', 6, 10, 1, 'Đề thử', 'standard:exam:' || dd.code
  from luot l join dd on dd.d = l.d cross join lateral (select now() - (l.n % 100) * interval '1 day' - interval '5 hours' as at) t;
insert into private.attempt_items (id, attempt_id, exam_section_id, question_version_id, position, section_title, scoring, answer_key)
  select pg_temp.uid(a.id || '/' || i.position), a.id, i.exam_section_id, i.question_version_id, i.position, s.title, s.scoring, p.answer
  from public.attempts a join private.exam_items i on i.exam_id = a.exam_id join public.exam_sections s on s.id = i.exam_section_id join private.answer_keys p on p.question_version_id = i.question_version_id
  where a.resource_id like 'standard:exam:DOTAI-%';
insert into public.responses (attempt_item_id, attempt_id, student_id, answer)
  select i.id, a.id, a.student_id, case i.answer_key ->> 'type' when 'short_answer' then '{"text":"2.5"}' else i.answer_key - 'type' end from public.attempts a join private.attempt_items i on i.attempt_id = a.id where a.resource_id like 'standard:exam:DOTAI-%';
insert into public.response_grades (attempt_item_id, attempt_id, is_correct, points)
  select i.id, a.id, abs(hashtext(i.id::text)) % 3 > 0, 0.25 * (abs(hashtext(i.id::text)) % 3 > 0)::int from public.attempts a join private.attempt_items i on i.attempt_id = a.id where a.resource_id like 'standard:exam:DOTAI-%';
commit;
analyze;
