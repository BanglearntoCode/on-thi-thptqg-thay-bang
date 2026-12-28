-- Quyền học, giới hạn 15 lượt và mở khóa theo lộ trình, một chỗ cho cả hai luồng.
-- Mã tài nguyên xem docs/upgrade/RULES.md mục 2. Mọi đường tạo lượt đều đi qua trigger count_attempt.
-- Quay lại: bỏ hai trigger count_attempt, đặt lại các hàm start_*, thpt_start_*, thpt_can_access, exam_card, thpt_*list, thpt_topic theo migration trước. Các cột mới giữ lại được.

-- Mã tài nguyên -------------------------------------------------------------------------------

create function private.topic_root(target_topic uuid) returns text
language sql stable set search_path = '' as $$
  with recursive up as (select id, parent_id, code from public.topics where id = target_topic
    union all select t.id, t.parent_id, t.code from public.topics t join up on t.id = up.parent_id)
  select code from up where parent_id is null limit 1
$$;

create function private.exam_resource(target_exam uuid) returns text
language sql stable set search_path = '' as $$
  select case when c.kind = 'topic' and m.topic_id is not null then 'standard:topic:' || private.topic_root(m.topic_id)
    else 'standard:exam:' || coalesce(root.code, e.code, e.id::text) end
  from public.exams e left join public.exams root on root.id = e.parent_exam_id
  left join public.course_modules m on m.id = e.module_id left join public.courses c on c.id = e.course_id where e.id = target_exam
$$;

create function private.thpt_resource(p_exam text) returns text
language sql stable set search_path = '' as $$
  select 'reading:' || kind || ':' || regexp_replace(id, '-AN$', '') from private.thpt_exams where id = p_exam
$$;

-- Dạng câu của môn không có chuyên đề (Tiếng Anh) tự là một chuyên đề luyện.
create function private.skill_resource(p_skill text) returns text
language sql stable set search_path = '' as $$
  select 'reading:topic:' || coalesce((select id from private.thpt_exams where kind = 'topic' and id = upper(replace(p_skill, '_', '-'))), p_skill)
$$;

alter table public.attempts add column resource_id text;
alter table private.thpt_attempts add column resource_id text, add column is_preview boolean not null default false;
comment on column public.attempts.resource_id is 'Chuyên đề hoặc đề được trừ lượt. null là lượt cũ không xác định được, xem admin_attempts';

create function private.attempt_resource(a public.attempts) returns text
language sql stable set search_path = '' as $$
  select case when a.exam_id is not null then private.exam_resource(a.exam_id)
    when a.topic_id is not null then 'standard:topic:' || private.topic_root(a.topic_id)
    -- Câu sai chưa được xếp chuyên đề (kho Toán cũ) gom vào một mục riêng của môn.
    when a.settings is null then (select 'standard:topic:' || code || '-khac' from public.subjects where id = a.subject_id)
    else (select 'standard:topic:' || private.topic_root(t.id) from public.topics t
      where t.subject_id = a.subject_id and t.code = a.settings #>> '{rules,0,topic}' and jsonb_array_length(a.settings -> 'rules') = 1) end
$$;

create function private.thpt_attempt_resource(a private.thpt_attempts) returns text
language sql stable set search_path = '' as $$
  select case when a.exam_id is not null then private.thpt_resource(a.exam_id)
    when a.set_key is not null then (select private.thpt_resource(exam_id) from private.thpt_sections where id = split_part(a.set_key, '#', 1))
    -- Bộ luyện ngẫu nhiên cũ: chỉ nhận khi mọi câu cùng một chuyên đề.
    else (select min(r) from (select distinct private.skill_resource(q.skill) as r from private.thpt_questions q where q.id = any (a.question_ids)) x having count(*) = 1) end
$$;

alter table public.attempts disable trigger user;
update public.attempts a set resource_id = private.attempt_resource(a);
alter table public.attempts enable trigger user;
update private.thpt_attempts a set resource_id = private.thpt_attempt_resource(a),
  is_preview = exists (select 1 from public.user_roles r where r.user_id = a.user_id and r.role = 'admin');
create index attempts_resource on public.attempts (student_id, resource_id);
create index thpt_attempts_resource on private.thpt_attempts (user_id, resource_id);

-- Quản trị loại khỏi bộ đếm một lượt bị tạo trùng. Lượt vẫn còn nguyên trong lịch sử.
create table private.attempt_corrections (
  attempt_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  resource_id text not null,
  reason text not null check (btrim(reason) <> ''),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  reverted_at timestamptz
);
create index on private.attempt_corrections (user_id);
create index on private.attempt_corrections (created_by);
alter table private.attempt_corrections enable row level security;

-- Lượt làm của cả hai luồng. Chỉ các hàm trong private và hàm quản trị đọc.
create view private.study_attempts with (security_invoker = true) as
  select a.id, a.student_id as user_id, a.resource_id, a.started_at, a.submitted_at, a.is_preview,
    a.status = 'in_progress' and (a.expires_at is null or a.expires_at > now()) as is_open,
    a.status <> 'in_progress' and a.score is not null as is_graded,
    exists (select 1 from public.responses r where r.attempt_id = a.id and coalesce(r.answer, 'null') <> 'null') as has_answer
  from public.attempts a
  union all
  select a.id, a.user_id, a.resource_id, a.started_at, a.submitted_at, a.is_preview,
    a.submitted_at is null and (a.deadline_at is null or a.deadline_at > now()),
    a.submitted_at is not null and coalesce(a.pending_count, 0) = 0,
    exists (select 1 from private.thpt_attempt_answers r where r.attempt_id = a.id and coalesce(r.choice, '') <> '')
  from private.thpt_attempts a;

create function private.attempts_used(p_user uuid, p_resource text) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from private.study_attempts a where a.user_id = p_user and a.resource_id = p_resource and not a.is_preview
    and not exists (select 1 from private.attempt_corrections c where c.attempt_id = a.id and c.reverted_at is null)
$$;

create function private.attempt_limit() returns integer language sql immutable set search_path = '' as $$ select 15 $$;

-- Lộ trình bắt buộc ----------------------------------------------------------------------------

create table private.learning_paths (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id),
  version integer not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  unique (subject_id, version)
);
create unique index learning_paths_active on private.learning_paths (subject_id) where status = 'active';
create unique index learning_paths_draft on private.learning_paths (subject_id) where status = 'draft';
create index on private.learning_paths (created_by);
create table private.learning_path_items (
  path_id uuid not null references private.learning_paths (id) on delete cascade,
  resource_id text not null,
  position integer not null,
  title text not null,
  required boolean not null,
  reason text not null default '',
  primary key (path_id, resource_id)
);
-- Học sinh giữ phiên bản lộ trình lúc bắt đầu học, thêm chuyên đề về sau không khóa lại đề đã mở.
create table private.learning_path_students (
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid not null references public.subjects (id),
  path_id uuid not null references private.learning_paths (id),
  assigned_at timestamptz not null default now(),
  primary key (user_id, subject_id)
);
create index on private.learning_path_students (subject_id);
create index on private.learning_path_students (path_id);
alter table private.learning_paths enable row level security;
alter table private.learning_path_items enable row level security;
alter table private.learning_path_students enable row level security;
create trigger write_audit after insert or update on private.learning_paths for each row execute function app.write_audit();

-- Môn, tên, trạng thái phát hành của một tài nguyên. release_state: archived, draft, released.
create function private.resource_info(p_resource text, out subject_id uuid, out title text, out release_state text, out max_attempts integer)
language plpgsql stable set search_path = '' as $$
declare engine text := split_part(p_resource, ':', 1); kind text := split_part(p_resource, ':', 2); key text := split_part(p_resource, ':', 3);
begin
  if engine = 'reading' then
    select c.subject_id, e.title, case when 'archived' in (e.status, c.status) then 'archived' when e.status = 'published' and c.status = 'active' then 'released' else 'draft' end
      into subject_id, title, release_state from private.thpt_exams e join public.courses c on c.id = e.course_id where e.id = key and e.kind = split_part(p_resource, ':', 2);
    if not found and kind = 'topic' then
      select (select c.subject_id from private.thpt_exams e join public.courses c on c.id = e.course_id where e.subject = s.subject limit 1), s.name_vi,
          case when exists (select 1 from private.thpt_exams e join public.courses c on c.id = e.course_id where e.subject = s.subject and e.status = 'published' and c.status = 'active') then 'released' else 'draft' end
        into subject_id, title, release_state from private.thpt_skills s where s.id = key;
    end if;
  elsif engine = 'standard' and kind = 'exam' then
    select e.subject_id, e.title, case when 'archived' in (e.status, coalesce(c.status, 'active')) then 'archived' when e.status = 'published' and coalesce(c.status, 'active') = 'active' then 'released' else 'draft' end, e.max_attempts
      into subject_id, title, release_state, max_attempts from public.exams e left join public.courses c on c.id = e.course_id
      where e.code = key or e.code is null and e.id::text = key;
  elsif engine = 'standard' and kind = 'topic' then
    select t.subject_id, t.title, case when not exists (select 1 from private.topic_courses(t.id) c where c.status <> 'archived') then 'archived'
        when exists (select 1 from private.topic_courses(t.id) c where c.status = 'active') then 'released' else 'draft' end
      into subject_id, title, release_state from public.topics t where t.code = key and t.parent_id is null;
    if not found then
      select s.id, 'Câu chưa xếp chuyên đề', case when exists (select 1 from public.courses c where c.subject_id = s.id and c.engine = 'standard' and c.status = 'active') then 'released' else 'draft' end
        into subject_id, title, release_state from public.subjects s where s.code || '-khac' = key;
    end if;
  end if;
end $$;

create function private.topic_courses(target_topic uuid) returns setof public.courses
language sql stable set search_path = '' as $$
  select c.* from public.courses c where c.id in (
    select ct.course_id from public.course_topics ct where ct.topic_id in (select private.topic_tree(target_topic))
    union select m.course_id from public.course_modules m where m.topic_id in (select private.topic_tree(target_topic)))
$$;

-- Trạng thái một chuyên đề với một học sinh. Đạt: có một lượt đã nộp, có trả lời, đã chấm xong. Không có điểm sàn.
create function private.topic_state(p_user uuid, p_resource text) returns text
language sql stable set search_path = '' as $$
  select case when bool_or(a.is_graded and a.has_answer) then 'done' when bool_or(a.submitted_at is not null and a.has_answer) then 'waiting'
    when bool_or(a.is_open) then 'doing' when private.attempts_used(p_user, p_resource) >= private.attempt_limit() then 'exhausted' else 'new' end
  from private.study_attempts a where a.user_id = p_user and a.resource_id = p_resource and not a.is_preview
$$;

create function private.path_of(p_user uuid, p_subject uuid) returns uuid
language sql stable set search_path = '' as $$
  select coalesce((select s.path_id from private.learning_path_students s where s.user_id = p_user and s.subject_id = p_subject), p.id)
  from private.learning_paths p where p.subject_id = p_subject and p.status = 'active'
$$;

-- Chuyên đề bắt buộc chưa đạt. Chuyên đề đã bị cất hoặc đóng thì không chặn học sinh, quản trị thấy cảnh báo ở lộ trình.
create function private.missing_topics(p_user uuid, p_subject uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('resource_id', i.resource_id, 'title', i.title, 'state', s.state) order by i.position), '[]')
  from private.learning_path_items i cross join lateral (select private.topic_state(p_user, i.resource_id) as state) s
  where i.path_id = private.path_of(p_user, p_subject) and i.required and s.state <> 'done' and (private.resource_info(i.resource_id)).release_state = 'released'
$$;

-- Quyết định duy nhất cho người đang đăng nhập. Danh sách, trang chi tiết và lúc tạo lượt đều dùng hàm này. Chỉ đọc.
-- access_reason: ok, not_found, archived, not_released, no_access, paused, locked, no_attempts_left.
create function private.study_access(p_resource text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare me uuid := auth.uid(); info record; kind text := split_part(p_resource, ':', 2); key text := split_part(p_resource, ':', 3);
  allowed boolean := false; paused boolean := false; reason text; used integer; top integer; resume uuid; submitted boolean; missing jsonb := '[]'; actions jsonb := '[]'; e public.exams;
begin
  select * into info from private.resource_info(p_resource);
  used := private.attempts_used(me, p_resource);
  top := least(private.attempt_limit(), coalesce(info.max_attempts, private.attempt_limit()));
  select (array_agg(a.id order by a.started_at desc) filter (where a.is_open))[1], coalesce(bool_or(a.submitted_at is not null), false) into resume, submitted
    from private.study_attempts a where a.user_id = me and a.resource_id = p_resource and not a.is_preview;
  if info.release_state is null then reason := 'not_found';
  elsif info.release_state = 'archived' then reason := 'archived';
  elsif info.release_state = 'draft' then reason := 'not_released';
  else
    if p_resource like 'reading:%' then
      allowed := private.thpt_has_grant(p_resource);
    elsif kind = 'exam' then
      select * into e from public.exams x where x.code = key or x.code is null and x.id::text = key;
      allowed := app.has_exam_access(e.id);
      paused := e.mode = 'fixed' and private.exam_paused(e.id);
    else
      allowed := exists (select 1 from public.topics t cross join lateral private.topic_courses(t.id) c where t.code = key and c.status = 'active' and app.has_rule(c.subject_id, c.id, t.id, null))
        or exists (select 1 from public.subjects s join public.courses c on c.subject_id = s.id where s.code || '-khac' = key and c.engine = 'standard' and private.has_course_access(c));
    end if;
    if allowed and kind = 'exam' then missing := coalesce(private.missing_topics(me, info.subject_id), '[]'); end if;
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

create function public.study_access(p_resources text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_user();
  if cardinality(p_resources) > 100 then perform app.fail(400, 'Mỗi lần xem tối đa 100 mục'); end if;
  return (select coalesce(jsonb_agg(private.study_access(r.id) order by r.n), '[]') from unnest(p_resources) with ordinality r(id, n));
end $$;

-- Cấp quyền riêng một chuyên đề hoặc đề của bộ thpt_*, vốn không có dòng trong topics hay exams.
alter table public.access_rules add column resource_id text check (resource_id like 'reading:%');
-- Tìm theo nội dung, vì tên ràng buộc do database tự đặt.
do $$
declare old_name text;
begin
  select conname into strict old_name from pg_constraint
    where conrelid = 'public.access_rules'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%num_nonnulls(subject_id, course_id, topic_id, exam_id)%';
  execute format('alter table public.access_rules drop constraint %I', old_name);
end $$;
alter table public.access_rules add constraint access_rules_target check (num_nonnulls(subject_id, course_id, topic_id, exam_id, resource_id) = 1);
create index on public.access_rules (resource_id);

create function private.thpt_has_grant(p_resource text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.access_rules r where r.resource_id = p_resource and (r.student_id = auth.uid() or app.in_class(r.class_id))
      and now() >= r.starts_at and (r.expires_at is null or now() < r.expires_at))
    or exists (select 1 from private.thpt_exams e join public.courses c on c.id = e.course_id where e.status = 'published' and c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null)
      and case when exists (select 1 from private.thpt_exams x where private.thpt_resource(x.id) = p_resource) then private.thpt_resource(e.id) = p_resource
        else e.subject = (select s.subject from private.thpt_skills s where s.id = split_part(p_resource, ':', 3)) end)
$$;

create or replace function private.thpt_can_access(p_user uuid, p_exam text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.thpt_is_staff(p_user) or (p_user = auth.uid() and exists (
    select 1 from private.thpt_exams e join public.courses c on c.id = e.course_id
     where e.id = p_exam and e.status = 'published' and c.status = 'active' and (app.has_rule(c.subject_id, c.id, null, null)
       or exists (select 1 from public.access_rules r where r.resource_id = private.thpt_resource(e.id) and (r.student_id = auth.uid() or app.in_class(r.class_id))
         and now() >= r.starts_at and (r.expires_at is null or now() < r.expires_at)))))
$$;

-- Cửa duy nhất khi tạo lượt, chạy trong cùng giao dịch với việc tạo -------------------------------
-- Khóa theo học sinh, nên hai tab cùng lúc phải lần lượt đếm. Giao dịch lỗi thì lượt không còn, không bị tính.
create function private.check_new_attempt(p_user uuid, p_resource text) returns void
language plpgsql set search_path = '' as $$
declare info record; missing jsonb; top integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select * into info from private.resource_info(p_resource);
  if split_part(p_resource, ':', 2) = 'exam' then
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

create function private.count_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.resource_id := private.attempt_resource(new);
  if new.is_preview then return new; end if;
  if new.resource_id is null then perform app.fail(400, 'Chọn một chuyên đề trước khi luyện'); end if;
  perform private.check_new_attempt(new.student_id, new.resource_id);
  return new;
end $$;
create trigger count_attempt before insert on public.attempts for each row execute function private.count_attempt();

create function private.count_thpt_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.resource_id := coalesce(new.resource_id, private.thpt_attempt_resource(new));
  new.is_preview := private.thpt_is_staff(new.user_id);
  if new.is_preview then return new; end if;
  if new.resource_id is null then perform app.fail(400, 'Chọn một chuyên đề trước khi luyện'); end if;
  perform private.check_new_attempt(new.user_id, new.resource_id);
  return new;
end $$;
create trigger count_attempt before insert on private.thpt_attempts for each row execute function private.count_thpt_attempt();

-- Các hàm có sẵn: thêm phần quyết định quyền và chuyên đề được trừ lượt ----------------------------

CREATE OR REPLACE FUNCTION private.exam_card(e exams)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('access', private.study_access(private.exam_resource(e.id)), 'code', e.code, 'title', e.title, 'kind', e.kind, 'duration_seconds', e.duration_seconds,
    'state', case when e.status <> 'published' then 'draft' when app.has_exam_access(e.id) then 'open' else 'locked' end,
    'questions', (select coalesce(sum(private.section_size(id)), 0) from public.exam_sections where exam_id = e.id),
    'types', (select coalesce(jsonb_agg(jsonb_build_object('type', s.question_type, 'count', private.section_size(s.id)) order by s.position), '[]')
      from public.exam_sections s where s.exam_id = e.id),
    'open_attempt', (select t.id from public.attempts t where t.exam_id = e.id and t.student_id = app.current_user_id()
                     and t.status = 'in_progress' and (t.expires_at is null or t.expires_at > now()) limit 1),
    'attempts', count(t.id), 'best_score', max(t.score), 'max_score', max(t.max_score))
  from (select 1) one left join public.attempts t on t.exam_id = e.id and t.student_id = app.current_user_id()
    and t.status <> 'in_progress' and not t.is_preview
$function$;

CREATE OR REPLACE FUNCTION public.thpt_exam_list(p_subject text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := private.thpt_uid();
begin
  perform private.thpt_close_expired(u);
  return coalesce((select jsonb_agg(jsonb_build_object('access', private.study_access(private.thpt_resource(e.id)), 'id', e.id, 'subject', e.subject, 'collection', e.collection, 'title', e.title,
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
end $function$;

CREATE OR REPLACE FUNCTION public.thpt_topic_list(p_subject text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := private.thpt_uid();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('access', private.study_access(private.thpt_resource(e.id)), 'id', e.id, 'title', e.title, 'credit', e.credit, 'question_count', e.question_count,
      'lessons', (select count(*) from private.thpt_lessons l where l.exam_id = e.id),
      'lessons_read', (select count(*) from private.thpt_lesson_reads r join private.thpt_lessons l on l.id = r.lesson_id where l.exam_id = e.id and r.user_id = u),
      'answered', (select count(distinct x.question_id) from private.thpt_attempts a join private.thpt_attempt_answers x on x.attempt_id = a.id
                   join private.thpt_questions q on q.id = x.question_id
                   where a.user_id = u and a.submitted_at is not null and q.exam_id = e.id and x.choice is not null)) order by e.sort)
    from private.thpt_exams e where e.kind = 'topic' and e.subject = p_subject and e.status <> 'archived' and private.thpt_can_access(u, e.id)), '[]');
end $function$;

CREATE OR REPLACE FUNCTION public.thpt_topic(p_topic_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := private.thpt_uid();
begin
  if not private.thpt_can_access(u, p_topic_id) then raise exception 'KHONG_CO_QUYEN' using errcode = '42501'; end if;
  return (select jsonb_build_object('access', private.study_access(private.thpt_resource(e.id)), 'id', e.id, 'subject', e.subject, 'title', e.title, 'credit', e.credit,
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
end $function$;

drop function private.thpt_new_practice(uuid, uuid, text[], text);
CREATE OR REPLACE FUNCTION private.thpt_new_practice(p_user uuid, p_client_id uuid, p_ids text[], p_set text, p_resource text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid; w numeric := round(10.0 / cardinality(p_ids), 4);
begin
  insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question, scoring, set_key, resource_id)
  values (p_user, p_client_id, 'practice', p_ids, private.thpt_keys(p_ids), w,
          jsonb_build_object('single_choice', w, 'short_answer', w, 'true_false', jsonb_build_array(0, w / 4, w / 2, w * 3 / 4, w)), p_set, p_resource)
  returning id into v;
  return private.thpt_render(v);
end $function$;

revoke all on function private.thpt_new_practice(uuid, uuid, text[], text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.thpt_start_practice(p_skill text, p_count integer, p_client_id uuid, p_type text DEFAULT NULL::text, p_has_key boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  return private.thpt_new_practice(u, p_client_id, ids, null, private.skill_resource(p_skill));
end $function$;

-- Luyện lại câu sai: mỗi lượt thuộc một chuyên đề. Chưa chọn mà câu sai nằm ở nhiều chuyên đề thì báo để chọn, không tự trừ lượt.
create function private.mistake_rows(p_user uuid, p_subject uuid) returns table (question_id uuid, version_id uuid, external_id text, last_wrong_at timestamptz, topic text)
language sql stable set search_path = '' as $$
  select q.id, q.current_version_id, q.external_id, m.last_wrong_at, coalesce(private.topic_root(t.topic_id),
      (select private.topic_root(c.topic_id) from private.exam_items i join public.exams e on e.id = i.exam_id join public.course_modules c on c.id = e.module_id where i.question_id = q.id and c.topic_id is not null order by c.id limit 1),
      (select code || '-khac' from public.subjects where id = p_subject))
  from public.mistakes m join private.questions q on q.id = m.question_id left join private.question_topics t on t.question_id = q.id and t.is_primary
  where m.student_id = p_user and m.subject_id = p_subject and m.mastered_at is null and q.review_status = 'approved'
    and exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing')
$$;

create function public.mistake_topics(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('code', x.topic, 'title', (private.resource_info('standard:topic:' || x.topic)).title, 'questions', x.n, 'access', private.study_access('standard:topic:' || x.topic)) order by t.position nulls last), '[]')
    from (select r.topic, count(*) as n from private.mistake_rows(me, (select id from public.subjects where code = p_subject)) r group by r.topic) x
    left join public.topics t on t.code = x.topic);
end $$;

drop function public.start_mistake_practice(text, uuid);
create function public.start_mistake_practice(p_subject text, p_client_id uuid, p_topic text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid; created uuid; found_topics text[]; chosen public.topics;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select id into subject from public.subjects where code = p_subject;
  select id into created from public.attempts where student_id = me and (client_id = p_client_id
    or (subject_id = subject and kind = 'practice' and settings is null and status = 'in_progress' and (p_topic is null or resource_id = 'standard:topic:' || p_topic))) limit 1;
  if found then return created; end if;

  select array_agg(distinct topic) into found_topics from private.mistake_rows(me, subject) where p_topic is null or topic = p_topic;
  if found_topics is null then perform app.fail(409, 'Bạn không còn câu sai nào cần luyện lại'); end if;
  if cardinality(found_topics) > 1 then perform app.fail(400, 'Câu sai nằm ở nhiều chuyên đề, bạn chọn một chuyên đề để luyện'); end if;
  select * into chosen from public.topics where subject_id = subject and code = found_topics[1];
  if not (private.study_access('standard:topic:' || found_topics[1]) ->> 'access_reason' in ('ok', 'no_attempts_left')) then
    perform app.fail(403, 'Bạn chưa được cấp quyền học chuyên đề này');
  end if;
  insert into public.attempts (student_id, subject_id, kind, client_id, topic_id, title) values (me, subject, 'practice', p_client_id, chosen.id, 'Luyện lại câu sai' || coalesce(': ' || chosen.title, '')) returning id into created;
  insert into private.attempt_items (attempt_id, question_version_id, position, section_title, scoring, answer_key, answer_revision, note)
    select created, r.version_id, row_number() over (order by r.last_wrong_at desc, r.external_id), 'Câu đã làm sai',
      '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}', k.answer, k.revision, private.question_note(r.version_id, null, false)
    from private.mistake_rows(me, subject) r join private.answer_keys k on k.question_version_id = r.version_id and k.status <> 'missing'
    where r.topic = found_topics[1] order by r.last_wrong_at desc, r.external_id limit 20;
  return created;
end $$;

-- Quản trị: lượt làm ---------------------------------------------------------------------------

-- Lượt trống bị tạo trùng: không có câu trả lời, không còn mở, cách một lượt khác của cùng mục dưới 5 phút.
create function private.is_duplicate_attempt(p_attempt uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.study_attempts a join private.study_attempts o on o.user_id = a.user_id and o.resource_id = a.resource_id and o.id <> a.id and not o.is_preview
    where a.id = p_attempt and not a.has_answer and not a.is_open and not a.is_preview and abs(extract(epoch from o.started_at - a.started_at)) < 300
      and (o.has_answer or o.is_open or o.started_at < a.started_at or o.started_at = a.started_at and o.id < a.id))
$$;

-- p_only: all, problem (hết lượt chưa đạt, có lượt trùng, vượt 15), unmapped (lượt cũ chưa rõ chuyên đề).
create function public.admin_attempts(p_search text default '', p_only text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with counted as (
      select a.user_id, a.resource_id, count(*) filter (where c.attempt_id is null) as consumed, count(*) as total, max(a.started_at) as last_at,
        bool_or(a.is_graded and a.has_answer) as done, count(*) filter (where c.attempt_id is null and private.is_duplicate_attempt(a.id)) as duplicates
      from private.study_attempts a left join private.attempt_corrections c on c.attempt_id = a.id and c.reverted_at is null where not a.is_preview group by a.user_id, a.resource_id),
    named as (select x.*, p.full_name as name, (private.resource_info(x.resource_id)).title as title,
        array_remove(array[case when x.resource_id is null then 'unmapped' end, case when x.duplicates > 0 then 'duplicate' end, case when x.consumed > private.attempt_limit() then 'over_limit' end,
          case when x.consumed >= private.attempt_limit() and not x.done and x.resource_id like '%:topic:%' then 'exhausted_not_done' end], null) as flags
      from counted x join public.profiles p on p.user_id = x.user_id),
    matched as (select * from named where position(app.fold(btrim(p_search)) in app.fold(coalesce(name, '') || ' ' || coalesce(title, '') || ' ' || coalesce(resource_id, ''))) > 0
      and case p_only when 'problem' then flags <> '{}' when 'unmapped' then resource_id is null else true end)
    select jsonb_build_object('total', (select count(*) from matched), 'limit', private.attempt_limit(), 'items', (select coalesce(jsonb_agg(to_jsonb(x) order by x.last_at desc), '[]')
      from (select * from matched order by last_at desc offset greatest(p_offset, 0) limit 25) x)));
end $$;

create function public.admin_attempt_list(p_user uuid, p_resource text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'started_at', a.started_at, 'submitted_at', a.submitted_at, 'is_open', a.is_open, 'is_graded', a.is_graded, 'has_answer', a.has_answer,
      'is_duplicate', private.is_duplicate_attempt(a.id), 'correction', (select jsonb_build_object('reason', c.reason, 'at', c.created_at) from private.attempt_corrections c where c.attempt_id = a.id and c.reverted_at is null)) order by a.started_at desc), '[]')
    from private.study_attempts a where a.user_id = p_user and a.resource_id is not distinct from p_resource and not a.is_preview);
end $$;

-- Chỉ loại được lượt trống bị trùng, nên không dùng để cho thêm lượt thứ 16. p_undo: tính lại lượt đã loại.
create function public.admin_correct_attempt(p_attempt uuid, p_reason text default '', p_undo boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); a record;
begin
  select * into a from private.study_attempts where id = p_attempt and not is_preview;
  if not found or a.resource_id is null then perform app.fail(404, 'Không tìm thấy lượt làm này'); end if;
  perform pg_advisory_xact_lock(hashtextextended(a.user_id::text, 0));
  if p_undo then
    update private.attempt_corrections set reverted_at = now() where attempt_id = p_attempt and reverted_at is null;
    if not found then perform app.fail(409, 'Lượt này đang được tính bình thường'); end if;
  else
    if btrim(coalesce(p_reason, '')) = '' then perform app.fail(400, 'Cần ghi lý do'); end if;
    if not private.is_duplicate_attempt(p_attempt) then perform app.fail(409, 'Chỉ loại được lượt trống bị tạo trùng'); end if;
    insert into private.attempt_corrections (attempt_id, user_id, resource_id, reason, created_by) values (p_attempt, a.user_id, a.resource_id, btrim(p_reason), me)
      on conflict (attempt_id) do update set reason = excluded.reason, created_by = excluded.created_by, created_at = now(), reverted_at = null;
  end if;
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'update', 'attempt_corrections', p_attempt, jsonb_build_object('excluded', not p_undo, 'reason', p_reason));
end $$;

-- Quản trị: lộ trình ---------------------------------------------------------------------------

-- Mọi chuyên đề của môn trong các khóa chưa cất, kể cả chuyên đề còn đang ẩn: lộ trình thiếu mục nào thì phải nói rõ.
create function private.topic_catalog(p_subject uuid) returns table (resource_id text, title text, release_state text, "position" integer)
language sql stable set search_path = '' as $$
  select r.id, i.title, i.release_state, r.pos::integer from (
    select 'reading:topic:' || e.id as id, e.sort as pos from private.thpt_exams e join public.courses c on c.id = e.course_id
      where e.kind = 'topic' and c.subject_id = p_subject and c.status <> 'archived' and e.id !~ '-AN$'
    union all select 'standard:topic:' || t.code, 100000 + t.position from public.topics t where t.subject_id = p_subject and t.parent_id is null
      and exists (select 1 from private.topic_courses(t.id) c where c.status <> 'archived')) r cross join lateral private.resource_info(r.id) i
$$;

create function private.path_problems(p_path uuid) returns setof text
language sql stable set search_path = '' as $$
  select 'Lộ trình chưa có chuyên đề bắt buộc nào' where not exists (select 1 from private.learning_path_items where path_id = p_path and required)
  union all select 'Chưa xếp chuyên đề "' || c.title || '" vào lộ trình' from private.learning_paths p cross join lateral private.topic_catalog(p.subject_id) c
    where p.id = p_path and not exists (select 1 from private.learning_path_items i where i.path_id = p_path and i.resource_id = c.resource_id)
  union all select 'Chuyên đề bắt buộc "' || i.title || '" chưa mở cho học sinh' from private.learning_path_items i cross join lateral private.resource_info(i.resource_id) r
    where i.path_id = p_path and i.required and r.release_state is distinct from 'released'
  union all select 'Chuyên đề "' || i.title || '" không bắt buộc nhưng chưa ghi lý do' from private.learning_path_items i where i.path_id = p_path and not i.required and btrim(i.reason) = ''
$$;

create function private.path_payload(p_path uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('version', p.version, 'status', p.status, 'activated_at', p.activated_at, 'students', (select count(*) from private.learning_path_students s where s.path_id = p.id),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('resource_id', i.resource_id, 'title', i.title, 'required', i.required, 'reason', i.reason) order by i.position), '[]') from private.learning_path_items i where i.path_id = p.id),
    'problems', (select coalesce(jsonb_agg(x), '[]') from private.path_problems(p.id) x)) from private.learning_paths p where p.id = p_path
$$;

create function public.admin_learning_path(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare subject uuid;
begin
  perform app.require_admin();
  select id into subject from public.subjects where code = p_subject;
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  return jsonb_build_object('active', (select private.path_payload(id) from private.learning_paths where subject_id = subject and status = 'active'),
    'draft', (select private.path_payload(id) from private.learning_paths where subject_id = subject and status = 'draft'),
    'catalog', (select coalesce(jsonb_agg(to_jsonb(c) order by c.position), '[]') from private.topic_catalog(subject) c));
end $$;

-- p_items: [{"resource_id", "required", "reason"}] theo thứ tự học. Ghi vào bản nháp, chưa ảnh hưởng học sinh.
create function public.admin_save_learning_path(p_subject text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); subject uuid; path uuid;
begin
  select id into subject from public.subjects where code = p_subject;
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  if jsonb_typeof(p_items) is distinct from 'array' or exists (select 1 from jsonb_array_elements(p_items) i where not exists (select 1 from private.topic_catalog(subject) c where c.resource_id = i ->> 'resource_id')) then
    perform app.fail(400, 'Có chuyên đề không thuộc môn này');
  end if;
  select id into path from private.learning_paths where subject_id = subject and status = 'draft' for update;
  if not found then
    insert into private.learning_paths (subject_id, version, created_by) values (subject, coalesce((select max(version) from private.learning_paths where subject_id = subject), 0) + 1, me) returning id into path;
  end if;
  delete from private.learning_path_items where path_id = path;
  insert into private.learning_path_items (path_id, resource_id, position, title, required, reason)
    select path, i.value ->> 'resource_id', i.ordinality, c.title, coalesce((i.value ->> 'required')::boolean, true), btrim(coalesce(i.value ->> 'reason', ''))
    from jsonb_array_elements(p_items) with ordinality i join private.topic_catalog(subject) c on c.resource_id = i.value ->> 'resource_id';
  return private.path_payload(path);
end $$;

-- p_version: bản nháp đã xem trước khi bật. null: tắt quy tắc, đề mở theo quyền như khi chưa có lộ trình.
create function public.admin_activate_learning_path(p_subject text, p_version integer) returns void
language plpgsql security definer set search_path = '' as $$
declare subject uuid; path uuid; problems text[];
begin
  perform app.require_admin();
  select id into subject from public.subjects where code = p_subject;
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  if p_version is not null then
    select id into path from private.learning_paths where subject_id = subject and status = 'draft' and version = p_version for update;
    if not found then perform app.fail(409, 'Bản nháp đã đổi, bạn tải lại trang rồi xem lại'); end if;
    select array_agg(x) into problems from private.path_problems(path) x;
    if problems is not null then perform app.fail(409, 'Chưa bật được. ' || array_to_string(problems, '. ')); end if;
  end if;
  update private.learning_paths set status = 'retired' where subject_id = subject and status = 'active';
  update private.learning_paths set status = 'active', activated_at = now() where id = path;
end $$;

create function public.admin_grant_resource(p_resource text, p_class uuid default null, p_student uuid default null, p_expires_at timestamptz default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare created uuid; engine text := split_part(p_resource, ':', 1); kind text := split_part(p_resource, ':', 2); key text := split_part(p_resource, ':', 3); topic uuid; exam uuid;
begin
  perform app.require_admin();
  if (private.resource_info(p_resource)).title is null then perform app.fail(404, 'Không tìm thấy chuyên đề hoặc đề này'); end if;
  if num_nonnulls(p_class, p_student) <> 1 then perform app.fail(400, 'Chọn một lớp hoặc một học sinh'); end if;
  if engine = 'standard' and kind = 'topic' then select id into topic from public.topics where code = key and parent_id is null;
  elsif engine = 'standard' then select id into exam from public.exams where code = key; end if;
  delete from public.access_rules where class_id is not distinct from p_class and student_id is not distinct from p_student
    and (topic_id = topic or exam_id = exam or engine = 'reading' and resource_id = p_resource);
  insert into public.access_rules (topic_id, exam_id, resource_id, class_id, student_id, expires_at)
    values (topic, exam, case when engine = 'reading' then p_resource end, p_class, p_student, p_expires_at) returning id into created;
  return created;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
-- Hàm công khai mới: chỉ người đăng nhập gọi được, mỗi hàm tự kiểm tra quyền.
revoke all on function public.study_access(text[]), public.mistake_topics(text), public.start_mistake_practice(text, uuid, text), public.admin_attempts(text, text, integer), public.admin_attempt_list(uuid, text), public.admin_correct_attempt(uuid, text, boolean), public.admin_learning_path(text), public.admin_save_learning_path(text, jsonb), public.admin_activate_learning_path(text, integer), public.admin_grant_resource(text, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.study_access(text[]), public.mistake_topics(text), public.start_mistake_practice(text, uuid, text), public.admin_attempts(text, text, integer), public.admin_attempt_list(uuid, text), public.admin_correct_attempt(uuid, text, boolean), public.admin_learning_path(text), public.admin_save_learning_path(text, jsonb), public.admin_activate_learning_path(text, integer), public.admin_grant_resource(text, uuid, uuid, timestamptz) to authenticated;
