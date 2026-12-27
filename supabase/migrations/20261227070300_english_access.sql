-- Nối phần luyện đề Tiếng Anh (bảng và hàm thpt_*) vào tài khoản, khóa học và quyền học đang có, và thêm hàm nhập đề.
-- Bốn migration 0700 đến 0703 chạy cùng nhau. Ba tệp trước giữ nguyên như gói học liệu.

-- engine: khóa dùng bộ câu hỏi nào. 'standard' là ngân hàng câu hỏi chung, 'reading' là đề đọc hiểu ở các bảng thpt_*.
alter table public.courses add column engine text not null default 'standard' check (engine in ('standard', 'reading'));

create index on private.thpt_sections (passage_id);
create index on private.thpt_questions (copied_from);
create index on private.thpt_answers (reviewed_by);
create index on private.thpt_attempts (exam_id);
create index on private.thpt_attempt_answers (question_id);

-- Quyền ------------------------------------------------------------------------------

-- Tài khoản bị khóa không dùng tiếp được, giống các phần khác của website.
create or replace function private.thpt_uid() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'CHUA_DANG_NHAP' using errcode = '42501'; end if;
  if app.current_user_id() is null then raise exception 'TAI_KHOAN_BI_KHOA' using errcode = '42501'; end if;
  return auth.uid();
end $$;

-- Chỉ quản trị đã xác thực hai lớp (Q24). p_user luôn là người đang gọi.
create or replace function private.thpt_is_staff(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user = auth.uid() and app.is_admin()
$$;

create or replace function private.thpt_can_access(p_user uuid, p_exam text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.thpt_is_staff(p_user) or (p_user = auth.uid()
    and exists (select 1 from private.thpt_exams e where e.id = p_exam and e.status = 'published')
    and exists (select 1 from public.courses c where c.engine = 'reading' and c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null)))
$$;

-- Vai trò và quyền học đã có ở user_roles và access_rules, nên không giữ thêm một nguồn thứ hai.
drop table private.thpt_members;
drop table private.thpt_settings;

-- Nhật ký: ai duyệt, sửa đáp án hay đổi trạng thái đề. Không chép đáp án vào nhật ký.
create function private.thpt_log_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (auth.uid(), 'update', 'thpt_answers', new.question_id,
    jsonb_build_object('answer_changed', new.correct <> old.correct, 'explanation_changed', new.explanation <> old.explanation));
  return null;
end $$;
create trigger write_audit after update on private.thpt_answers
  for each row when (new.reviewed_at is distinct from old.reviewed_at) execute function private.thpt_log_answer();

create function private.thpt_log_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes)
    values (auth.uid(), 'update', 'thpt_exams', new.id, jsonb_build_object('old', old.status, 'new', new.status));
  return null;
end $$;
create trigger write_audit after update on private.thpt_exams
  for each row when (new.status <> old.status) execute function private.thpt_log_status();

-- Danh mục khóa: khóa đề đọc hiểu đếm số đề, số câu ở bảng thpt_* ---------------------------

create or replace function public.course_catalog(p_subject text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'code', c.code, 'title', c.title, 'kind', c.kind, 'engine', c.engine, 'is_open', c.status = 'active',
      'has_access', c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null),
      'modules', (select count(*) from public.course_modules m where m.course_id = c.id),
      'lessons', (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id),
      'exams', case c.engine when 'reading' then (select count(*) from private.thpt_exams where status = 'published')
        else (select count(*) from public.exams e where e.course_id = c.id and e.parent_exam_id is null and e.status <> 'archived') end,
      'questions', case c.engine when 'reading' then (select coalesce(sum(question_count), 0) from private.thpt_exams where status = 'published')
        else (select count(*) from private.exam_items i join public.exams e on e.id = i.exam_id
              where e.course_id = c.id and e.parent_exam_id is null and i.included) end
    ) order by c.position, c.title), '[]')
  from public.courses c join public.subjects s on s.id = c.subject_id
  where s.code = p_subject and s.status <> 'hidden' and c.status <> 'archived'
$$;

-- Tổng quan quản trị: thêm engine; khóa chưa có học phần trả danh sách rỗng thay cho null.
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'engine', c.engine, 'status', c.status,
      'subject', (select name from public.subjects where id = c.subject_id),
      'modules', (select coalesce(jsonb_agg(jsonb_build_object('code', m.code, 'title', m.title) order by m.position), '[]') from public.course_modules m where m.course_id = c.id),
      'lessons', (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id),
      'open_lessons', (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id and l.status = 'published'),
      'exams', case c.engine when 'reading' then (select count(*) from private.thpt_exams where status <> 'archived')
        else (select count(*) from public.exams where course_id = c.id and status <> 'archived') end,
      'open_exams', case c.engine when 'reading' then (select count(*) from private.thpt_exams where status = 'published')
        else (select count(*) from public.exams where course_id = c.id and status = 'published') end) || q.stats
    order by c.position, c.title), '[]')
  from public.courses c cross join lateral (
    select jsonb_build_object('questions', count(*), 'approved', count(*) filter (where b.review_status = 'approved'),
      'blocked', count(*) filter (where b.review_status = 'needs_review'),
      'with_key', count(*) filter (where b.has_key), 'with_draft_key', count(*) filter (where b.has_draft and not b.has_key),
      'with_issues', count(*) filter (where b.has_issue), 'missing_media', count(*) filter (where b.lacks_media),
      'ready', count(*) filter (where b.review_status = 'approved' and b.has_key and not b.has_issue and not b.lacks_media)) as stats
    from (select distinct on (q.id) q.review_status,
        exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing') as has_key,
        exists (select 1 from private.answer_proposals p where p.question_version_id = q.current_version_id and p.status in ('draft', 'verified')) as has_draft,
        exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null) as has_issue,
        exists (select 1 from private.question_media qm join private.media_assets a on a.id = qm.media_id
          where qm.question_version_id = q.current_version_id and a.verified_at is null) as lacks_media
      from private.exam_items i join public.exams e on e.id = i.exam_id join private.questions q on q.id = i.question_id
      where e.course_id = c.id) b) q);
end $$;

-- Câu thay và câu gốc trỏ tới nhau: {mã câu của đề này: [mã câu cùng nội dung ở đề khác]}. Để nhắc sửa cả hai nơi.
create function public.thpt_admin_links(p_exam_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.thpt_staff_uid();
  return (select coalesce(jsonb_object_agg(l.id, l.others), '{}') from (
    select q.id, jsonb_agg(o.id order by o.id) as others from private.thpt_questions q
      join private.thpt_questions o on o.id <> q.id and coalesce(o.copied_from, o.id) = coalesce(q.copied_from, q.id)
     where q.exam_id = p_exam_id group by q.id) l);
end $$;

-- Nhập đề ----------------------------------------------------------------------------------

-- Một đề và đáp án của đề, đúng dạng hai tệp JSON trong gói. Nhập lại không tạo trùng, không đổi trạng thái đề,
-- không ghi đè đáp án quản trị đã duyệt. Trả về số dòng thêm, đổi, giữ nguyên. p_apply = false: chỉ đếm.
create function public.thpt_import_exam(p_exam jsonb, p_key jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb := p_exam -> 'exam';
  is_new boolean;
  result jsonb;
begin
  if p_key ->> 'exam_id' is distinct from e ->> 'id'
     or jsonb_array_length(p_exam -> 'questions') <> (e ->> 'question_count')::integer
     or exists (select 1 from jsonb_array_elements(p_exam -> 'questions') q full join jsonb_array_elements(p_key -> 'answers') k
                on k ->> 'question_id' = q ->> 'id' where q is null or k is null) then
    raise exception 'Đề và đáp án không khớp: %', e ->> 'id' using errcode = '22023';
  end if;
  is_new := not exists (select 1 from private.thpt_exams where id = e ->> 'id');

  with incoming as (
    select q ->> 'id' as id, jsonb_build_array(q -> 'section_id', q -> 'number', q -> 'skill', q -> 'stem_html', nullif(q -> 'arrange', 'null'), q -> 'options', nullif(q -> 'copied_from', 'null')) as body,
           jsonb_build_array(k -> 'correct', k -> 'explanation', k -> 'stem_vi', k -> 'key_source', k -> 'explanation_source', k -> 'review_status', k -> 'review_note') as key
    from jsonb_array_elements(p_exam -> 'questions') q join jsonb_array_elements(p_key -> 'answers') k on k ->> 'question_id' = q ->> 'id'
  ), stored as (
    select q.id, a.reviewed_at,
           jsonb_build_array(q.section_id, q.number, q.skill, q.stem_html, q.arrange, q.options, q.copied_from) as body,
           jsonb_build_array(a.correct, a.explanation, a.stem_vi, a.key_source, a.explanation_source, a.review_status, a.review_note) as key
    from private.thpt_questions q join private.thpt_answers a on a.question_id = q.id where q.exam_id = e ->> 'id'
  )
  select jsonb_build_object('exam', e ->> 'id', 'is_new', is_new,
      'insert', count(*) filter (where s.id is null),
      'update', count(*) filter (where s.id is not null and (i.body <> s.body or (s.reviewed_at is null and i.key <> s.key))),
      'keep_reviewed', count(*) filter (where s.reviewed_at is not null and i.key <> s.key),
      'skip', count(*) filter (where i.body = s.body and i.key = s.key))
    into result from incoming i left join stored s on s.id = i.id;
  if not p_apply then return result; end if;

  insert into private.thpt_exams (id, sort, title, school, province, round, school_year, duration_minutes, question_count, points_per_question, status, source_files)
    values (e ->> 'id', (e ->> 'sort')::integer, e ->> 'title', e ->> 'school', e ->> 'province', e ->> 'round', e ->> 'school_year',
      (e ->> 'duration_minutes')::integer, (e ->> 'question_count')::integer, (e ->> 'points_per_question')::numeric, e ->> 'status',
      array(select jsonb_array_elements_text(e -> 'source_files')))
    on conflict (id) do update set sort = excluded.sort, title = excluded.title, school = excluded.school, province = excluded.province,
      round = excluded.round, school_year = excluded.school_year, duration_minutes = excluded.duration_minutes,
      question_count = excluded.question_count, points_per_question = excluded.points_per_question, source_files = excluded.source_files;

  insert into private.thpt_passages (id, exam_id, position, genre, title, blocks, word_count)
    select p ->> 'id', e ->> 'id', (p ->> 'position')::integer, p ->> 'genre', p ->> 'title', p -> 'blocks', (p ->> 'word_count')::integer
    from jsonb_array_elements(p_exam -> 'passages') p
    on conflict (id) do update set position = excluded.position, genre = excluded.genre, title = excluded.title, blocks = excluded.blocks, word_count = excluded.word_count;

  insert into private.thpt_passage_translations (passage_id, paragraphs)
    select t.key, t.value from jsonb_each(coalesce(p_key -> 'translations', '{}')) t
    on conflict (passage_id) do update set paragraphs = excluded.paragraphs;

  insert into private.thpt_sections (id, exam_id, position, type, instruction, passage_id, first_no, last_no)
    select s ->> 'id', e ->> 'id', (s ->> 'position')::integer, s ->> 'type', s ->> 'instruction', s ->> 'passage_id', (s ->> 'first_no')::integer, (s ->> 'last_no')::integer
    from jsonb_array_elements(p_exam -> 'sections') s
    on conflict (id) do update set position = excluded.position, type = excluded.type, instruction = excluded.instruction,
      passage_id = excluded.passage_id, first_no = excluded.first_no, last_no = excluded.last_no;

  -- Câu gốc của câu thay có thể nằm ở đề nhập sau, nên copied_from ghi ở bước cuối (thpt_import_finish).
  insert into private.thpt_questions (id, exam_id, section_id, number, skill, stem_html, arrange, options)
    select q ->> 'id', e ->> 'id', q ->> 'section_id', (q ->> 'number')::integer, q ->> 'skill', q ->> 'stem_html', nullif(q -> 'arrange', 'null'), q -> 'options'
    from jsonb_array_elements(p_exam -> 'questions') q
    on conflict (id) do update set section_id = excluded.section_id, number = excluded.number, skill = excluded.skill,
      stem_html = excluded.stem_html, arrange = excluded.arrange, options = excluded.options;

  insert into private.thpt_answers (question_id, correct, explanation, stem_vi, key_source, explanation_source, review_status, review_note)
    select k ->> 'question_id', k ->> 'correct', k -> 'explanation', k ->> 'stem_vi', k ->> 'key_source', k ->> 'explanation_source', k ->> 'review_status', k ->> 'review_note'
    from jsonb_array_elements(p_key -> 'answers') k
    on conflict (question_id) do update set correct = excluded.correct, explanation = excluded.explanation, stem_vi = excluded.stem_vi,
      key_source = excluded.key_source, explanation_source = excluded.explanation_source, review_status = excluded.review_status, review_note = excluded.review_note
    where thpt_answers.reviewed_at is null;
  return result;
end $$;

-- Nối câu thay với câu gốc, rồi đếm lại từ database.
create function public.thpt_import_finish(p_copies jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update private.thpt_questions q set copied_from = c.value from jsonb_each_text(p_copies) c
    where q.id = c.key and q.copied_from is distinct from c.value;
  return jsonb_build_object('exams', (select count(*) from private.thpt_exams), 'questions', (select count(*) from private.thpt_questions),
    'answers', (select count(*) from private.thpt_answers), 'copies', (select count(*) from private.thpt_questions where copied_from is not null),
    'to_review', (select count(*) from private.thpt_answers where review_status = 'can_duyet'));
end $$;

revoke all on function public.thpt_admin_links(text) from public, anon, authenticated;
grant execute on function public.thpt_admin_links(text) to authenticated;
revoke all on function private.thpt_log_answer(), private.thpt_log_status() from public, anon, authenticated;
revoke all on function public.thpt_import_exam(jsonb, jsonb, boolean), public.thpt_import_finish(jsonb) from public, anon, authenticated;
grant execute on function public.thpt_import_exam(jsonb, jsonb, boolean), public.thpt_import_finish(jsonb) to service_role;
