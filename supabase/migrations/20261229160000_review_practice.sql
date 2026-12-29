-- Luyện câu sai không trừ lượt, và phần "Cần xem lại" cùng nút học tiếp ở trang kết quả.
-- origin ghi ngay trên lượt làm nên trigger đếm lượt nhận ra trước khi lượt được tạo. Chỉ hàm máy chủ đặt được, trình duyệt không ghi thẳng vào hai bảng lượt làm.
-- Mã tài nguyên của bộ sửa câu sai trong một bài: <kho>:review:<exam|topic>:<mã>. Không phải đề, không phải chuyên đề nên không vào điểm trung bình và bảng điểm lớp; từng câu vẫn vào thống kê và sổ câu sai.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261229160000_review_practice.sql.

alter table public.attempts add column origin text not null default 'normal' check (origin in ('normal', 'notebook')), add column origin_attempt uuid;
alter table private.thpt_attempts add column origin text not null default 'normal' check (origin in ('normal', 'notebook')), add column origin_attempt uuid;
comment on column public.attempts.origin is 'notebook: bộ luyện câu sai, không trừ lượt';
comment on column public.attempts.origin_attempt is 'Bài đã nộp mà bộ này sửa câu sai; trống nếu tạo từ sổ câu sai';
comment on column private.thpt_attempts.origin is 'notebook: bộ luyện câu sai, không trừ lượt';
comment on column private.thpt_attempts.origin_attempt is 'Bài đã nộp mà bộ này sửa câu sai; trống nếu tạo từ sổ câu sai';

-- Bộ luyện từ sổ đã làm trước đây cũng thôi tính lượt.
alter table public.attempts disable trigger user;
update public.attempts a set origin = 'notebook' where exists (select 1 from private.practice_picks p where p.attempt_id = a.id);
alter table public.attempts enable trigger user;
alter table private.thpt_attempts disable trigger user;
update private.thpt_attempts a set origin = 'notebook' where exists (select 1 from private.practice_picks p where p.attempt_id = a.id);
alter table private.thpt_attempts enable trigger user;

create or replace view private.study_attempts with (security_invoker = true) as
  select a.id, a.student_id as user_id, a.resource_id, a.started_at, a.submitted_at, a.is_preview,
    a.status = 'in_progress' and (a.expires_at is null or a.expires_at > now()) as is_open,
    a.status <> 'in_progress' and a.score is not null as is_graded,
    exists (select 1 from public.responses r where r.attempt_id = a.id and coalesce(r.answer, 'null') <> 'null') as has_answer, a.origin, a.origin_attempt
  from public.attempts a
  union all
  select a.id, a.user_id, a.resource_id, a.started_at, a.submitted_at, a.is_preview,
    a.submitted_at is null and (a.deadline_at is null or a.deadline_at > now()),
    a.submitted_at is not null and coalesce(a.pending_count, 0) = 0,
    exists (select 1 from private.thpt_attempt_answers r where r.attempt_id = a.id and coalesce(r.choice, '') <> ''), a.origin, a.origin_attempt
  from private.thpt_attempts a;

create or replace function private.attempts_used(p_user uuid, p_resource text) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from private.study_attempts a where a.user_id = p_user and a.resource_id = p_resource and not a.is_preview and a.origin = 'normal'
    and not exists (select 1 from private.attempt_corrections c where c.attempt_id = a.id and c.reverted_at is null)
$$;

create function private.review_limit() returns integer language sql immutable set search_path = '' as $$ select 20 $$;

-- Cửa của bộ luyện câu sai: không xét 15 lượt, chỉ giới hạn số bộ mỗi ngày. Khóa theo học sinh như check_new_attempt.
create function private.check_new_review(p_user uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if (select count(*) from private.study_attempts a where a.user_id = p_user and a.origin = 'notebook' and not a.is_preview and private.local_day(a.started_at) = private.local_day(now())) >= private.review_limit() then
    perform app.fail(409, format('Bạn đã luyện đủ %s bộ câu sai hôm nay. Ngày mai bạn luyện tiếp nhé', private.review_limit()));
  end if;
end $$;

create or replace function private.count_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.origin = 'normal' or new.resource_id is null then new.resource_id := private.attempt_resource(new); end if;
  if new.is_preview then return new; end if;
  if new.resource_id is null then perform app.fail(400, 'Chọn một chuyên đề trước khi luyện'); end if;
  if new.origin = 'notebook' then perform private.check_new_review(new.student_id);
  else perform private.check_new_attempt(new.student_id, new.resource_id); end if;
  return new;
end $$;

create or replace function private.count_thpt_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.resource_id := coalesce(new.resource_id, private.thpt_attempt_resource(new));
  new.is_preview := private.thpt_is_staff(new.user_id);
  if new.is_preview then return new; end if;
  if new.resource_id is null then perform app.fail(400, 'Chọn một chuyên đề trước khi luyện'); end if;
  if new.origin = 'notebook' then perform private.check_new_review(new.user_id);
  else perform private.check_new_attempt(new.user_id, new.resource_id); end if;
  return new;
end $$;

-- Tạo một bộ luyện câu sai ở kho tương ứng. p_picked: [{question, pick, reason, n}] theo thứ tự.
create function private.new_review_set(p_user uuid, p_subject uuid, p_engine text, p_picked jsonb, p_resource text, p_client_id uuid, p_title text, p_topic uuid, p_source uuid) returns uuid
language plpgsql set search_path = '' as $$
declare created uuid; ids text[]; w numeric;
begin
  if p_engine = 'reading' then
    -- Bài điền ô trống phải làm trọn cả đoạn, nên một câu kéo theo các ô còn lại của đoạn.
    select array_agg(z.id order by z.n, z.number) into ids from (select distinct on (m.id) m.id, m.number, (p ->> 'n')::integer as n
      from jsonb_array_elements(p_picked) p join private.thpt_questions q on q.id = p ->> 'pick' join private.thpt_sections s on s.id = q.section_id
      join private.thpt_questions m on m.id = q.id or (s.type like 'cloze\_%' and m.section_id = s.id) order by m.id, (p ->> 'n')::integer) z;
    w := round(10.0 / cardinality(ids), 4);
    insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question, scoring, resource_id, origin, origin_attempt)
      values (p_user, p_client_id, 'practice', ids, private.thpt_keys(ids), w,
        jsonb_build_object('single_choice', w, 'short_answer', w, 'true_false', jsonb_build_array(0, w / 4, w / 2, w * 3 / 4, w)), p_resource, 'notebook', p_source) returning id into created;
  else
    insert into public.attempts (student_id, subject_id, kind, client_id, topic_id, title, resource_id, origin, origin_attempt)
      values (p_user, p_subject, 'practice', p_client_id, p_topic, p_title, p_resource, 'notebook', p_source) returning id into created;
    insert into private.attempt_items (attempt_id, question_version_id, position, section_title, scoring, answer_key, answer_revision, note)
      select created, v.id, (p ->> 'n')::integer, 'Câu trong sổ', '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}', k.answer, k.revision, private.question_note(v.id, null, false)
      from jsonb_array_elements(p_picked) p join private.question_versions v on v.id::text = p ->> 'pick' join private.answer_keys k on k.question_version_id = v.id;
  end if;
  insert into private.practice_picks (attempt_id, question, position, reason) select created, p ->> 'question', (p ->> 'n')::integer, p ->> 'reason' from jsonb_array_elements(p_picked) p;
  return created;
end $$;

create or replace function public.start_notebook_practice(p_subject text, p_topic text, p_count integer, p_client_id uuid, p_fixed boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); created uuid; kind text := split_part(p_topic, ':', 1); topic_id uuid; topic_title text; picked jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select a.id into created from public.attempts a where a.student_id = me and a.client_id = p_client_id;
  if not found then select a.id into created from private.thpt_attempts a where a.user_id = me and a.client_id = p_client_id; end if;
  -- Bộ luyện từ sổ đang làm dở của chuyên đề này: mở lại, không tạo thêm lượt.
  if created is null then
    select a.id into created from private.study_attempts a where a.user_id = me and a.resource_id = p_topic and a.is_open and a.origin = 'notebook' limit 1;
  end if;
  if created is not null then return jsonb_build_object('engine', kind, 'id', created); end if;
  if p_count is null or p_count not between 1 and 40 then perform app.fail(400, 'Mỗi bộ luyện từ 1 đến 40 câu'); end if;
  if not (private.study_access(p_topic) ->> 'access_reason' in ('ok', 'no_attempts_left')) then perform app.fail(403, 'Bạn chưa được cấp quyền học chuyên đề này'); end if;

  select jsonb_agg(jsonb_build_object('question', x.question, 'pick', x.pick, 'reason', x.reason, 'n', x.n) order by x.n) into picked from private.notebook_picks(me, subject, p_topic, coalesce(p_fixed, false)) x where x.n <= p_count;
  if picked is null then perform app.fail(409, 'Chuyên đề này không còn câu nào trong sổ để luyện'); end if;

  select t.id, t.title into topic_id, topic_title from public.topics t where kind = 'standard' and t.subject_id = subject and t.code = split_part(p_topic, ':', 3);
  created := private.new_review_set(me, subject, kind, picked, p_topic, p_client_id, 'Luyện từ sổ câu sai' || coalesce(': ' || topic_title, ''), topic_id, null);
  return jsonb_build_object('engine', kind, 'id', created);
end $$;

-- Trang kết quả ---------------------------------------------------------------------------------

-- Từng câu của một bài đã nộp. part: tên phần của đề. pick: câu lấy để luyện lại, trống nếu câu đang thu hồi. Hàm gọi phải tự kiểm tra đáp án đã được mở.
create function private.attempt_answers(p_attempt uuid) returns table ("position" integer, part text, format text, topic text, skill text, difficulty integer, points numeric, max_points numeric, correct boolean, blank boolean, question text, pick text)
language sql stable set search_path = '' as $$
  select i.position, i.section_title, q.type, r.title, t.title, q.difficulty::integer, coalesce(g.points, 0), private.max_points(q.type, i.scoring), coalesce(g.is_correct, false), private.is_blank(a.answer), q.id::text,
      case when q.review_status = 'approved' and exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing') then q.current_version_id::text end
    from private.attempt_items i join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id
    left join public.response_grades g on g.attempt_item_id = i.id left join public.responses a on a.attempt_item_id = i.id
    left join private.question_topics qt on qt.question_id = q.id and qt.is_primary left join public.topics t on t.id = qt.topic_id and t.code <> 'chua-phan-loai'
    left join public.topics r on r.subject_id = t.subject_id and r.code = private.topic_root(t.id)
    where i.attempt_id = p_attempt and i.answer_key is not null
  union all
  select u.n::integer, s.type, case s.type when 'true_false' then 'true_false_group' when 'short_answer' then 'short_answer' else 'single_choice' end, k.name_vi, k.name_vi, null, coalesce(x.points, 0),
      private.thpt_max_points(s.type, a.scoring, a.points_per_question), coalesce(x.is_correct, false), coalesce(x.choice, '') in ('', '----'), coalesce(q.copied_from, q.id),
      case when e.status = 'published' and z.correct is not null and (z.review_status = 'ok' or e.subject = 'anh') then q.id end
    from private.thpt_attempts a cross join lateral unnest(a.question_ids) with ordinality u(id, n) join private.thpt_questions q on q.id = u.id join private.thpt_sections s on s.id = q.section_id
    join private.thpt_exams e on e.id = q.exam_id left join private.thpt_skills k on k.id = q.skill left join private.thpt_answers z on z.question_id = q.id
    left join private.thpt_attempt_answers x on x.attempt_id = a.id and x.question_id = q.id
    where a.id = p_attempt and a.submitted_at is not null and a.answer_key ? q.id
$$;

-- Câu trong bài chưa làm đúng lại ở bài nào nộp sau đó, và còn luyện được.
create function private.unfixed_answers(p_user uuid, p_attempt uuid, p_subject uuid) returns table (question text, pick text, n bigint)
language sql stable set search_path = '' as $$
  with own as (select distinct on (w.question) w.* from private.attempt_answers(p_attempt) w where not w.correct and w.pick is not null order by w.question, w.position),
  done as (select s.question from private.stat_answers(p_user, p_subject) s where s.correct and not s.blank and s.attempt_id <> p_attempt
    and s.answered_at > (select a.submitted_at from private.study_attempts a where a.id = p_attempt))
  select o.question, o.pick, row_number() over (order by o.position) from own o where o.question not in (select d.question from done d)
$$;

-- Mã đề hoặc chuyên đề gốc của một bài, kể cả bộ sửa câu sai.
create function private.review_base(p_resource text) returns text
language sql immutable set search_path = '' as $$ select replace(p_resource, ':review:', ':') $$;

-- Đề hoặc chuyên đề kế tiếp trong cùng môn mà học sinh chưa làm và đang mở. Không có quyền ở môn này thì trả {"locked": true}.
create function private.next_study(p_user uuid, p_subject uuid, p_resource text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare item record; access jsonb; bank text := split_part(p_resource, ':', 1); what text := split_part(p_resource, ':', 2);
begin
  if not exists (select 1 from public.courses c cross join lateral private.course_units(c) u where c.subject_id = p_subject and c.status = 'active' and u.granted > 0) then return '{"locked": true}'; end if;
  for item in
    with listed as (
      select c.resource_id, c.title, c.position as pos, null::uuid as course from private.topic_catalog(p_subject) c where what = 'topic' and c.release_state = 'released'
      union all select 'reading:exam:' || e.id, e.title, e.sort, e.course_id from private.thpt_exams e join public.courses c on c.id = e.course_id where what = 'exam' and bank = 'reading' and c.subject_id = p_subject and e.kind = 'exam' and e.status = 'published'
      union all select 'standard:exam:' || e.code, e.title, e.position, e.course_id from public.exams e where what = 'exam' and bank = 'standard' and e.subject_id = p_subject and e.course_id is not null and e.parent_exam_id is null and e.module_id is null and e.status = 'published' and e.restricted_at is null),
    here as (select l.pos from listed l where l.resource_id = p_resource)
    select l.* from listed l where l.resource_id <> p_resource and not exists (select 1 from private.study_attempts a where a.user_id = p_user and a.resource_id = l.resource_id and a.submitted_at is not null)
      order by l.pos <= coalesce((select h.pos from here h), -1), l.pos, l.resource_id limit 20
  loop
    access := private.study_access(item.resource_id);
    if access ->> 'access_reason' = 'ok' then
      return jsonb_build_object('resource_id', item.resource_id, 'title', item.title, 'kind', what, 'module',
        (select m.code from public.course_modules m join public.courses c on c.id = m.course_id join public.topics t on t.id = m.topic_id where item.resource_id = 'standard:topic:' || t.code and c.status = 'active' order by c.position, m.position limit 1),
        'is_skill', item.resource_id like 'reading:topic:%' and not exists (select 1 from private.thpt_exams e where e.kind = 'topic' and e.id = split_part(item.resource_id, ':', 3)));
    end if;
  end loop;
  return null;
end $$;

create function private.review_source(p_attempt uuid, out owner uuid, out subject_id uuid, out engine text, out resource_id text, out is_preview boolean, out reveal boolean, out done boolean)
language sql stable set search_path = '' as $$
  select a.student_id, a.subject_id, 'standard', a.resource_id, a.is_preview, app.answers_open(a.id) or a.student_id is distinct from auth.uid(), a.status <> 'in_progress' from public.attempts a where a.id = p_attempt
  union all
  select a.user_id, (select c.subject_id from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id where q.id = a.question_ids[1]),
    'reading', a.resource_id, a.is_preview, coalesce(a.pending_count, 0) = 0, a.submitted_at is not null from private.thpt_attempts a where a.id = p_attempt
$$;

-- Phần "Cần xem lại" của một bài đã nộp. Đáp án chưa mở hoặc bài còn chờ điểm thì chỉ báo là chưa mở, không kèm câu nào.
create function public.result_review(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); s record; mine boolean; fix integer := 0; base text; next jsonb;
begin
  select * into s from private.review_source(p_attempt);
  mine := s.owner = me;
  if s.owner is null or not s.done or not mine and (s.is_preview or not (app.is_admin() or app.teaches_student(s.owner, s.subject_id))) then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  if not s.reveal then return jsonb_build_object('open', false, 'items', '[]'::jsonb); end if;
  if mine and not s.is_preview then
    base := private.review_base(s.resource_id);
    if private.study_access(base) ->> 'access_reason' in ('ok', 'no_attempts_left') then select count(*) into fix from private.unfixed_answers(me, p_attempt, s.subject_id); end if;
    if fix = 0 then next := private.next_study(me, s.subject_id, base); end if;
  end if;
  return jsonb_build_object('open', true, 'fix', fix, 'next', next, 'items', (select coalesce(jsonb_agg(jsonb_build_object('position', a.position, 'part', a.part, 'format', a.format, 'topic', a.topic, 'skill', a.skill,
    'difficulty', a.difficulty, 'points', a.points, 'max_points', a.max_points, 'correct', a.correct, 'blank', a.blank) order by a.position), '[]') from private.attempt_answers(p_attempt) a));
end $$;

-- Tạo bộ sửa đúng các câu chưa làm được của một bài. Bộ của bài này đang làm dở thì mở lại.
create function public.start_result_practice(p_attempt uuid, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); s record; created uuid; base text; picked jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into s from private.review_source(p_attempt);
  if s.owner is distinct from me or s.is_preview or not s.done then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  if not s.reveal then perform app.fail(403, 'Đáp án của bài này chưa mở'); end if;
  select a.id into created from public.attempts a where a.student_id = me and a.client_id = p_client_id;
  if not found then select a.id into created from private.thpt_attempts a where a.user_id = me and a.client_id = p_client_id; end if;
  if created is null then select a.id into created from private.study_attempts a where a.user_id = me and a.origin_attempt = p_attempt and a.is_open limit 1; end if;
  if created is not null then return jsonb_build_object('engine', s.engine, 'id', created); end if;
  base := private.review_base(s.resource_id);
  if not (private.study_access(base) ->> 'access_reason' in ('ok', 'no_attempts_left')) then perform app.fail(403, 'Bạn chưa được mở phần này để luyện lại'); end if;
  select jsonb_agg(jsonb_build_object('question', x.question, 'pick', x.pick, 'reason', 'open', 'n', x.n) order by x.n) into picked from private.unfixed_answers(me, p_attempt, s.subject_id) x where x.n <= 40;
  if picked is null then perform app.fail(409, 'Bài này không còn câu nào cần sửa'); end if;
  created := private.new_review_set(me, s.subject_id, s.engine, picked, regexp_replace(base, '^([a-z]+):', '\1:review:'), p_client_id, 'Sửa câu sai' || coalesce(': ' || (private.resource_info(base)).title, ''), null, p_attempt);
  return jsonb_build_object('engine', s.engine, 'id', created);
end $$;

-- Các hàm có sẵn: thêm nguồn của lượt, không đếm bộ luyện câu sai vào lượt, không đưa bộ sửa bài vào bảng điểm lớp --------

create or replace function private.attempt_header(t public.attempts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'status', t.status, 'is_preview', t.is_preview, 'started_at', t.started_at,
    'expires_at', t.expires_at, 'submitted_at', t.submitted_at, 'server_now', clock_timestamp(), 'exam_version', t.exam_version,
    'title', coalesce(e.title, t.title, 'Luyện lại câu sai'), 'origin', t.origin, 'kind', coalesce(e.kind, 'practice'), 'exam_code', e.code,
    'practice_course', t.settings ->> 'course', 'seed', t.settings ->> 'seed',
    'filter', case when t.settings ->> 'course' is not null then t.settings -> 'rules' -> 0 end,
    'module', case when m.id is not null then jsonb_build_object('code', m.code, 'title', m.title) end,
    'course', case when c.id is not null then jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind) end,
    'subject', (select code from public.subjects where id = t.subject_id))
  from (select 1) one left join public.exams e on e.id = t.exam_id
  left join public.course_modules m on m.id = e.module_id left join public.courses c on c.id = e.course_id
$$;

create or replace function private.thpt_render(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a private.thpt_attempts; done boolean; v jsonb;
begin
  select * into a from private.thpt_attempts where id = p_attempt;
  done := a.submitted_at is not null;
  select jsonb_build_object(
    'id', a.id, 'mode', a.mode, 'exam_id', a.exam_id, 'set_key', a.set_key,
    'title', coalesce((select title from private.thpt_exams where id = coalesce(a.exam_id, split_part(a.set_key, '-S', 1))), case when a.origin_attempt is not null then 'Sửa câu sai' end), 'origin', a.origin,
    'credit', (select max(e.credit) from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id where q.id = any(a.question_ids)),
    'started_at', a.started_at, 'deadline_at', a.deadline_at, 'submitted_at', a.submitted_at,
    'seconds_left', case when a.deadline_at is null or done then null
                         else greatest(0, floor(extract(epoch from a.deadline_at - now())))::int end,
    'question_count', cardinality(a.question_ids),
    'correct_count', a.correct_count, 'score', a.score, 'pending_count', a.pending_count,
    'sections', (select jsonb_agg(jsonb_build_object(
        'id', s.id, 'type', s.type, 'instruction', s.instruction,
        'passage', (select jsonb_build_object('id', p.id, 'genre', p.genre, 'title', coalesce(h.data ->> 'title', p.title), 'blocks', coalesce(h.data -> 'blocks', p.blocks))
             || case when done then jsonb_build_object('translation',
                  coalesce(h.data -> 'translation', (select t.paragraphs from private.thpt_passage_translations t where t.passage_id = p.id), '[]')) else '{}' end
             from private.thpt_passages p left join lateral (select private.thpt_old('passage', p.id, a.started_at) as data) h on true where p.id = s.passage_id),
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
        left join lateral (select private.thpt_old('question', u.qid, a.started_at) as data) h on true
        join lateral (select (jsonb_populate_record(q, h.data - 'answer')).* from private.thpt_questions q where q.id = u.qid) qq on true
        join private.thpt_sections ss on ss.id = qq.section_id
        join lateral (select (jsonb_populate_record(z, coalesce(nullif(h.data -> 'answer', 'null'), '{}'))).* from private.thpt_answers z where z.question_id = u.qid) k on true
        left join private.thpt_attempt_answers x on x.attempt_id = a.id and x.question_id = qq.id
        group by qq.section_id) q
      join private.thpt_sections s on s.id = q.section_id)
  ) into v;
  return v;
end $$;

create or replace function private.stat_attempts(p_user uuid)
returns table (id uuid, engine text, subject_id uuid, resource_id text, kind text, title text, started_at timestamptz, submitted_at timestamptz, state text, score numeric, max_score numeric, pending integer)
language sql stable set search_path = '' as $$
  select x.id, x.engine, x.subject_id, x.resource_id, coalesce(split_part(x.resource_id, ':', 2), 'topic'), x.title, x.started_at, x.submitted_at,
    case when x.submitted_at is null then 'in_progress' when x.score is null then 'pending' else 'graded' end, x.score, x.max_score, x.pending
  from (
    select a.id, 'standard' as engine, a.subject_id, a.resource_id, coalesce(e.title, a.title, 'Luyện lại câu sai') as title, a.started_at,
      case when a.status <> 'in_progress' then coalesce(a.submitted_at, a.updated_at) end as submitted_at, case when a.status <> 'in_progress' then a.score end as score, a.max_score, 0 as pending
      from public.attempts a left join public.exams e on e.id = a.exam_id where a.student_id = p_user and not a.is_preview
    union all
    select a.id, 'reading', f.subject_id, a.resource_id, coalesce(e.title, case when a.origin_attempt is not null then 'Sửa câu sai' end, 'Luyện tập: ' || f.name_vi), a.started_at, a.submitted_at,
      case when a.submitted_at is not null and coalesce(a.pending_count, 0) = 0 then a.score end,
      -- Điểm mỗi câu của bộ luyện là 10 chia số câu, đã làm tròn, nên tổng có thể lệch vài phần nghìn.
      case when abs(m.total - 10) < 0.05 then 10 else m.total end, coalesce(a.pending_count, 0)
      from private.thpt_attempts a left join private.thpt_exams e on e.id = a.exam_id
      left join lateral (select s.name_vi, c.subject_id from private.thpt_questions q join private.thpt_skills s on s.id = q.skill
        join private.thpt_exams x on x.id = q.exam_id join public.courses c on c.id = x.course_id where q.id = a.question_ids[1]) f on true
      cross join lateral (select sum(private.thpt_max_points(s.type, a.scoring, a.points_per_question)) as total
        from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = any (a.question_ids)) m
      where a.user_id = p_user and not a.is_preview) x
  where not exists (select 1 from private.attempt_corrections c where c.attempt_id = x.id and c.reverted_at is null)
$$;

create or replace function public.admin_attempts(p_search text default '', p_only text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with counted as (
      select a.user_id, a.resource_id, count(*) filter (where c.attempt_id is null and a.origin = 'normal') as consumed, count(*) as total, max(a.started_at) as last_at,
        bool_or(a.is_graded and a.has_answer) as done, count(*) filter (where c.attempt_id is null and case when a.has_answer then false else private.is_duplicate_attempt(a.id) end) as duplicates
      from private.study_attempts a left join private.attempt_corrections c on c.attempt_id = a.id and c.reverted_at is null where not a.is_preview and split_part(coalesce(a.resource_id, ''), ':', 2) <> 'review' group by a.user_id, a.resource_id),
    titles as materialized (select r.resource_id, (private.resource_info(r.resource_id)).title from (select distinct resource_id from counted) r),
    named as (select x.*, p.full_name as name, (select t.title from titles t where t.resource_id = x.resource_id) as title,
        array_remove(array[case when x.resource_id is null then 'unmapped' end, case when x.duplicates > 0 then 'duplicate' end, case when x.consumed > private.attempt_limit() then 'over_limit' end,
          case when x.consumed >= private.attempt_limit() and not x.done and x.resource_id like '%:topic:%' then 'exhausted_not_done' end], null) as flags
      from counted x join public.profiles p on p.user_id = x.user_id),
    matched as (select * from named where position(app.fold(btrim(p_search)) in app.fold(coalesce(name, '') || ' ' || coalesce(title, '') || ' ' || coalesce(resource_id, ''))) > 0
      and case p_only when 'problem' then flags <> '{}' when 'unmapped' then resource_id is null else true end)
    select jsonb_build_object('total', (select count(*) from matched), 'limit', private.attempt_limit(), 'items', (select coalesce(jsonb_agg(to_jsonb(x) order by x.last_at desc), '[]')
      from (select * from matched order by last_at desc offset greatest(p_offset, 0) limit 25) x)));
end $$;

create or replace function public.class_board(p_class uuid, p_subject text, p_from date default null, p_to date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare subject uuid := private.stat_subject(p_subject);
begin
  perform private.require_class_subject(p_class, subject);
  perform private.close_class_attempts(p_class);
  return (with members as (select p.user_id as id, p.full_name as name from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = p_class and s.left_at is null),
    tries as materialized (select m.id as student, a.*, coalesce(a.resource_id, a.engine || ':topic:' || p_subject || '-khac') as resource, a.score * 10 / nullif(a.max_score, 0) as ten from members m cross join lateral private.stat_attempts(m.id) a
      where a.subject_id = subject and a.kind <> 'review' and (p_from is null or private.local_day(coalesce(a.submitted_at, a.started_at)) >= p_from) and (p_to is null or private.local_day(coalesce(a.submitted_at, a.started_at)) <= p_to)),
    cells as (select t.student, t.resource, count(*) as attempts, count(*) filter (where t.state = 'graded') as graded, count(*) filter (where t.state = 'pending') as pending, count(*) filter (where t.state = 'in_progress') as doing, round(max(t.ten), 2) as best,
        (array_agg(t.id order by t.submitted_at desc) filter (where t.submitted_at is not null))[1] as attempt_id, max(t.engine) as engine, max(t.submitted_at) as last_at,
        coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'at', t.submitted_at, 'score', round(t.ten, 2)) order by t.submitted_at) filter (where t.submitted_at is not null), '[]') as submitted from tries t group by t.student, t.resource),
    listed as (select r.resource_id, r.title, r.position from private.released_resources(subject) r
      union all select x.resource, coalesce((private.resource_info(x.resource)).title, 'Mục khác'), 2000000 from (select distinct resource from tries) x where not exists (select 1 from private.released_resources(subject) r where r.resource_id = x.resource))
    select jsonb_build_object('name', (select c.name from public.classes c where c.id = p_class), 'students', (select coalesce(jsonb_agg(to_jsonb(m) order by m.name, m.id), '[]') from members m),
      'resources', (select coalesce(jsonb_agg(jsonb_build_object('resource_id', l.resource_id, 'title', l.title) order by l.position, l.resource_id), '[]') from listed l), 'cells', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from cells c)));
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.proname in ('review_limit', 'check_new_review', 'new_review_set', 'attempt_answers', 'unfixed_answers', 'review_base', 'next_study', 'review_source', 'result_review', 'start_result_practice') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.result_review(uuid), public.start_result_practice(uuid, uuid) to authenticated;
