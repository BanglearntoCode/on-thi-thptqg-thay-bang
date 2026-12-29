-- Bài thử 12 câu cho khách và một đề miễn phí mỗi môn cho người đã đăng nhập.
-- Khách chỉ gọi được ba hàm trial_*: danh sách môn có bài thử, đọc đúng bộ câu cố định (không đáp án), nộp để máy chủ chấm. Không lưu gì về khách ngoài bộ đếm chống gọi dồn dập.
-- Đề miễn phí mở đúng một đề, không mở khóa, không mở luyện tập từ kho câu, vẫn giữ 15 lượt.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261229140000_free_trial.sql.

create table private.trial_sets (
  subject_id uuid primary key references public.subjects (id),
  engine text not null check (engine in ('standard', 'reading')),
  questions text[] not null check (cardinality(questions) between 1 and 20),
  minutes smallint not null default 15 check (minutes between 5 and 60),
  updated_at timestamptz not null default now()
);
comment on table private.trial_sets is 'Bộ câu cố định của bài thử, theo thứ tự hiện ra. Câu nào không còn đạt private.trial_problems thì bài thử của môn tự đóng';

create table private.free_exams (
  subject_id uuid primary key references public.subjects (id),
  resource_id text not null check (resource_id ~ '^(standard|reading):exam:.+$'),
  updated_by uuid, -- không khóa ngoại: giữ nguyên khi tài khoản bị xóa
  updated_at timestamptz not null default now()
);
comment on table private.free_exams is 'Mỗi môn tối đa một đề miễn phí. Đăng nhập là làm được, không cần quyền học';

-- Bộ đếm gọi dồn dập. network là mã băm có muối đổi mỗi ngày, không suy ngược ra địa chỉ mạng; dòng cũ bị xóa sau một giờ.
create table private.trial_hits (
  slot timestamptz not null,
  network text not null,
  hits integer not null default 1,
  primary key (slot, network)
);
create table private.trial_salts (day date primary key, salt text not null default gen_random_uuid()::text || gen_random_uuid()::text);

alter table private.trial_sets enable row level security;
alter table private.free_exams enable row level security;
alter table private.trial_hits enable row level security;
alter table private.trial_salts enable row level security;
revoke all on private.trial_sets, private.free_exams, private.trial_hits, private.trial_salts from public, anon, authenticated;

-- Đề miễn phí -----------------------------------------------------------------

-- Khớp đúng mã đề: không tính bản rút gọn -AN, đề con, đề khác trong khóa. Đề nháp, cất, chỉ quản trị viên hoặc khóa đang đóng thì không còn miễn phí.
create function private.is_free(p_resource text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.current_user_id() is not null and exists (select 1 from private.free_exams f where f.resource_id = p_resource and (
    exists (select 1 from private.thpt_exams e join public.courses c on c.id = e.course_id
      where 'reading:exam:' || e.id = f.resource_id and e.kind = 'exam' and e.status = 'published' and c.status = 'active' and c.subject_id = f.subject_id)
    or exists (select 1 from public.exams e left join public.courses c on c.id = e.course_id
      where 'standard:exam:' || e.code = f.resource_id and e.status = 'published' and e.restricted_at is null and coalesce(c.status, 'active') = 'active' and e.subject_id = f.subject_id)))
$$;

-- Mở được đề ở bộ câu hỏi thpt_*: có quyền học, hoặc là đề miễn phí. Kho luyện tập, chuyên đề và sổ câu sai vẫn chỉ hỏi thpt_can_access.
create function private.thpt_can_open(p_user uuid, p_exam text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.thpt_can_access(p_user, p_exam) or p_user = auth.uid() and private.is_free('reading:exam:' || p_exam)
$$;

-- Quyền học được cấp, không tính đề miễn phí. Dùng để đếm số đề đã được mở của một khóa.
create function private.has_exam_rule(target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exams e
    left join public.courses c on c.id = e.course_id
    left join public.course_modules m on m.id = e.module_id
    where e.id = target_exam and e.status = 'published' and (
      ((e.course_id is null or c.status = 'active') and app.has_rule(e.subject_id, e.course_id, m.topic_id, e.id))
      or exists (select 1 from public.assignments a
        where a.exam_id = e.id and a.status = 'published' and a.opens_at <= now() and app.is_assigned(a.id))))
$$;

create or replace function app.has_exam_access(target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_exam_rule(target_exam) or private.is_free((select 'standard:exam:' || e.code from public.exams e where e.id = target_exam))
$$;

create or replace function private.course_units(c public.courses, out units integer, out granted integer)
language sql stable set search_path = '' as $$
  select count(*)::integer, (count(*) filter (where ok))::integer from (
    select private.thpt_can_access(auth.uid(), e.id) as ok from private.thpt_exams e where c.engine = 'reading' and e.course_id = c.id and e.kind = c.kind and e.status = 'published'
    union all select app.has_module_access(m.id) from public.course_modules m where c.engine = 'standard' and c.kind = 'topic' and m.course_id = c.id
      and (exists (select 1 from public.lessons l where l.module_id = m.id and l.status = 'published') or exists (select 1 from public.exams e where e.module_id = m.id and e.status = 'published'))
    union all select private.has_exam_rule(e.id) from public.exams e where c.engine = 'standard' and c.kind = 'exam' and e.course_id = c.id and e.parent_exam_id is null and e.status = 'published') x
$$;

-- Đề miễn phí không phải chờ lộ trình, vì người chưa có mã không học được chuyên đề nào.
create or replace function private.study_access(p_resource text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare me uuid := auth.uid(); info record; kind text := split_part(p_resource, ':', 2); key text := split_part(p_resource, ':', 3);
  allowed boolean := false; paused boolean := false; reason text; used integer; top integer; resume uuid; submitted boolean; missing jsonb := '[]'; actions jsonb := '[]'; e public.exams;
begin
  select * into info from private.resource_info(p_resource);
  -- Đề chỉ quản trị viên: với người khác thì như không có, không lộ cả tên đề.
  if p_resource like 'standard:exam:%' and not app.is_admin() and exists (select 1 from public.exams x where (x.code = key or x.code is null and x.id::text = key) and x.restricted_at is not null) then select * into info from private.resource_info(''); end if;
  used := private.attempts_used(me, p_resource);
  top := least(private.attempt_limit(), coalesce(info.max_attempts, private.attempt_limit()));
  select (array_agg(a.id order by a.started_at desc) filter (where a.is_open))[1], coalesce(bool_or(a.submitted_at is not null), false) into resume, submitted
    from private.study_attempts a where a.user_id = me and a.resource_id = p_resource and not a.is_preview;
  if info.release_state is null then reason := 'not_found';
  elsif info.release_state = 'archived' then reason := 'archived';
  elsif info.release_state = 'draft' then reason := 'not_released';
  else
    if p_resource like 'reading:%' then
      allowed := private.thpt_has_grant(p_resource) or private.is_free(p_resource);
    elsif kind = 'exam' then
      select * into e from public.exams x where x.code = key or x.code is null and x.id::text = key;
      allowed := app.has_exam_access(e.id);
      paused := e.mode = 'fixed' and private.exam_paused(e.id);
    else
      allowed := exists (select 1 from public.topics t cross join lateral private.topic_courses(t.id) c where t.code = key and c.status = 'active' and app.has_rule(c.subject_id, c.id, t.id, null))
        or exists (select 1 from public.subjects s join public.courses c on c.subject_id = s.id where s.code || '-khac' = key and c.engine = 'standard' and private.has_course_access(c));
    end if;
    if allowed and kind = 'exam' and not private.is_free(p_resource) then missing := coalesce(private.missing_topics(me, info.subject_id), '[]'); end if;
    reason := case when not allowed then 'no_access' when paused then 'paused' when missing <> '[]' then 'locked' when used >= top then 'no_attempts_left' else 'ok' end;
  end if;
  if resume is not null then actions := actions || '["resume"]'; end if;
  if reason = 'ok' then actions := actions || '["start"]'; end if;
  if allowed and kind = 'topic' then actions := actions || '["study"]'; end if;
  if submitted then actions := actions || '["review"]'; end if;
  if app.is_admin() and info.release_state is not null then actions := actions || '["preview"]'; end if;
  return jsonb_build_object('resource_id', p_resource, 'title', info.title, 'release_state', info.release_state, 'access_reason', reason, 'allowed_actions', actions,
    'consumed', used, 'remaining', greatest(top - used, 0), 'limit', top, 'resume_attempt_id', resume, 'missing_topics', missing);
end $$;

create or replace function private.check_new_attempt(p_user uuid, p_resource text) returns void
language plpgsql set search_path = '' as $$
declare info record; missing jsonb; top integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select * into info from private.resource_info(p_resource);
  if split_part(p_resource, ':', 2) = 'exam' and not private.is_free(p_resource) then
    missing := coalesce(private.missing_topics(p_user, info.subject_id), '[]');
    if missing <> '[]' then
      perform app.fail(403, format('Bạn cần hoàn thành %s chuyên đề nữa trước khi luyện đề: %s', jsonb_array_length(missing), (select string_agg(m ->> 'title', ', ') from jsonb_array_elements(missing) m)));
    end if;
  end if;
  top := least(private.attempt_limit(), coalesce(info.max_attempts, private.attempt_limit()));
  if private.attempts_used(p_user, p_resource) >= top then
    perform app.fail(409, format('Bạn đã dùng hết %s lượt của %s. Bạn vẫn xem lại được các bài đã làm', top, coalesce(info.title, 'mục này')));
  end if;
  insert into private.learning_path_students (user_id, subject_id, path_id)
    select p_user, p.subject_id, p.id from private.learning_paths p where p.subject_id = info.subject_id and p.status = 'active' on conflict do nothing;
end $$;

create or replace function public.thpt_exam_list(p_subject text default NULL) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  perform private.thpt_close_expired(u);
  return coalesce((select jsonb_agg(jsonb_build_object('access', private.study_access(private.thpt_resource(e.id)), 'id', e.id, 'subject', e.subject, 'collection', e.collection, 'title', e.title,
      'school', e.school, 'province', e.province, 'round', e.round, 'school_year', e.school_year, 'credit', e.credit,
      'duration_minutes', e.duration_minutes, 'question_count', e.question_count, 'status', e.status,
      'is_free', private.is_free('reading:exam:' || e.id), 'has_full_key', not exists (select 1 from private.thpt_questions q join private.thpt_answers k on k.question_id = q.id
                                  where q.exam_id = e.id and (k.correct is null or (k.review_status <> 'ok' and e.subject <> 'anh'))),
      'open_attempt', (select id from private.thpt_attempts where user_id = u and exam_id = e.id and submitted_at is null),
      'attempts', (select count(*) from private.thpt_attempts where user_id = u and exam_id = e.id and submitted_at is not null),
      'pending', (select count(*) from private.thpt_attempts where user_id = u and exam_id = e.id and pending_count > 0),
      'best_score', (select max(score) from private.thpt_attempts where user_id = u and exam_id = e.id)) order by e.sort)
    from private.thpt_exams e where e.kind = 'exam' and (p_subject is null or e.subject = p_subject)
     and e.status <> 'archived' and private.thpt_can_open(u, e.id)), '[]');
end $$;

create or replace function public.thpt_start_exam(p_exam_id text, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); e private.thpt_exams; v uuid; ids text[];
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  perform private.thpt_close_expired(u);
  select * into e from private.thpt_exams where id = p_exam_id and kind = 'exam';
  if e.id is null or not private.thpt_can_open(u, p_exam_id) then raise exception 'KHONG_CO_QUYEN' using errcode = '42501'; end if;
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

create or replace function public.thpt_media_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.current_user_id() is not null and (
    private.thpt_can_open(auth.uid(), split_part(p_name, '/', 2))
    or exists (select 1 from private.thpt_attempts a
                where a.user_id = auth.uid() and split_part(split_part(p_name, '/', 3), '.', 1) = any(a.question_ids))
    -- Ảnh của câu trong bài đã nộp của học sinh mình dạy đúng môn.
    or app.is_teacher() and exists (select 1 from public.class_teachers t join public.class_students s on s.class_id = t.class_id and s.left_at is null
                join private.thpt_attempts a on a.user_id = s.student_id and a.submitted_at is not null and not a.is_preview
                where t.teacher_id = auth.uid() and split_part(split_part(p_name, '/', 3), '.', 1) = any (a.question_ids)
                  and t.subject_id = (select c.subject_id from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id where q.id = a.question_ids[1])))
$$;

-- Bài thử ---------------------------------------------------------------------

-- Vì sao một câu không dùng được cho bài thử; không có dòng nào là dùng được. Kiểm tra lại mỗi lần khách mở bài.
create function private.trial_problems(p_subject uuid, p_engine text, p_questions text[]) returns table (question text, problem text)
language sql stable set search_path = '' as $$
  select u.code, x.problem from unnest(p_questions) u(code)
  left join private.thpt_questions q on p_engine = 'reading' and q.id = u.code
  left join private.thpt_exams e on e.id = q.exam_id left join public.courses c on c.id = e.course_id
  left join private.thpt_sections s on s.id = q.section_id left join private.thpt_passages p on p.id = s.passage_id
  left join private.thpt_answers k on k.question_id = q.id
  cross join lateral (values
    (q.id is null or c.subject_id is distinct from p_subject, 'Không có câu này trong môn'),
    (q.id is not null and (e.status <> 'published' or c.status <> 'active'), 'Câu thuộc đề chưa mở'),
    (q.id is not null and (k.correct is null or k.review_status <> 'ok'), 'Đáp án chưa được duyệt'),
    (q.id is not null and coalesce(k.explanation, '[]') = '[]', 'Chưa có lời giải'),
    (q.id is not null and coalesce(k.review_note, '') <> '', 'Đáp án còn ghi chú cần xem'),
    (q.id is not null and q.content is not null and q.content ->> 'format' is distinct from 'text', 'Câu còn là ảnh chụp'),
    (q.id is not null and jsonb_path_exists(jsonb_build_array(private.thpt_shown(q), k.explanation, p.blocks), 'strict $.**.path'), 'Câu có hình, khách không xem được'),
    (q.id is not null and exists (select 1 from private.error_cases r where r.engine = 'reading' and r.blocking and r.question = private.thpt_root(q.id) and r.version = private.thpt_mark(q.id)), 'Có lỗi đã xác nhận')
  ) x(is_bad, problem) where p_engine = 'reading' and x.is_bad
  union all
  select u.code, x.problem from unnest(p_questions) u(code)
  left join private.questions q on p_engine = 'standard' and q.external_id = u.code
  left join private.question_versions v on v.id = q.current_version_id
  cross join lateral (values
    (q.id is null or q.subject_id is distinct from p_subject, 'Không có câu này trong môn'),
    (q.id is not null and not exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id join public.courses c on c.id = e.course_id
      where i.question_id = q.id and i.question_version_id = q.current_version_id and i.included and e.status = 'published' and c.status = 'active'), 'Câu không nằm trong đề đang mở'),
    (exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id and e.restricted_at is not null), 'Câu thuộc đề chỉ quản trị viên'),
    (q.id is not null and (q.review_status <> 'approved' or v.sealed_at is null), 'Nội dung chưa duyệt'),
    (q.id is not null and q.type not in ('single_choice', 'true_false_group', 'short_answer'), 'Dạng câu chưa làm được trên website'),
    (q.id is not null and not exists (select 1 from private.answer_keys k where k.question_version_id = v.id and k.status <> 'missing'), 'Đáp án chưa được duyệt'),
    (q.id is not null and not exists (select 1 from private.solutions s where s.question_version_id = v.id), 'Chưa có lời giải'),
    (exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null), 'Còn cờ kiểm duyệt'),
    (q.id is not null and private.rights_pending(q.id), 'Chưa xác nhận quyền dùng tài liệu'),
    (exists (select 1 from private.exam_items i join private.exam_notes n on n.exam_id = i.exam_id where i.question_id = q.id and n.confirmed_at is null), 'Chưa xác nhận hằng số đầu đề'),
    (exists (select 1 from private.question_media m where m.question_version_id = v.id) or exists (select 1 from private.question_group_media m where m.group_version_id = v.group_version_id)
      or exists (select 1 from private.solutions s cross join lateral private.media_ids(s.content) where s.question_version_id = v.id), 'Câu có hình, khách không xem được'),
    (exists (select 1 from private.error_cases r where r.engine = 'standard' and r.blocking and r.question = q.id::text and r.version = private.bank_mark(v.id)), 'Có lỗi đã xác nhận')
  ) x(is_bad, problem) where p_engine = 'standard' and x.is_bad
$$;

-- Khóa theo mạng đặt cao để cả lớp dùng chung một đường truyền vẫn làm được. Mức chung toàn website chặn việc gọi từ nhiều mạng cùng lúc.
create function private.trial_guard() returns void
language plpgsql set search_path = '' as $$
declare headers jsonb; address text; key text; slot_now timestamptz := date_bin('10 minutes', now(), 'epoch'); used integer; per_network constant integer := 400; per_slot constant integer := 20000;
begin
  headers := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  address := coalesce(headers ->> 'cf-connecting-ip', headers ->> 'x-real-ip', nullif(btrim(split_part(headers ->> 'x-forwarded-for', ',', 1)), ''));
  if address is not null then
    insert into private.trial_salts (day) values (current_date) on conflict do nothing;
    select encode(sha256(convert_to(salt || address, 'UTF8')), 'hex') into key from private.trial_salts where day = current_date;
  end if;
  insert into private.trial_hits as h (slot, network) values (slot_now, coalesce(key, 'khong-ro')) on conflict (slot, network) do update set hits = h.hits + 1 returning hits into used;
  if used = 1 then
    delete from private.trial_hits where slot < now() - interval '1 hour';
    delete from private.trial_salts where day < current_date;
  end if;
  -- Không biết địa chỉ mạng thì không gộp mọi khách vào một mức; chỉ còn mức chung.
  if key is not null and used > per_network or (select sum(hits) from private.trial_hits where slot = slot_now) > per_slot then
    perform app.fail(429, 'Đang có quá nhiều lượt gọi. Bạn chờ vài phút rồi thử lại, bài đang làm vẫn còn trên máy này');
  end if;
end $$;

-- Đọc bộ câu. Chưa nộp thì không kèm đáp án, lời giải. p_answers đã được làm sạch.
create function private.trial_payload(t private.trial_sets, p_answers jsonb default null) returns jsonb
language sql stable set search_path = '' as $$
  select case t.engine when 'reading' then jsonb_build_object('sections', (
    select jsonb_agg(jsonb_build_object('id', g.section_id, 'type', g.type, 'passage', g.passage, 'questions', g.items) order by g.ord) from (
      select s.id as section_id, s.type, min(u.ord) as ord,
        (select jsonb_build_object('id', p.id, 'genre', p.genre, 'title', p.title, 'blocks', p.blocks) || case when p_answers is null then '{}' else jsonb_build_object('translation', coalesce((select x.paragraphs from private.thpt_passage_translations x where x.passage_id = p.id), '[]')) end
          from private.thpt_passages p where p.id = s.passage_id) as passage,
        jsonb_agg(jsonb_build_object('id', q.id, 'number', q.number, 'position', u.ord, 'stem_html', q.stem_html, 'arrange', q.arrange,
            'content', q.content - 'img', 'options', q.options, 'topic', (select k.name_vi from private.thpt_skills k where k.id = q.skill), 'choice', p_answers ->> q.id)
          || case when p_answers is null then '{}' else (select jsonb_build_object('correct', a.correct, 'is_correct', coalesce(a.correct = p_answers ->> q.id, false), 'stem_vi', a.stem_vi, 'explanation', a.explanation) from private.thpt_answers a where a.question_id = q.id) end
          order by u.ord) as items
      from unnest(t.questions) with ordinality u(code, ord) join private.thpt_questions q on q.id = u.code join private.thpt_sections s on s.id = q.section_id
      group by s.id, s.type, s.passage_id) g))
  else jsonb_build_object('items', (
    select jsonb_agg(private.question_payload(v.id) || jsonb_build_object('id', q.external_id, 'position', u.ord, 'note', private.question_note(v.id, null, false),
        'topic', (select r.title from private.question_topics qt join public.topics r on r.code = private.topic_root(qt.topic_id) and r.subject_id = q.subject_id where qt.question_id = q.id and qt.is_primary limit 1),
        'response', coalesce(p_answers -> q.external_id, '{}'))
      || case when p_answers is null then '{}' else (select jsonb_build_object('answer', k.answer, 'is_correct', g.is_correct, 'points', g.points, 'detail', g.detail,
          'solution', (select s.content from private.solutions s where s.question_version_id = v.id order by s.origin = 'teacher' desc limit 1))
        from private.answer_keys k cross join lateral private.grade_answer(q.type, k.answer, coalesce(p_answers -> q.external_id, '{}'), '{"points_per_question": 1, "true_false_scale": [0.1, 0.25, 0.5, 1]}') g
        where k.question_version_id = v.id and k.status <> 'missing' limit 1) end order by u.ord)
    from unnest(t.questions) with ordinality u(code, ord) join private.questions q on q.external_id = u.code join private.question_versions v on v.id = q.current_version_id)) end
$$;

create function private.open_trial(p_subject text) returns private.trial_sets
language plpgsql stable set search_path = '' as $$
declare t private.trial_sets;
begin
  select x.* into t from private.trial_sets x join public.subjects s on s.id = x.subject_id where s.code = p_subject and s.status <> 'hidden';
  if not found then perform app.fail(404, 'Môn này chưa có bài thử'); end if;
  if exists (select 1 from private.trial_problems(t.subject_id, t.engine, t.questions)) then perform app.fail(409, 'Bài thử của môn này đang được cập nhật, bạn quay lại sau nhé'); end if;
  return t;
end $$;

-- Mỗi môn: có bài thử không, đề miễn phí là đề nào. Người đã đăng nhập nhận thêm trạng thái lượt của đề miễn phí.
create function public.trial_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('subject', s.code,
      'trial', case when t.subject_id is not null and not exists (select 1 from private.trial_problems(t.subject_id, t.engine, t.questions)) then jsonb_build_object('questions', cardinality(t.questions), 'minutes', t.minutes) end,
      'free', free.value) order by s.position), '[]')
  from public.subjects s left join private.trial_sets t on t.subject_id = s.id
  left join lateral (
    select jsonb_build_object('engine', 'reading', 'code', e.id, 'title', e.title, 'questions', e.question_count, 'minutes', e.duration_minutes) || case when app.current_user_id() is null then '{}' else jsonb_build_object('access', private.study_access(f.resource_id)) end as value
      from private.free_exams f join private.thpt_exams e on 'reading:exam:' || e.id = f.resource_id join public.courses c on c.id = e.course_id
      where f.subject_id = s.id and c.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and c.status = 'active'
    union all
    select jsonb_build_object('engine', 'standard', 'code', e.code, 'title', e.title, 'questions', (select coalesce(sum(private.section_size(x.id)), 0) from public.exam_sections x where x.exam_id = e.id), 'minutes', e.duration_seconds / 60)
        || case when app.current_user_id() is null then '{}' else jsonb_build_object('access', private.study_access(f.resource_id)) end
      from private.free_exams f join public.exams e on 'standard:exam:' || e.code = f.resource_id left join public.courses c on c.id = e.course_id
      where f.subject_id = s.id and e.subject_id = s.id and e.status = 'published' and e.restricted_at is null and coalesce(c.status, 'active') = 'active') free on true
  where s.status <> 'hidden' and (t.subject_id is not null or free.value is not null)
$$;

create function public.trial_content(p_subject text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t private.trial_sets;
begin
  perform private.trial_guard();
  t := private.open_trial(p_subject);
  return jsonb_build_object('subject', p_subject, 'engine', t.engine, 'minutes', t.minutes, 'count', cardinality(t.questions), 'version', md5(array_to_string(t.questions, '|'))) || private.trial_payload(t);
end $$;

-- Chấm rồi trả kết quả, không ghi lại bài làm. p_answers: { mã câu: câu trả lời }, bộ Toán và Tiếng Anh là chữ, ngân hàng chung là object như khi làm đề.
create function public.trial_submit(p_subject text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t private.trial_sets; cleaned jsonb := '{}'; item record; value jsonb; result jsonb; correct integer;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 4000 then perform app.fail(400, 'Bài gửi lên không hợp lệ hoặc quá dài'); end if;
  perform private.trial_guard();
  t := private.open_trial(p_subject);
  if exists (select 1 from jsonb_object_keys(p_answers) k where k <> all (t.questions)) then perform app.fail(409, 'Bài thử vừa được đổi, bạn tải lại trang nhé'); end if;
  for item in select a.key, a.value from jsonb_each(p_answers) a loop
    value := null;
    if t.engine = 'reading' then
      if jsonb_typeof(item.value) not in ('string', 'null') then perform app.fail(400, 'Câu trả lời không hợp lệ'); end if;
      select to_jsonb(private.thpt_norm(case when s.type in ('true_false', 'short_answer') then s.type else 'single_choice' end, item.value #>> '{}')) into value
        from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = item.key;
    else
      select nullif(private.clean_response(q.type, q.current_version_id, item.value), '{}') into value from private.questions q where q.external_id = item.key;
    end if;
    if value is not null and value <> 'null' then cleaned := cleaned || jsonb_build_object(item.key, value); end if;
  end loop;
  if cleaned = '{}' then perform app.fail(400, 'Bạn trả lời ít nhất một câu rồi hãy nộp'); end if;
  result := private.trial_payload(t, cleaned);
  with answered as (
    select q -> 'topic' as topic, (q ->> 'is_correct')::boolean as ok, (q ->> 'position')::integer as position from jsonb_path_query(result, 'strict $.sections[*].questions[*]') q where t.engine = 'reading'
    union all select q -> 'topic', (q ->> 'is_correct')::boolean, (q ->> 'position')::integer from jsonb_path_query(result, 'strict $.items[*]') q where t.engine = 'standard'),
  topics as (select topic, count(*) as total, count(*) filter (where ok) as right_count, min(position) as first from answered where topic <> 'null' group by topic)
  select result || jsonb_build_object('correct', (select count(*) from answered where ok),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('title', topic, 'correct', right_count, 'total', total) order by right_count::numeric / total, first), '[]') from topics)) into result;
  return jsonb_build_object('subject', p_subject, 'engine', t.engine, 'count', cardinality(t.questions), 'answered', (select count(*) from jsonb_object_keys(cleaned))) || result;
end $$;

-- Quản trị --------------------------------------------------------------------

-- Đề được đặt miễn phí: đang mở, không còn cờ chặn, câu nào cũng có lời giải.
create function private.free_problem(p_subject uuid, p_resource text) returns text
language plpgsql stable set search_path = '' as $$
declare info record; ready jsonb; key text := split_part(p_resource, ':', 3);
begin
  select * into info from private.resource_info(p_resource);
  if info.title is null or info.subject_id is distinct from p_subject or split_part(p_resource, ':', 2) <> 'exam' or key like '%-AN' then return 'Không tìm thấy đề này trong môn'; end if;
  if info.release_state <> 'released' then return 'Đề chưa mở cho học sinh'; end if;
  if p_resource like 'standard:%' and exists (select 1 from public.exams e where e.code = key and (e.mode <> 'fixed' or e.parent_exam_id is not null)) then return 'Đề tự tạo câu không đặt miễn phí được'; end if;
  ready := private.resource_readiness(p_resource);
  return (select f ->> 'message' || coalesce(' (' || (f ->> 'question_id') || ')', '') from jsonb_array_elements(ready -> 'problems') f where (f ->> 'blocking')::boolean limit 1);
end $$;

create function public.admin_free_exams() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('subject', s.code, 'current', f.resource_id, 'updated_at', f.updated_at,
      'problem', case when f.resource_id is not null then private.free_problem(s.id, f.resource_id) end, 'options', o.list,
      'trial', case when t.subject_id is not null then jsonb_build_object('questions', to_jsonb(t.questions), 'minutes', t.minutes,
        'problems', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question, 'problem', p.problem)), '[]') from private.trial_problems(t.subject_id, t.engine, t.questions) p)) end) order by s.position), '[]')
    from public.subjects s left join private.free_exams f on f.subject_id = s.id left join private.trial_sets t on t.subject_id = s.id
    cross join lateral (select jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'title', x.title) order by x.sort, x.code) as list from (
      select 'reading:exam:' || e.id as id, e.id as code, e.title, e.sort::integer as sort from private.thpt_exams e join public.courses c on c.id = e.course_id
        where c.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and c.status = 'active' and e.id not like '%-AN'
      union all select 'standard:exam:' || e.code, e.code, e.title, e.position from public.exams e left join public.courses c on c.id = e.course_id
        where e.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and e.mode = 'fixed' and e.parent_exam_id is null and coalesce(c.status, 'active') = 'active') x) o
    where s.status <> 'hidden' and (o.list is not null or f.resource_id is not null or t.subject_id is not null));
end $$;

-- p_resource null: tắt đề miễn phí của môn. Bài đang làm dở vẫn làm và nộp được.
create function public.admin_set_free_exam(p_subject text, p_resource text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); subject uuid; problem text; old text;
begin
  select id into subject from public.subjects where code = p_subject and status <> 'hidden';
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  select resource_id into old from private.free_exams where subject_id = subject for update;
  if p_resource is null then delete from private.free_exams where subject_id = subject;
  else
    problem := private.free_problem(subject, p_resource);
    if problem is not null then perform app.fail(409, 'Chưa đặt miễn phí được: ' || problem); end if;
    insert into private.free_exams (subject_id, resource_id, updated_by) values (subject, p_resource, me)
      on conflict (subject_id) do update set resource_id = excluded.resource_id, updated_by = excluded.updated_by, updated_at = now();
  end if;
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'free_exam', 'subjects', subject::text, jsonb_build_object('old', old, 'new', p_resource));
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'private'::regnamespace
      and p.proname in ('is_free', 'thpt_can_open', 'has_exam_rule', 'trial_problems', 'trial_guard', 'trial_payload', 'open_trial', 'free_problem') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
revoke all on function public.trial_home(), public.trial_content(text), public.trial_submit(text, jsonb), public.admin_free_exams(), public.admin_set_free_exam(text, text) from public, anon, authenticated;
grant execute on function public.trial_home(), public.trial_content(text), public.trial_submit(text, jsonb) to anon, authenticated;
grant execute on function public.admin_free_exams(), public.admin_set_free_exam(text, text) to authenticated;
