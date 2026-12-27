-- Bộ câu hỏi thpt_* dùng cho nhiều khóa: mỗi đề thuộc một khóa, quyền học theo khóa. Chạy cùng lần với 20261227100000
-- (tệp của gói Toán, có sửa nhỏ: đáp án Tiếng Anh chấm như cũ, thpt_topic trả thêm môn), vì tệp đó mở lại hai hàm nhập đề cho người đăng nhập.

revoke all on function public.thpt_import_exam(jsonb, jsonb, boolean), public.thpt_import_finish(jsonb) from public, anon, authenticated;

-- Đề thuộc khóa nào ------------------------------------------------------------------------

alter table private.thpt_exams add column course_id uuid references public.courses (id);
update private.thpt_exams set course_id = (select id from public.courses where engine = 'reading');
create index on private.thpt_exams (course_id);
create index on private.thpt_exams (subject);
create index on private.thpt_skills (subject);
create index on private.thpt_lesson_reads (lesson_id);

-- Đề chưa gắn khóa thì chỉ quản trị thấy.
create or replace function private.thpt_can_access(p_user uuid, p_exam text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.thpt_is_staff(p_user) or (p_user = auth.uid() and exists (
    select 1 from private.thpt_exams e join public.courses c on c.id = e.course_id
     where e.id = p_exam and e.status = 'published' and c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null)))
$$;

-- Ảnh: xem được khi mở được đề, hoặc khi câu nằm trong bài của chính mình. Nhờ đó đóng đề không làm mất ảnh của bài đang làm.
create or replace function public.thpt_media_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.current_user_id() is not null and (
    private.thpt_can_access(auth.uid(), split_part(p_name, '/', 2))
    or exists (select 1 from private.thpt_attempts a
                where a.user_id = auth.uid() and split_part(split_part(p_name, '/', 3), '.', 1) = any(a.question_ids)))
$$;

-- Trang làm bài và trang kết quả cần biết bài thuộc môn nào.
create or replace function public.thpt_get_attempt(p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a private.thpt_attempts := private.thpt_owned(p_attempt_id);
begin
  perform private.thpt_close_expired(a.user_id);
  return private.thpt_render(a.id) || jsonb_build_object('subject',
    (select e.subject from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id where q.id = a.question_ids[1]));
end $$;

-- Nhật ký: đáp án trước đây có thể còn trống.
create or replace function private.thpt_log_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (auth.uid(), 'update', 'thpt_answers', new.question_id,
    jsonb_build_object('answer_changed', new.correct is distinct from old.correct, 'explanation_changed', new.explanation is distinct from old.explanation));
  return null;
end $$;

-- Danh mục khóa và tổng quan quản trị: đếm theo khóa -----------------------------------------------

create or replace function public.course_catalog(p_subject text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'code', c.code, 'title', c.title, 'kind', c.kind, 'engine', c.engine, 'is_open', c.status = 'active',
      'has_access', c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null),
      'modules', case c.engine when 'reading' then b.topics else (select count(*) from public.course_modules m where m.course_id = c.id) end,
      'lessons', case c.engine when 'reading' then (select count(*) from private.thpt_lessons l join private.thpt_exams e on e.id = l.exam_id where e.course_id = c.id and e.status = 'published')
        else (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id) end,
      'exams', case c.engine when 'reading' then b.exams
        else (select count(*) from public.exams e where e.course_id = c.id and e.parent_exam_id is null and e.status <> 'archived') end,
      'questions', case c.engine when 'reading' then b.questions
        else (select count(*) from private.exam_items i join public.exams e on e.id = i.exam_id
              where e.course_id = c.id and e.parent_exam_id is null and i.included) end
    ) order by c.position, c.title), '[]')
  from public.courses c join public.subjects s on s.id = c.subject_id
  cross join lateral (select count(*) filter (where e.kind = 'topic') as topics, count(*) filter (where e.kind = 'exam') as exams, coalesce(sum(e.question_count), 0) as questions
    from private.thpt_exams e where e.course_id = c.id and e.status = 'published') b
  where s.code = p_subject and s.status <> 'hidden' and c.status <> 'archived'
$$;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'engine', c.engine, 'status', c.status,
      'subject', (select name from public.subjects where id = c.subject_id),
      'subject_code', (select code from public.subjects where id = c.subject_id),
      'modules', (select coalesce(jsonb_agg(jsonb_build_object('code', m.code, 'title', m.title) order by m.position), '[]') from public.course_modules m where m.course_id = c.id),
      'lessons', (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id),
      'open_lessons', (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id and l.status = 'published'),
      'exams', case c.engine when 'reading' then (select count(*) from private.thpt_exams where course_id = c.id and status <> 'archived')
        else (select count(*) from public.exams where course_id = c.id and status <> 'archived') end,
      'open_exams', case c.engine when 'reading' then (select count(*) from private.thpt_exams where course_id = c.id and status = 'published')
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

-- Nhập đề ----------------------------------------------------------------------------------

-- Như bản trước, thêm: môn, loại, nhóm đề, tác giả, khóa học, câu dạng ảnh, bài lý thuyết. Đề không ghi các mục này là đề Tiếng Anh.
create or replace function public.thpt_import_exam(p_exam jsonb, p_key jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb := p_exam -> 'exam';
  is_new boolean;
  course uuid;
  result jsonb;
begin
  if p_key ->> 'exam_id' is distinct from e ->> 'id'
     or jsonb_array_length(p_exam -> 'questions') <> (e ->> 'question_count')::integer
     or exists (select 1 from jsonb_array_elements(p_exam -> 'questions') q full join jsonb_array_elements(p_key -> 'answers') k
                on k ->> 'question_id' = q ->> 'id' where q is null or k is null) then
    raise exception 'Đề và đáp án không khớp: %', e ->> 'id' using errcode = '22023';
  end if;
  select c.id into course from public.courses c where c.code = coalesce(e ->> 'course', 'anh-luyen-de-2026') and c.engine = 'reading';
  if course is null then raise exception 'Chưa có khóa học %', e ->> 'course' using errcode = '22023'; end if;
  is_new := not exists (select 1 from private.thpt_exams where id = e ->> 'id');

  with incoming as (
    select q ->> 'id' as id, jsonb_build_array(q -> 'section_id', q -> 'number', q -> 'skill', q -> 'stem_html', nullif(q -> 'arrange', 'null'), q -> 'options',
             nullif(q -> 'copied_from', 'null'), nullif(q -> 'content', 'null'), coalesce(q -> 'skill_auto', 'false')) as body,
           jsonb_build_array(k -> 'correct', k -> 'explanation', k -> 'stem_vi', k -> 'key_source', k -> 'explanation_source', k -> 'review_status', k -> 'review_note') as key
    from jsonb_array_elements(p_exam -> 'questions') q join jsonb_array_elements(p_key -> 'answers') k on k ->> 'question_id' = q ->> 'id'
  ), stored as (
    select q.id, a.reviewed_at,
           jsonb_build_array(q.section_id, q.number, q.skill, q.stem_html, q.arrange, q.options, q.copied_from, q.content, q.skill_auto) as body,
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

  insert into private.thpt_exams (id, sort, title, school, province, round, school_year, duration_minutes, question_count, points_per_question, status, source_files, subject, kind, collection, credit, course_id)
    values (e ->> 'id', (e ->> 'sort')::integer, e ->> 'title', e ->> 'school', e ->> 'province', e ->> 'round', e ->> 'school_year',
      (e ->> 'duration_minutes')::integer, (e ->> 'question_count')::integer, (e ->> 'points_per_question')::numeric, e ->> 'status',
      array(select jsonb_array_elements_text(e -> 'source_files')),
      coalesce(e ->> 'subject', 'anh'), coalesce(e ->> 'kind', 'exam'), coalesce(e ->> 'collection', ''), coalesce(e ->> 'credit', ''), course)
    on conflict (id) do update set sort = excluded.sort, title = excluded.title, school = excluded.school, province = excluded.province,
      round = excluded.round, school_year = excluded.school_year, duration_minutes = excluded.duration_minutes,
      question_count = excluded.question_count, points_per_question = excluded.points_per_question, source_files = excluded.source_files,
      subject = excluded.subject, kind = excluded.kind, collection = excluded.collection, credit = excluded.credit, course_id = excluded.course_id;

  insert into private.thpt_passages (id, exam_id, position, genre, title, blocks, word_count)
    select p ->> 'id', e ->> 'id', (p ->> 'position')::integer, p ->> 'genre', p ->> 'title', p -> 'blocks', (p ->> 'word_count')::integer
    from jsonb_array_elements(coalesce(p_exam -> 'passages', '[]')) p
    on conflict (id) do update set position = excluded.position, genre = excluded.genre, title = excluded.title, blocks = excluded.blocks, word_count = excluded.word_count;

  insert into private.thpt_passage_translations (passage_id, paragraphs)
    select t.key, t.value from jsonb_each(coalesce(p_key -> 'translations', '{}')) t
    on conflict (passage_id) do update set paragraphs = excluded.paragraphs;

  insert into private.thpt_lessons (id, exam_id, position, title, pages)
    select l ->> 'id', e ->> 'id', (l ->> 'position')::integer, l ->> 'title', l -> 'pages'
    from jsonb_array_elements(coalesce(p_exam -> 'lessons', '[]')) l
    on conflict (id) do update set position = excluded.position, title = excluded.title, pages = excluded.pages;

  insert into private.thpt_sections (id, exam_id, position, type, instruction, passage_id, first_no, last_no)
    select s ->> 'id', e ->> 'id', (s ->> 'position')::integer, s ->> 'type', s ->> 'instruction', s ->> 'passage_id', (s ->> 'first_no')::integer, (s ->> 'last_no')::integer
    from jsonb_array_elements(p_exam -> 'sections') s
    on conflict (id) do update set position = excluded.position, type = excluded.type, instruction = excluded.instruction,
      passage_id = excluded.passage_id, first_no = excluded.first_no, last_no = excluded.last_no;

  -- Câu gốc của câu thay có thể nằm ở đề nhập sau, nên copied_from ghi ở bước cuối (thpt_import_finish).
  insert into private.thpt_questions (id, exam_id, section_id, number, skill, stem_html, arrange, options, content, skill_auto)
    select q ->> 'id', e ->> 'id', q ->> 'section_id', (q ->> 'number')::integer, q ->> 'skill', q ->> 'stem_html', nullif(q -> 'arrange', 'null'), q -> 'options',
      nullif(q -> 'content', 'null'), coalesce((q ->> 'skill_auto')::boolean, false)
    from jsonb_array_elements(p_exam -> 'questions') q
    on conflict (id) do update set section_id = excluded.section_id, number = excluded.number, skill = excluded.skill,
      stem_html = excluded.stem_html, arrange = excluded.arrange, options = excluded.options, content = excluded.content, skill_auto = excluded.skill_auto;

  insert into private.thpt_answers (question_id, correct, explanation, stem_vi, key_source, explanation_source, review_status, review_note)
    select k ->> 'question_id', k ->> 'correct', k -> 'explanation', k ->> 'stem_vi', k ->> 'key_source', k ->> 'explanation_source', k ->> 'review_status', k ->> 'review_note'
    from jsonb_array_elements(p_key -> 'answers') k
    on conflict (question_id) do update set correct = excluded.correct, explanation = excluded.explanation, stem_vi = excluded.stem_vi,
      key_source = excluded.key_source, explanation_source = excluded.explanation_source, review_status = excluded.review_status, review_note = excluded.review_note
    where thpt_answers.reviewed_at is null;
  return result;
end $$;
