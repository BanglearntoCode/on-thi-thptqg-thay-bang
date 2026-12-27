-- Mở rộng hệ thống luyện đề cho nhiều môn. Chạy sau 3 tệp của môn Tiếng Anh; không làm mất dữ liệu Tiếng Anh.
-- Thêm: dạng câu Đúng/Sai và trả lời ngắn, chuyên đề, lý thuyết, câu hỏi dạng ảnh, và bài làm chờ đáp án.

create table private.thpt_subjects (
  id text primary key,
  name text not null,
  sort integer not null,
  scoring jsonb                              -- cách tính điểm đề thi; null: mọi câu bằng points_per_question
);
insert into private.thpt_subjects values
  ('anh', 'Tiếng Anh', 2, null),
  ('toan', 'Toán', 1, '{"single_choice":0.25,"true_false":[0,0.1,0.25,0.5,1],"short_answer":0.5}');

alter table private.thpt_exams
  add column subject text not null default 'anh' references private.thpt_subjects(id),
  add column kind text not null default 'exam' check (kind in ('exam','topic')),   -- topic: một chuyên đề
  add column collection text not null default '',                                  -- nhóm đề: truong, chuan
  add column credit text not null default '',                                      -- tác giả, nguồn; phải hiển thị cùng đề
  alter column duration_minutes drop not null;
alter table private.thpt_exams add constraint thpt_exams_duration check (kind = 'topic' or duration_minutes is not null);
create index thpt_exams_subject on private.thpt_exams (subject, kind, sort);

create table private.thpt_lessons (
  id text primary key,                       -- TOAN-CD01-LT01
  exam_id text not null references private.thpt_exams(id) on delete cascade,
  position integer not null,
  title text not null,
  pages jsonb not null,                      -- [{img, w, h}]
  unique (exam_id, position)
);
create table private.thpt_lesson_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id text not null references private.thpt_lessons(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

alter table private.thpt_skills drop constraint thpt_skills_type_check, alter column type drop not null,
  add column subject text not null default 'anh' references private.thpt_subjects(id);
insert into private.thpt_skills (id, type, name_vi, sort, subject) values
  ('toan_cd01',null,'Lượng giác',101,'toan'), ('toan_cd02',null,'Cấp số cộng, cấp số nhân',102,'toan'),
  ('toan_cd03',null,'Lũy thừa, mũ, lôgarit',103,'toan'), ('toan_cd04',null,'Hình học không gian',104,'toan'),
  ('toan_cd05',null,'Lý thuyết đồ thị',105,'toan'), ('toan_cd06',null,'Biến cố, xác suất',106,'toan'),
  ('toan_cd07',null,'Xác suất có điều kiện',107,'toan'), ('toan_cd08',null,'Đạo hàm và ứng dụng',108,'toan'),
  ('toan_cd09',null,'Vectơ và hệ tọa độ trong không gian',109,'toan'), ('toan_cd10',null,'Nguyên hàm, tích phân',110,'toan'),
  ('toan_cd11',null,'Số đặc trưng đo mức độ phân tán',111,'toan'), ('toan_cd12',null,'Mặt phẳng, đường thẳng, mặt cầu',112,'toan'),
  ('toan_cd13',null,'Một số chuyên đề khác',113,'toan');

alter table private.thpt_sections drop constraint thpt_sections_type_check, drop constraint thpt_sections_check;
alter table private.thpt_sections
  add constraint thpt_sections_type_check check (type in ('cloze_word','cloze_sentence','arrangement','reading','single_choice','true_false','short_answer')),
  add constraint thpt_sections_passage check ((type in ('cloze_word','cloze_sentence','reading')) = (passage_id is not null));

alter table private.thpt_questions drop constraint thpt_questions_options_check,
  add column content jsonb,                  -- câu dạng ảnh: {img, w, h, stem:[khối], text}
  add column skill_auto boolean not null default false,   -- chuyên đề do máy phân loại
  add constraint thpt_questions_options_check check (jsonb_array_length(options) in (0, 4));

-- Đáp án: A-D | TFFT (Đúng/Sai theo thứ tự a,b,c,d) | số viết dấu chấm, ví dụ -4.41. null: chưa có đáp án.
alter table private.thpt_answers drop constraint thpt_answers_correct_check, drop constraint thpt_answers_key_source_check, alter column correct drop not null;
alter table private.thpt_answers
  add constraint thpt_answers_correct_check check (correct ~ '^([A-D]|[TF]{4}|-?\d+(\.\d+)?)$'),
  add constraint thpt_answers_key_source_check check (key_source in ('file','de_xuat','giao_vien','chua_co')),
  add constraint thpt_answers_has_key check ((correct is null) = (key_source = 'chua_co'));

alter table private.thpt_attempts
  add column scoring jsonb,
  add column set_key text,                   -- bộ luyện của chuyên đề: TOAN-CD01-S1#2
  add column pending_count integer not null default 0;     -- số câu chưa có đáp án; lớn hơn 0 thì score = null
create index thpt_attempts_set on private.thpt_attempts (user_id, set_key) where set_key is not null;
create index thpt_attempts_pending on private.thpt_attempts (id) where pending_count > 0;

alter table private.thpt_attempt_answers drop constraint thpt_attempt_answers_choice_check, add column points numeric(6,3),
  add constraint thpt_attempt_answers_choice_check check (choice ~ '^([A-D]|[TF-]{4}|-?\d+(\.\d+)?)$');

-- ===== Chuẩn hóa câu trả lời. Trả về null nếu bỏ trống hoặc sai định dạng. =====
create function private.thpt_norm(p_type text, p_raw text) returns text
language plpgsql immutable set search_path = '' as $$
declare s text := upper(regexp_replace(coalesce(p_raw, ''), '\s', '', 'g'));
begin
  if p_type = 'true_false' then
    s := translate(s, 'ĐDS', 'TTF');
    return case when s ~ '^[TF-]{4}$' and s <> '----' then s end;
  elsif p_type = 'short_answer' then
    s := replace(translate(s, '−–', '--'), ',', '.');
    if s !~ '^-?\d{1,9}(\.\d{1,9})?$' then return null; end if;
    return trim_scale(s::numeric)::text;
  end if;
  return case when s ~ '^[A-D]$' then s end;
end $$;

create function private.thpt_points(p_type text, p_key text, p_choice text, p_scoring jsonb, p_default numeric) returns numeric
language plpgsql immutable set search_path = '' as $$
declare n integer;
begin
  if p_choice is null then return 0; end if;
  if p_type = 'true_false' then
    select count(*) into n from generate_series(1, 4) i where substr(p_key, i, 1) = substr(p_choice, i, 1);
    return (p_scoring -> 'true_false' ->> n)::numeric;
  elsif p_type = 'short_answer' then
    return case when p_key::numeric = p_choice::numeric then (p_scoring ->> 'short_answer')::numeric else 0 end;
  end if;
  return case when p_key = p_choice then coalesce((p_scoring ->> p_type)::numeric, p_default) else 0 end;
end $$;

create function private.thpt_max_points(p_type text, p_scoring jsonb, p_default numeric) returns numeric
language sql immutable set search_path = '' as $$
  select case when p_type = 'true_false' then (p_scoring -> 'true_false' ->> 4)::numeric else coalesce((p_scoring ->> p_type)::numeric, p_default) end;
$$;

-- Đáp án dùng được: đã có và đã duyệt.
create function private.thpt_keys(p_ids text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  -- Môn Tiếng Anh giữ quy tắc cũ: đáp án lấy từ tài liệu nguồn vẫn dùng để chấm trong lúc chờ kiểm tra lại.
  select coalesce(jsonb_object_agg(k.question_id, k.correct), '{}') from private.thpt_answers k
    join private.thpt_questions q on q.id = k.question_id join private.thpt_exams e on e.id = q.exam_id
   where k.question_id = any(p_ids) and k.correct is not null and (k.review_status = 'ok' or e.subject = 'anh');
$$;

-- ===== Chấm. Câu chưa có đáp án thì để chờ; gọi lại sau khi có đáp án sẽ chấm nốt. =====
create or replace function private.thpt_grade(p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a private.thpt_attempts; k jsonb; pend integer;
begin
  select * into a from private.thpt_attempts where id = p_attempt for update;
  if a.id is null or (a.submitted_at is not null and a.pending_count = 0) then return; end if;
  k := private.thpt_keys(a.question_ids) || a.answer_key;      -- đáp án đã chụp lúc bắt đầu được ưu tiên
  update private.thpt_attempt_answers x set
      points = private.thpt_points(s.type, k ->> x.question_id, x.choice, a.scoring, a.points_per_question),
      is_correct = x.choice is not null and (private.thpt_points(s.type, k ->> x.question_id, x.choice, a.scoring, a.points_per_question)
                   = private.thpt_max_points(s.type, a.scoring, a.points_per_question))
    from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id
   where x.attempt_id = a.id and q.id = x.question_id and k ? x.question_id;
  select count(*) into pend from unnest(a.question_ids) i where not k ? i;
  update private.thpt_attempts set answer_key = k, pending_count = pend,
    correct_count = (select count(*) from private.thpt_attempt_answers where attempt_id = a.id and is_correct),
    score = case when pend = 0 then (select round(coalesce(sum(points), 0), 2) from private.thpt_attempt_answers where attempt_id = a.id) end,
    submitted_at = coalesce(a.submitted_at, least(now(), coalesce(a.deadline_at, now())))
   where id = a.id;
end $$;

create function private.thpt_regrade(p_ids text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select id from private.thpt_attempts where pending_count > 0 and submitted_at is not null and question_ids && p_ids loop
    perform private.thpt_grade(r.id); n := n + 1;
  end loop;
  return n;
end $$;

create or replace function private.thpt_render(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a private.thpt_attempts; done boolean; v jsonb;
begin
  select * into a from private.thpt_attempts where id = p_attempt;
  done := a.submitted_at is not null;
  select jsonb_build_object(
    'id', a.id, 'mode', a.mode, 'exam_id', a.exam_id, 'set_key', a.set_key,
    'title', (select title from private.thpt_exams where id = coalesce(a.exam_id, split_part(a.set_key, '-S', 1))),
    'credit', (select max(e.credit) from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id where q.id = any(a.question_ids)),
    'started_at', a.started_at, 'deadline_at', a.deadline_at, 'submitted_at', a.submitted_at,
    'seconds_left', case when a.deadline_at is null or done then null
                         else greatest(0, floor(extract(epoch from a.deadline_at - now())))::int end,
    'question_count', cardinality(a.question_ids),
    'correct_count', a.correct_count, 'score', a.score, 'pending_count', a.pending_count,
    'sections', (select jsonb_agg(jsonb_build_object(
        'id', s.id, 'type', s.type, 'instruction', s.instruction,
        'passage', (select jsonb_build_object('id', p.id, 'genre', p.genre, 'title', p.title, 'blocks', p.blocks)
             || case when done then jsonb_build_object('translation',
                  coalesce((select t.paragraphs from private.thpt_passage_translations t where t.passage_id = p.id), '[]')) else '{}' end
             from private.thpt_passages p where p.id = s.passage_id),
        'questions', q.items) order by q.ord)
      from (
        select qq.section_id, min(u.ord) as ord, jsonb_agg(
          jsonb_build_object('id', qq.id, 'number', qq.number, 'position', u.ord, 'skill', qq.skill, 'stem_html', qq.stem_html,
            'arrange', qq.arrange, 'content', qq.content, 'options', qq.options,
            'max_points', private.thpt_max_points(ss.type, a.scoring, a.points_per_question),
            'choice', x.choice, 'flagged', coalesce(x.flagged, false))
          || case when done then jsonb_build_object(
               'correct', a.answer_key ->> qq.id, 'points', case when a.answer_key ? qq.id then coalesce(x.points, 0) end,
               'is_correct', case when a.answer_key ? qq.id then coalesce(x.is_correct, false) end, 'stem_vi', k.stem_vi,
               'explanation', case when k.review_status = 'ok' then k.explanation else '[]' end,
               'pending', not a.answer_key ? qq.id,
               'under_review', k.review_status <> 'ok') else '{}' end
          order by u.ord) as items
        from unnest(a.question_ids) with ordinality u(qid, ord)
        join private.thpt_questions qq on qq.id = u.qid
        join private.thpt_sections ss on ss.id = qq.section_id
        join private.thpt_answers k on k.question_id = qq.id
        left join private.thpt_attempt_answers x on x.attempt_id = a.id and x.question_id = qq.id
        group by qq.section_id) q
      join private.thpt_sections s on s.id = q.section_id)
  ) into v;
  return v;
end $$;

-- ===== Hàm cho học sinh. Bỏ trống p_subject thì lấy mọi môn. =====
drop function public.thpt_exam_list();
create function public.thpt_exam_list(p_subject text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  perform private.thpt_close_expired(u);
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'subject', e.subject, 'collection', e.collection, 'title', e.title,
      'school', e.school, 'province', e.province, 'round', e.round, 'school_year', e.school_year, 'credit', e.credit,
      'duration_minutes', e.duration_minutes, 'question_count', e.question_count, 'status', e.status,
      'has_full_key', not exists (select 1 from private.thpt_questions q join private.thpt_answers k on k.question_id = q.id
                                  where q.exam_id = e.id and (k.correct is null or (k.review_status <> 'ok' and e.subject <> 'anh'))),
      'open_attempt', (select id from private.thpt_attempts where user_id = u and exam_id = e.id and submitted_at is null),
      'attempts', (select count(*) from private.thpt_attempts where user_id = u and exam_id = e.id and submitted_at is not null),
      'pending', (select count(*) from private.thpt_attempts where user_id = u and exam_id = e.id and pending_count > 0),
      'best_score', (select max(score) from private.thpt_attempts where user_id = u and exam_id = e.id)) order by e.sort)
    from private.thpt_exams e where e.kind = 'exam' and (p_subject is null or e.subject = p_subject)
     and e.status <> 'archived' and private.thpt_can_access(u, e.id)), '[]');
end $$;

-- Danh sách chuyên đề, hoặc chi tiết một chuyên đề (lý thuyết và các bộ luyện 20 câu).
create function public.thpt_topic_list(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'credit', e.credit, 'question_count', e.question_count,
      'lessons', (select count(*) from private.thpt_lessons l where l.exam_id = e.id),
      'lessons_read', (select count(*) from private.thpt_lesson_reads r join private.thpt_lessons l on l.id = r.lesson_id where l.exam_id = e.id and r.user_id = u),
      'answered', (select count(distinct x.question_id) from private.thpt_attempts a join private.thpt_attempt_answers x on x.attempt_id = a.id
                   join private.thpt_questions q on q.id = x.question_id
                   where a.user_id = u and a.submitted_at is not null and q.exam_id = e.id and x.choice is not null)) order by e.sort)
    from private.thpt_exams e where e.kind = 'topic' and e.subject = p_subject and e.status <> 'archived' and private.thpt_can_access(u, e.id)), '[]');
end $$;

create function public.thpt_topic(p_topic_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  if not private.thpt_can_access(u, p_topic_id) then raise exception 'KHONG_CO_QUYEN' using errcode = '42501'; end if;
  return (select jsonb_build_object('id', e.id, 'subject', e.subject, 'title', e.title, 'credit', e.credit,
      'lessons', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'pages', l.pages,
                   'read', exists (select 1 from private.thpt_lesson_reads r where r.lesson_id = l.id and r.user_id = u)) order by l.position)
                  from private.thpt_lessons l where l.exam_id = e.id), '[]'),
      'sets', coalesce((select jsonb_agg(z.o order by z.pos, z.part) from (
          select s.position as pos, p as part, jsonb_build_object('set_key', s.id || '#' || p, 'section_id', s.id, 'part', p, 'type', s.type,
              'instruction', s.instruction, 'question_count', least(20, s.n - (p - 1) * 20),
              'last_attempt', (select jsonb_build_object('id', a.id, 'submitted_at', a.submitted_at, 'score', a.score,
                                 'correct_count', a.correct_count, 'pending_count', a.pending_count)
                               from private.thpt_attempts a where a.user_id = u and a.set_key = s.id || '#' || p order by a.started_at desc limit 1)) as o
          from (select s1.*, (select count(*)::int from private.thpt_questions q where q.section_id = s1.id) as n
                  from private.thpt_sections s1 where s1.exam_id = e.id) s, generate_series(1, ceil(s.n / 20.0)::int) p) z), '[]'))
    from private.thpt_exams e where e.id = p_topic_id and e.kind = 'topic');
end $$;

create function public.thpt_mark_lesson(p_lesson_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  if not exists (select 1 from private.thpt_lessons l where l.id = p_lesson_id and private.thpt_can_access(u, l.exam_id)) then
    raise exception 'KHONG_CO_QUYEN' using errcode = '42501'; end if;
  insert into private.thpt_lesson_reads (user_id, lesson_id) values (u, p_lesson_id) on conflict do nothing;
end $$;

drop function public.thpt_skill_list();
create function public.thpt_skill_list(p_subject text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return (select jsonb_agg(jsonb_build_object('id', s.id, 'subject', s.subject, 'type', s.type, 'name', s.name_vi,
      'question_count', (select count(*) from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id
                         where q.skill = s.id and q.copied_from is null and not q.skill_auto and e.status = 'published' and private.thpt_can_access(u, e.id))) order by s.sort)
    from private.thpt_skills s where p_subject is null or s.subject = p_subject);
end $$;

create or replace function public.thpt_start_exam(p_exam_id text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); e private.thpt_exams; v uuid; ids text[];
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  perform private.thpt_close_expired(u);
  select * into e from private.thpt_exams where id = p_exam_id and kind = 'exam';
  if e.id is null or not private.thpt_can_access(u, p_exam_id) then raise exception 'KHONG_CO_QUYEN' using errcode = '42501'; end if;
  select id into v from private.thpt_attempts where user_id = u
     and (client_id = p_client_id or (exam_id = p_exam_id and submitted_at is null))
     order by (submitted_at is null) desc limit 1;
  if v is null then
    select array_agg(id order by number) into ids from private.thpt_questions where exam_id = e.id;
    insert into private.thpt_attempts (user_id, client_id, mode, exam_id, exam_version, question_ids, answer_key, points_per_question, scoring, deadline_at)
    values (u, p_client_id, 'exam', e.id, e.version, ids, private.thpt_keys(ids), e.points_per_question,
            (select scoring from private.thpt_subjects where id = e.subject), now() + make_interval(mins => e.duration_minutes))
    returning id into v;
  end if;
  return private.thpt_render(v);
end $$;

create function private.thpt_new_practice(p_user uuid, p_client_id uuid, p_ids text[], p_set text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v uuid; w numeric := round(10.0 / cardinality(p_ids), 4);
begin
  insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question, scoring, set_key)
  values (p_user, p_client_id, 'practice', p_ids, private.thpt_keys(p_ids), w,
          jsonb_build_object('single_choice', w, 'short_answer', w, 'true_false', jsonb_build_array(0, w / 4, w / 2, w * 3 / 4, w)), p_set)
  returning id into v;
  return private.thpt_render(v);
end $$;

-- Một bộ 20 câu của chuyên đề, theo đúng thứ tự trong tài liệu.
create function public.thpt_start_set(p_set_key text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); v uuid; ids text[]; sec text := split_part(p_set_key, '#', 1); part int := nullif(split_part(p_set_key, '#', 2), '')::int;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select id into v from private.thpt_attempts where user_id = u and (client_id = p_client_id or (set_key = p_set_key and submitted_at is null)) limit 1;
  if v is not null then return private.thpt_render(v); end if;
  select array_agg(id order by number) into ids from (select q.id, q.number from private.thpt_questions q
     where q.section_id = sec and private.thpt_can_access(u, q.exam_id) order by q.number limit 20 offset greatest(part - 1, 0) * 20) z;
  if ids is null then raise exception 'KHONG_CO_CAU_HOI' using errcode = 'P0002'; end if;
  return private.thpt_new_practice(u, p_client_id, ids, p_set_key);
end $$;

-- Luyện ngẫu nhiên theo dạng hoặc chuyên đề. p_type lọc thêm hình thức; p_has_key chỉ lấy câu chấm được ngay.
drop function public.thpt_start_practice(text, integer, uuid);
create function public.thpt_start_practice(p_skill text, p_count integer, p_client_id uuid, p_type text default null, p_has_key boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); v uuid; ids text[]; n integer := least(greatest(coalesce(p_count, 10), 1), 40);
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select id into v from private.thpt_attempts where user_id = u and client_id = p_client_id;
  if v is not null then return private.thpt_render(v); end if;
  if p_skill like 'cloze\_%' then
    with s as (select s.id, s.last_no - s.first_no + 1 as size, random() as r from private.thpt_sections s
               join private.thpt_exams e on e.id = s.exam_id
               where s.type = p_skill and e.status = 'published'
                 and not exists (select 1 from private.thpt_questions c where c.section_id = s.id and c.copied_from is not null)
                 and private.thpt_can_access(u, e.id)),
         c as (select id, r, sum(size) over (order by r, id) - size as before from s)
    select array_agg(q.id order by c.r, q.number) into ids from c join private.thpt_questions q on q.section_id = c.id where c.before < n;
  else
    select array_agg(id) into ids from (
      select q.id from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id
        join private.thpt_sections s on s.id = q.section_id join private.thpt_answers k on k.question_id = q.id
       where q.skill = p_skill and q.copied_from is null and not q.skill_auto and e.status = 'published' and (p_type is null or s.type = p_type)
         and (k.review_status = 'ok' or (e.subject <> 'anh' and not p_has_key)) and (not p_has_key or k.correct is not null)
         and private.thpt_can_access(u, e.id)
       order by random() limit n) z;
  end if;
  if ids is null then raise exception 'KHONG_CO_CAU_HOI' using errcode = 'P0002'; end if;
  return private.thpt_new_practice(u, p_client_id, ids, null);
end $$;

create or replace function public.thpt_save_answer(p_attempt_id uuid, p_question_id text, p_choice text, p_flagged boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a private.thpt_attempts := private.thpt_owned(p_attempt_id); t text; c text;
begin
  select * into a from private.thpt_attempts where id = a.id for share;
  if a.submitted_at is not null then raise exception 'DA_NOP_BAI'; end if;
  if a.deadline_at is not null and now() > a.deadline_at + interval '10 seconds' then raise exception 'HET_GIO'; end if;
  if not p_question_id = any(a.question_ids) then raise exception 'SAI_CAU_HOI'; end if;
  select s.type into t from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = p_question_id;
  c := private.thpt_norm(t, p_choice);
  if c is null and coalesce(trim(p_choice), '') not in ('', '----') then raise exception 'SAI_DINH_DANG'; end if;
  insert into private.thpt_attempt_answers (attempt_id, question_id, choice, flagged)
  values (a.id, p_question_id, c, coalesce(p_flagged, false))
  on conflict (attempt_id, question_id) do update set choice = excluded.choice, flagged = excluded.flagged, updated_at = now();
  return jsonb_build_object('ok', true, 'choice', c, 'server_time', now());
end $$;

drop function public.thpt_history(integer);
create function public.thpt_history(p_limit integer default 50, p_subject text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  perform private.thpt_close_expired(u);
  return coalesce((select jsonb_agg(to_jsonb(z)) from (
    select a.id, f.subject, a.mode, a.exam_id, a.set_key, coalesce(e.title, 'Luyện tập: ' || f.name_vi) as title,
           a.started_at, a.submitted_at, a.correct_count, cardinality(a.question_ids) as question_count, a.pending_count, a.score
      from private.thpt_attempts a left join private.thpt_exams e on e.id = a.exam_id
      join lateral (select s.name_vi, s.subject from private.thpt_questions q join private.thpt_skills s on s.id = q.skill where q.id = a.question_ids[1]) f on true
     where a.user_id = u and (p_subject is null or f.subject = p_subject) order by a.started_at desc limit least(greatest(p_limit, 1), 200)) z), '[]');
end $$;

drop function public.thpt_mistakes(integer);
create function public.thpt_mistakes(p_limit integer default 100, p_subject text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return coalesce((select jsonb_agg(to_jsonb(z)) from (
    select l.question_id, l.attempt_id, l.choice, q.number, q.skill, s.name_vi as skill_name, s.subject, e.title as exam_title, l.submitted_at
    from (select distinct on (x.question_id) x.question_id, x.attempt_id, x.choice, x.is_correct, a.submitted_at
            from private.thpt_attempt_answers x join private.thpt_attempts a on a.id = x.attempt_id
           where a.user_id = u and a.submitted_at is not null and x.choice is not null and x.is_correct is not null
           order by x.question_id, a.submitted_at desc) l
    join private.thpt_questions q on q.id = l.question_id join private.thpt_skills s on s.id = q.skill
    join private.thpt_exams e on e.id = q.exam_id
    where not l.is_correct and (p_subject is null or s.subject = p_subject) order by l.submitted_at desc limit least(greatest(p_limit, 1), 500)) z), '[]');
end $$;

drop function public.thpt_skill_stats();
create function public.thpt_skill_stats(p_subject text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('skill', s.id, 'name', s.name_vi, 'subject', s.subject, 'type', s.type, 'answered', z.n, 'correct', z.c) order by s.sort)
    from (select q.skill, count(*) n, count(*) filter (where x.is_correct) c
            from private.thpt_attempt_answers x join private.thpt_attempts a on a.id = x.attempt_id
            join private.thpt_questions q on q.id = x.question_id
           where a.user_id = u and a.submitted_at is not null and x.choice is not null and x.is_correct is not null group by q.skill) z
    join private.thpt_skills s on s.id = z.skill where p_subject is null or s.subject = p_subject), '[]');
end $$;

-- ===== Hàm cho giáo viên =====
create function public.thpt_admin_key_progress(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.thpt_staff_uid();
  return (select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'title', e.title, 'status', e.status, 'question_count', e.question_count,
      'co_dap_an', z.ok, 'cho_duyet', z.wait, 'thieu', z.miss,
      'bai_dang_cho', (select count(*) from private.thpt_attempts a where a.exam_id = e.id and a.pending_count > 0)) order by e.sort)
    from private.thpt_exams e join lateral (select count(*) filter (where k.correct is not null and k.review_status = 'ok') ok,
        count(*) filter (where k.correct is not null and k.review_status <> 'ok') wait, count(*) filter (where k.correct is null) miss
      from private.thpt_questions q join private.thpt_answers k on k.question_id = q.id where q.exam_id = e.id) z on true
    where e.subject = p_subject);
end $$;

create or replace function public.thpt_admin_review_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.thpt_staff_uid();
  return coalesce((select jsonb_agg(jsonb_build_object('question_id', q.id, 'exam_id', e.id, 'subject', e.subject, 'exam_title', e.title, 'number', q.number,
      'type', s.type, 'stem_html', q.stem_html, 'arrange', q.arrange, 'content', q.content, 'options', q.options, 'correct', k.correct,
      'key_source', k.key_source, 'explanation', k.explanation, 'review_note', k.review_note) order by e.sort, q.number)
    from private.thpt_answers k join private.thpt_questions q on q.id = k.question_id join private.thpt_sections s on s.id = q.section_id
    join private.thpt_exams e on e.id = q.exam_id
    where k.correct is not null and k.review_status = 'can_duyet'), '[]');
end $$;

-- Nhập nhanh đáp án một đề. p_keys: {"1":"A","13":"ĐSSĐ","17":"4,41"}. Câu sai định dạng được trả về trong "loi" và không ghi.
create function public.thpt_admin_import_keys(p_exam_id text, p_keys jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_staff_uid(); r record; c text; ok int := 0; bad jsonb := '[]'; ids text[] := '{}'; chg boolean := false;
begin
  for r in select x.key, x.value, q.id, s.type, k.correct from jsonb_each_text(p_keys) x
           left join private.thpt_questions q on q.exam_id = p_exam_id and q.number::text = x.key
           left join private.thpt_sections s on s.id = q.section_id left join private.thpt_answers k on k.question_id = q.id loop
    c := case when r.id is not null then private.thpt_norm(r.type, r.value) end;
    if c is null or c ~ '^[TF-]*-[TF-]*$' and r.type = 'true_false' then bad := bad || jsonb_build_object('cau', r.key, 'gia_tri', r.value); continue; end if;
    chg := chg or (r.correct is not null and r.correct <> c);
    update private.thpt_answers set correct = c, key_source = 'giao_vien', review_status = 'ok', reviewed_by = u, reviewed_at = now(),
      explanation = case when r.correct is distinct from c then '[]' else explanation end,
      explanation_source = case when r.correct is distinct from c then 'khong_co' else explanation_source end where question_id = r.id;
    ok := ok + 1; ids := ids || r.id;
  end loop;
  if chg then update private.thpt_exams set version = version + 1, updated_at = now() where id = p_exam_id; end if;
  return jsonb_build_object('da_nhap', ok, 'loi', bad, 'bai_cham_lai', private.thpt_regrade(ids));
end $$;

-- Duyệt mọi đáp án đang chờ của một đề, sau khi giáo viên đã xem.
create function public.thpt_admin_approve_exam(p_exam_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_staff_uid(); ids text[];
begin
  with z as (update private.thpt_answers k set review_status = 'ok', reviewed_by = u, reviewed_at = now()
      from private.thpt_questions q where q.id = k.question_id and q.exam_id = p_exam_id and k.correct is not null and k.review_status <> 'ok' returning k.question_id)
  select coalesce(array_agg(question_id), '{}') into ids from z;
  return jsonb_build_object('da_duyet', cardinality(ids), 'bai_cham_lai', private.thpt_regrade(ids));
end $$;

create or replace function public.thpt_admin_set_answer(p_question_id text, p_correct text, p_explanation jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_staff_uid(); old private.thpt_answers; t text; c text;
begin
  select * into old from private.thpt_answers where question_id = p_question_id for update;
  if old.question_id is null then raise exception 'KHONG_TIM_THAY_CAU_HOI' using errcode = 'P0002'; end if;
  select s.type into t from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = p_question_id;
  c := private.thpt_norm(t, p_correct);
  if c is null or (t = 'true_false' and c like '%-%') then raise exception 'SAI_DINH_DANG'; end if;
  update private.thpt_answers set correct = c, explanation = coalesce(p_explanation, explanation),
    key_source = case when old.correct is distinct from c then 'giao_vien' else key_source end,
    explanation_source = case when p_explanation is null then explanation_source else 'bien_soan' end,
    review_status = 'ok', reviewed_by = u, reviewed_at = now() where question_id = p_question_id;
  if old.correct is not null and old.correct <> c then
    update private.thpt_exams set version = version + 1, updated_at = now()
     where id = (select exam_id from private.thpt_questions where id = p_question_id);
  end if;
  perform private.thpt_regrade(array[p_question_id]);
end $$;

-- ===== Kho ảnh riêng tư. Đường dẫn: toan/<mã đề>/<mã câu>.webp =====
create function public.thpt_media_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and private.thpt_can_access(auth.uid(), split_part(p_name, '/', 2));
$$;
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('thpt-media', 'thpt-media', false) on conflict (id) do nothing;
    execute 'create policy thpt_media_read on storage.objects for select to authenticated using (bucket_id = ''thpt-media'' and public.thpt_media_ok(name))';
  end if;
end $$;

-- ===== Quyền =====
do $$ declare f record; t text; begin
  for t in select tablename from pg_tables where schemaname = 'private' and tablename like 'thpt\_%' loop
    execute format('alter table private.%I enable row level security', t);
    execute format('revoke all on private.%I from public, anon, authenticated', t);
  end loop;
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('private','public') and p.proname like 'thpt\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
