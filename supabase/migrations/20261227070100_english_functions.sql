-- Luyện đề Tiếng Anh THPT: các hàm. Tất cả là security definer và tự kiểm tra quyền.

-- ===== Hai hàm nối với hệ thống tài khoản. Có LMS sẵn thì chỉ cần sửa hai hàm này. =====
create function private.thpt_is_staff(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.thpt_members where user_id = p_user and is_active and role in ('teacher','admin'));
$$;

create function private.thpt_can_access(p_user uuid, p_exam text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.thpt_is_staff(p_user)
      or exists (select 1 from private.thpt_exams e where e.id = p_exam and e.status = 'published'
           and (coalesce((select value = 'true'::jsonb from private.thpt_settings where key = 'open_access'), false)
                or exists (select 1 from private.thpt_members m where m.user_id = p_user and m.is_active)));
$$;

create function private.thpt_uid() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'CHUA_DANG_NHAP' using errcode = '42501'; end if;
  return auth.uid();
end $$;

-- ===== Chấm bài. Chạy lại nhiều lần vẫn cho một kết quả. =====
create function private.thpt_grade(p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a private.thpt_attempts; n integer;
begin
  select * into a from private.thpt_attempts where id = p_attempt for update;
  if a.id is null or a.submitted_at is not null then return; end if;
  update private.thpt_attempt_answers x set is_correct = (x.choice is not null and x.choice = a.answer_key ->> x.question_id)
    where x.attempt_id = a.id;
  select count(*) into n from private.thpt_attempt_answers where attempt_id = a.id and is_correct;
  update private.thpt_attempts set correct_count = n, score = round(n * a.points_per_question, 2),
    submitted_at = least(now(), coalesce(a.deadline_at, now())) where id = a.id;
end $$;

create function private.thpt_close_expired(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from private.thpt_attempts where user_id = p_user and submitted_at is null
           and deadline_at < now() - interval '10 seconds' loop
    perform private.thpt_grade(r.id);
  end loop;
end $$;

-- ===== Dựng nội dung một lượt làm. Đáp án chỉ có khi đã nộp. =====
create function private.thpt_render(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a private.thpt_attempts; done boolean; v jsonb;
begin
  select * into a from private.thpt_attempts where id = p_attempt;
  done := a.submitted_at is not null;
  select jsonb_build_object(
    'id', a.id, 'mode', a.mode, 'exam_id', a.exam_id,
    'title', (select title from private.thpt_exams where id = a.exam_id),
    'started_at', a.started_at, 'deadline_at', a.deadline_at, 'submitted_at', a.submitted_at,
    'seconds_left', case when a.deadline_at is null or done then null
                         else greatest(0, floor(extract(epoch from a.deadline_at - now())))::int end,
    'question_count', cardinality(a.question_ids),
    'correct_count', a.correct_count, 'score', a.score,
    'sections', (select jsonb_agg(jsonb_build_object(
        'id', s.id, 'type', s.type, 'instruction', s.instruction,
        'passage', (select jsonb_build_object('id', p.id, 'genre', p.genre, 'title', p.title, 'blocks', p.blocks)
             || case when done then jsonb_build_object('translation',
                  coalesce((select t.paragraphs from private.thpt_passage_translations t where t.passage_id = p.id), '[]')) else '{}' end
             from private.thpt_passages p where p.id = s.passage_id),
        'questions', q.items) order by q.ord)
      from (
        select qq.section_id, min(u.ord) as ord, jsonb_agg(
          jsonb_build_object('id', qq.id, 'number', qq.number, 'skill', qq.skill, 'stem_html', qq.stem_html,
            'arrange', qq.arrange, 'options', qq.options,
            'choice', x.choice, 'flagged', coalesce(x.flagged, false))
          || case when done then jsonb_build_object(
               'correct', a.answer_key ->> qq.id, 'is_correct', coalesce(x.is_correct, false), 'stem_vi', k.stem_vi,
               'explanation', case when k.review_status = 'ok' then k.explanation else '[]' end,
               'under_review', k.review_status <> 'ok') else '{}' end
          order by qq.number) as items
        from unnest(a.question_ids) with ordinality u(qid, ord)
        join private.thpt_questions qq on qq.id = u.qid
        join private.thpt_answers k on k.question_id = qq.id
        left join private.thpt_attempt_answers x on x.attempt_id = a.id and x.question_id = qq.id
        group by qq.section_id) q
      join private.thpt_sections s on s.id = q.section_id)
  ) into v;
  return v;
end $$;

create function private.thpt_owned(p_attempt uuid) returns private.thpt_attempts
language plpgsql security definer set search_path = '' as $$
declare a private.thpt_attempts;
begin
  select * into a from private.thpt_attempts where id = p_attempt and user_id = private.thpt_uid();
  if a.id is null then raise exception 'KHONG_TIM_THAY_BAI_LAM' using errcode = 'P0002'; end if;
  return a;
end $$;

-- ===== Hàm cho học sinh =====
create function public.thpt_exam_list() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  perform private.thpt_close_expired(u);
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'school', e.school, 'province', e.province,
      'round', e.round, 'school_year', e.school_year, 'duration_minutes', e.duration_minutes, 'question_count', e.question_count,
      'status', e.status,
      'open_attempt', (select id from private.thpt_attempts where user_id = u and exam_id = e.id and submitted_at is null),
      'attempts', (select count(*) from private.thpt_attempts where user_id = u and exam_id = e.id and submitted_at is not null),
      'best_score', (select max(score) from private.thpt_attempts where user_id = u and exam_id = e.id)) order by e.sort)
    from private.thpt_exams e where e.status <> 'archived' and private.thpt_can_access(u, e.id)), '[]');
end $$;

create function public.thpt_skill_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return (select jsonb_agg(jsonb_build_object('id', s.id, 'type', s.type, 'name', s.name_vi,
      'question_count', (select count(*) from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id
                         where q.skill = s.id and e.status = 'published' and private.thpt_can_access(u, e.id))) order by s.sort)
    from private.thpt_skills s);
end $$;

create function public.thpt_start_exam(p_exam_id text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); e private.thpt_exams; v uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  perform private.thpt_close_expired(u);
  select * into e from private.thpt_exams where id = p_exam_id;
  if e.id is null or not private.thpt_can_access(u, p_exam_id) then raise exception 'KHONG_CO_QUYEN' using errcode = '42501'; end if;
  select id into v from private.thpt_attempts where user_id = u
     and (client_id = p_client_id or (exam_id = p_exam_id and submitted_at is null))
     order by (submitted_at is null) desc limit 1;
  if v is null then
    insert into private.thpt_attempts (user_id, client_id, mode, exam_id, exam_version, question_ids, answer_key, points_per_question, deadline_at)
    select u, p_client_id, 'exam', e.id, e.version, array_agg(q.id order by q.number), jsonb_object_agg(q.id, k.correct),
           e.points_per_question, now() + make_interval(mins => e.duration_minutes)
      from private.thpt_questions q join private.thpt_answers k on k.question_id = q.id where q.exam_id = e.id
    returning id into v;
  end if;
  return private.thpt_render(v);
end $$;

-- Luyện theo dạng. Dạng điền ô trống lấy cả cụm câu của một bài, vì các ô dùng chung ngữ cảnh.
create function public.thpt_start_practice(p_skill text, p_count integer, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); v uuid; ids text[]; n integer := least(greatest(coalesce(p_count, 10), 1), 40);
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select id into v from private.thpt_attempts where user_id = u and client_id = p_client_id;
  if v is not null then return private.thpt_render(v); end if;
  if p_skill like 'cloze\_%' then
    with s as (select s.id, s.last_no - s.first_no + 1 as size, random() as r from private.thpt_sections s
               join private.thpt_exams e on e.id = s.exam_id
               where s.type = p_skill and e.status = 'published' and private.thpt_can_access(u, e.id)),
         c as (select id, r, sum(size) over (order by r, id) - size as before from s)
    select array_agg(q.id order by c.r, q.number) into ids from c join private.thpt_questions q on q.section_id = c.id where c.before < n;
  else
    select array_agg(id) into ids from (
      select q.id from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id
        join private.thpt_answers k on k.question_id = q.id
       where q.skill = p_skill and e.status = 'published' and k.review_status = 'ok' and private.thpt_can_access(u, e.id)
       order by random() limit n) z;
  end if;
  if ids is null then raise exception 'KHONG_CO_CAU_HOI' using errcode = 'P0002'; end if;
  insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question)
  select u, p_client_id, 'practice', ids, jsonb_object_agg(k.question_id, k.correct), round(10.0 / cardinality(ids), 4)
    from private.thpt_answers k where k.question_id = any(ids)
  returning id into v;
  return private.thpt_render(v);
end $$;

create function public.thpt_get_attempt(p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a private.thpt_attempts := private.thpt_owned(p_attempt_id);
begin
  perform private.thpt_close_expired(a.user_id);
  return private.thpt_render(a.id);
end $$;

create function public.thpt_save_answer(p_attempt_id uuid, p_question_id text, p_choice text, p_flagged boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a private.thpt_attempts := private.thpt_owned(p_attempt_id);
begin
  select * into a from private.thpt_attempts where id = a.id for share;
  if a.submitted_at is not null then raise exception 'DA_NOP_BAI'; end if;
  if a.deadline_at is not null and now() > a.deadline_at + interval '10 seconds' then raise exception 'HET_GIO'; end if;
  if not p_question_id = any(a.question_ids) then raise exception 'SAI_CAU_HOI'; end if;
  insert into private.thpt_attempt_answers (attempt_id, question_id, choice, flagged)
  values (a.id, p_question_id, p_choice, coalesce(p_flagged, false))
  on conflict (attempt_id, question_id) do update set choice = excluded.choice, flagged = excluded.flagged, updated_at = now();
  return jsonb_build_object('ok', true, 'server_time', now());
end $$;

create function public.thpt_submit(p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a private.thpt_attempts := private.thpt_owned(p_attempt_id);
begin
  perform private.thpt_grade(a.id);
  return private.thpt_render(a.id);
end $$;

create function public.thpt_history(p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  perform private.thpt_close_expired(u);
  return coalesce((select jsonb_agg(to_jsonb(z)) from (
    select a.id, a.mode, a.exam_id, coalesce(e.title, 'Luyện tập: ' || (select s.name_vi from private.thpt_questions q
             join private.thpt_skills s on s.id = q.skill where q.id = a.question_ids[1])) as title,
           a.started_at, a.submitted_at, a.correct_count, cardinality(a.question_ids) as question_count, a.score
      from private.thpt_attempts a left join private.thpt_exams e on e.id = a.exam_id
     where a.user_id = u order by a.started_at desc limit least(greatest(p_limit, 1), 200)) z), '[]');
end $$;

-- Sổ tay câu sai: câu mà lần trả lời gần nhất vẫn sai.
create function public.thpt_mistakes(p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return coalesce((select jsonb_agg(to_jsonb(z)) from (
    select l.question_id, l.attempt_id, l.choice, q.number, q.skill, s.name_vi as skill_name, e.title as exam_title, l.submitted_at
    from (select distinct on (x.question_id) x.question_id, x.attempt_id, x.choice, x.is_correct, a.submitted_at
            from private.thpt_attempt_answers x join private.thpt_attempts a on a.id = x.attempt_id
           where a.user_id = u and a.submitted_at is not null and x.choice is not null
           order by x.question_id, a.submitted_at desc) l
    join private.thpt_questions q on q.id = l.question_id join private.thpt_skills s on s.id = q.skill
    join private.thpt_exams e on e.id = q.exam_id
    where not l.is_correct order by l.submitted_at desc limit least(greatest(p_limit, 1), 500)) z), '[]');
end $$;

create function public.thpt_skill_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('skill', s.id, 'name', s.name_vi, 'type', s.type, 'answered', z.n, 'correct', z.c) order by s.sort)
    from (select q.skill, count(*) n, count(*) filter (where x.is_correct) c
            from private.thpt_attempt_answers x join private.thpt_attempts a on a.id = x.attempt_id
            join private.thpt_questions q on q.id = x.question_id
           where a.user_id = u and a.submitted_at is not null and x.choice is not null group by q.skill) z
    join private.thpt_skills s on s.id = z.skill), '[]');
end $$;

-- ===== Hàm cho giáo viên =====
create function private.thpt_staff_uid() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  if not private.thpt_is_staff(u) then raise exception 'KHONG_CO_QUYEN' using errcode = '42501'; end if;
  return u;
end $$;

create function public.thpt_admin_exam(p_exam_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.thpt_staff_uid();
  return (select to_jsonb(e) || jsonb_build_object(
      'sections', (select jsonb_agg(to_jsonb(s) order by s.position) from private.thpt_sections s where s.exam_id = e.id),
      'passages', (select jsonb_agg(to_jsonb(p) || jsonb_build_object('translation', t.paragraphs) order by p.position)
                   from private.thpt_passages p left join private.thpt_passage_translations t on t.passage_id = p.id where p.exam_id = e.id),
      'questions', (select jsonb_agg(to_jsonb(q) || to_jsonb(k) order by q.number)
                    from private.thpt_questions q join private.thpt_answers k on k.question_id = q.id where q.exam_id = e.id))
    from private.thpt_exams e where e.id = p_exam_id);
end $$;

create function public.thpt_admin_review_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.thpt_staff_uid();
  return coalesce((select jsonb_agg(jsonb_build_object('question_id', q.id, 'exam_id', e.id, 'exam_title', e.title, 'number', q.number,
      'stem_html', q.stem_html, 'arrange', q.arrange, 'options', q.options, 'correct', k.correct, 'key_source', k.key_source,
      'explanation', k.explanation, 'review_note', k.review_note) order by e.sort, q.number)
    from private.thpt_answers k join private.thpt_questions q on q.id = k.question_id join private.thpt_exams e on e.id = q.exam_id
    where k.review_status = 'can_duyet'), '[]');
end $$;

-- Duyệt hoặc sửa đáp án. Bài đã nộp giữ nguyên điểm; lượt làm mới dùng đáp án mới.
create function public.thpt_admin_set_answer(p_question_id text, p_correct text, p_explanation jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_staff_uid(); old text;
begin
  select correct into old from private.thpt_answers where question_id = p_question_id for update;
  if old is null then raise exception 'KHONG_TIM_THAY_CAU_HOI' using errcode = 'P0002'; end if;
  update private.thpt_answers set correct = p_correct, explanation = coalesce(p_explanation, explanation),
    explanation_source = case when p_explanation is null then explanation_source else 'bien_soan' end,
    review_status = 'ok', reviewed_by = u, reviewed_at = now() where question_id = p_question_id;
  if old <> p_correct then
    update private.thpt_exams set version = version + 1, updated_at = now()
     where id = (select exam_id from private.thpt_questions where id = p_question_id);
  end if;
end $$;

create function public.thpt_admin_set_status(p_exam_id text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.thpt_staff_uid();
  update private.thpt_exams set status = p_status, updated_at = now() where id = p_exam_id;
  if not found then raise exception 'KHONG_TIM_THAY_DE' using errcode = 'P0002'; end if;
end $$;

-- ===== Quyền gọi hàm =====
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('private','public') and p.proname like 'thpt\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
