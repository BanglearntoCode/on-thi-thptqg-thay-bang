-- Khóa học có học phần, lý thuyết và đề; đáp án có bản đề xuất và lịch sử; lượt làm giữ bản chụp để chấm.

-- Mã học liệu giữ nguyên như tài liệu nguồn (ví dụ NK26-TT01-001), nên nhận cả chữ hoa.
do $$
declare name text;
begin
  foreach name in array array['source_documents', 'media_assets', 'questions'] loop
    execute format('alter table private.%I drop constraint %I', name, name || '_external_id_check');
    execute format('alter table private.%I add constraint %I check (external_id ~ ''^[A-Za-z0-9]+([.-][A-Za-z0-9]+)*$'')', name, name || '_external_id_check');
    execute format('create unique index on private.%I (lower(external_id))', name); -- không có hai mã chỉ khác hoa thường
  end loop;
end $$;

-- Khóa, học phần, lý thuyết --------------------------------------------------

alter table public.courses
  add column kind text not null default 'topic' check (kind in ('topic', 'exam')),
  add column position integer not null default 0;

create table public.course_modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  topic_id uuid references public.topics (id),
  code text not null unique check (code ~ '^[A-Za-z0-9]+([.-][A-Za-z0-9]+)*$'),
  title text not null,
  position integer not null check (position > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, position)
);
create index on public.course_modules (topic_id);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.course_modules (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Za-z0-9]+([.-][A-Za-z0-9]+)*$'),
  title text not null,
  position integer not null check (position > 0),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (module_id, position)
);

create table private.lesson_contents (
  lesson_id uuid primary key references public.lessons (id) on delete cascade,
  content jsonb not null check (app.is_content(content)),
  source_document_id uuid not null references private.source_documents (id),
  page_start integer not null check (page_start > 0),
  page_end integer not null check (page_end >= page_start),
  updated_at timestamptz not null default now()
);
create index on private.lesson_contents (source_document_id);

create table private.lesson_media (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  media_id uuid not null references private.media_assets (id),
  primary key (lesson_id, media_id)
);
create index on private.lesson_media (media_id);

create table public.lesson_progress (
  student_id uuid not null references public.profiles (user_id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (student_id, lesson_id)
);
create index on public.lesson_progress (lesson_id);

-- Nguồn và media --------------------------------------------------------------

alter table private.media_assets add column verified_at timestamptz;
comment on column private.media_assets.verified_at is 'Lúc công cụ import xác nhận tệp trên Storage đúng mã băm. Null: chưa dùng được.';

alter table private.question_sources
  add column unit text,
  add column ordinal integer check (ordinal > 0),
  add column regions jsonb check (jsonb_typeof(regions) = 'array'),
  add unique (source_document_id, unit, ordinal);
comment on column private.question_sources.regions is '[[trang, x0, y0, x1, y1], ...], điểm PDF tính từ góc trên trái, trang đếm từ 1. label là số câu in trên giấy.';

-- Phương án hay ý có thể nằm ngay trong ảnh đề, khi đó không có nội dung riêng.
alter table private.question_parts drop constraint question_parts_check;
alter table private.question_parts add constraint question_parts_check check (kind <> 'blank' or content is null);

-- Cờ cần xem lại -----------------------------------------------------------------

create table private.review_issues (
  id uuid primary key default gen_random_uuid(),
  external_id text unique,
  question_id uuid not null references private.questions (id) on delete cascade,
  code text not null,
  detail text not null,
  resolved_at timestamptz,
  resolved_by uuid, -- không khóa ngoại: lịch sử còn lại khi tài khoản bị xóa
  resolution_note text,
  created_at timestamptz not null default now()
);
create index on private.review_issues (question_id);

-- Đáp án -------------------------------------------------------------------------
-- answer_proposals: bản nháp từ công cụ, AI hoặc người nhập. Không bao giờ dùng chấm bài học sinh.
-- answer_keys: đáp án hiệu lực, chỉ có khi lấy từ nguồn hoặc được quản trị duyệt.

create table private.answer_proposals (
  id uuid primary key default gen_random_uuid(),
  question_version_id uuid not null references private.question_versions (id) on delete cascade,
  revision integer not null check (revision > 0),
  answer jsonb not null check (jsonb_typeof(answer) = 'object'),
  explanation text not null default '' check (length(explanation) <= 20000),
  provenance text not null check (length(provenance) between 1 and 500),
  status text not null default 'draft' check (status in ('draft', 'verified', 'approved', 'rejected')),
  created_by uuid,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (question_version_id, revision)
);

alter table private.answer_keys add column revision integer not null default 1 check (revision > 0);

create table private.answer_key_revisions (
  question_version_id uuid not null references private.question_versions (id) on delete cascade,
  revision integer not null,
  status text not null,
  answer jsonb,
  confirmed_by text,
  created_at timestamptz not null default now(),
  primary key (question_version_id, revision)
);

create function private.bump_answer_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + (new.answer is distinct from old.answer or new.status <> old.status)::integer;
  return new;
end $$;
create trigger bump_revision before update on private.answer_keys
  for each row execute function private.bump_answer_revision();

create function private.log_answer_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into private.answer_key_revisions (question_version_id, revision, status, answer, confirmed_by)
    values (new.question_version_id, new.revision, new.status, new.answer, new.confirmed_by) on conflict do nothing;
  return null;
end $$;
create trigger log_revision after insert or update on private.answer_keys
  for each row execute function private.log_answer_revision();
insert into private.answer_key_revisions (question_version_id, revision, status, answer, confirmed_by)
  select question_version_id, revision, status, answer, confirmed_by from private.answer_keys;

-- Tách phần kiểm tra ra khỏi answer_problems để dùng chung cho đáp án đề xuất.
create function private.answer_shape_problems(version_id uuid, a jsonb) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  q_type text;
  is_valid boolean;
  expected text[];
begin
  select q.type into strict q_type from private.question_versions v
    join private.questions q on q.id = v.question_id where v.id = version_id;
  if a is null then return '{}'; end if; -- thiếu đáp án không phải lỗi, chỉ không được phát hành
  if a ->> 'type' is distinct from q_type then return array['Đáp án không cùng dạng với câu hỏi']; end if;

  select coalesce(array_agg(key order by key), '{}') into expected from private.question_parts
    where question_version_id = version_id
      and kind = case q_type when 'single_choice' then 'option' when 'true_false_group' then 'statement' else 'blank' end;

  if q_type = 'single_choice' then
    is_valid := a ->> 'option' = any (expected);
  elsif q_type = 'true_false_group' then
    is_valid := jsonb_typeof(a -> 'statements') = 'object'
      and (select array_agg(key order by key) = expected and bool_and(jsonb_typeof(value) = 'boolean')
           from jsonb_each(case jsonb_typeof(a -> 'statements') when 'object' then a -> 'statements' else '{}' end));
  elsif q_type = 'fill_blank' then
    is_valid := jsonb_typeof(a -> 'blanks') = 'object'
      and (select array_agg(key order by key) = expected
             and bool_and(jsonb_typeof(value) = 'array' and value <> '[]')
           from jsonb_each(case jsonb_typeof(a -> 'blanks') when 'object' then a -> 'blanks' else '{}' end))
      -- Ô chọn: đáp án phải là một phương án của chính ô đó.
      and not exists (
        select 1 from jsonb_each(case jsonb_typeof(a -> 'blanks') when 'object' then a -> 'blanks' else '{}' end) b,
          jsonb_array_elements_text(case jsonb_typeof(b.value) when 'array' then b.value else '[]' end) accepted
        where exists (select 1 from private.question_parts o
                where o.question_version_id = version_id and o.kind = 'option' and o.parent_key = b.key)
          and not exists (select 1 from private.question_parts o
                where o.question_version_id = version_id and o.kind = 'option' and o.parent_key = b.key and o.key = accepted));
  elsif q_type = 'short_answer' then
    is_valid := jsonb_typeof(a -> 'accepted') = 'array' and a -> 'accepted' <> '[]'
      and not exists (
        select 1 from jsonb_array_elements(case jsonb_typeof(a -> 'accepted') when 'array' then a -> 'accepted' else '[]' end) item
        where jsonb_typeof(item) <> 'string' or btrim(item #>> '{}') = '' or length(item #>> '{}') > 100);
  else
    is_valid := jsonb_typeof(a -> 'value') = 'number' and jsonb_typeof(a -> 'tolerance') = 'number'
      and (a ->> 'tolerance')::numeric >= 0;
  end if;
  if not coalesce(is_valid, false) then return array['Đáp án không khớp với các phần của câu hỏi']; end if;
  return '{}';
end $$;

create or replace function private.answer_problems(version_id uuid) returns text[]
language sql stable set search_path = '' as $$
  select private.answer_shape_problems(version_id, (select answer from private.answer_keys where question_version_id = version_id))
$$;

create function private.validate_proposal() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform private.raise_problems(private.answer_shape_problems(new.question_version_id, new.answer));
  return null;
end $$;
create trigger validate_answer after insert or update of answer on private.answer_proposals
  for each row execute function private.validate_proposal();

-- Đề -------------------------------------------------------------------------------

alter table public.exams
  add column code text unique check (code ~ '^[A-Za-z0-9]+([.-][A-Za-z0-9]+)*$'),
  add column module_id uuid references public.course_modules (id),
  add column position integer not null default 0,
  add column kind text not null default 'exam' check (kind in ('exam', 'practice')),
  add column version integer not null default 1 check (version > 0),
  add column parent_exam_id uuid references public.exams (id) on delete set null,
  add column settings_confirmed_at timestamptz,
  add column settings_confirmed_by uuid;
comment on column public.exams.kind is 'exam: đề thi; practice: bài luyện theo dạng';
comment on column public.exams.parent_exam_id is 'Bài luyện con, gồm các câu đã duyệt của một bài lớn chưa duyệt xong';
create index on public.exams (module_id, position);
create index on public.exams (parent_exam_id);

alter table private.exam_items add column included boolean not null default true;
comment on column private.exam_items.included is 'false: giữ lại để truy nguồn (ví dụ câu in trùng), không đưa vào bài làm';

-- Mọi lý do khiến một đề chưa mở được cho học sinh. question_code null: lỗi của cả đề.
create function private.exam_problems(target_exam uuid) returns table (question_code text, problem text)
language sql stable set search_path = '' as $$
  with items as (
    select q.external_id as code, q.type, q.review_status, q.current_version_id, i.question_version_id as version_id,
           v.sealed_at, s.question_type
    from private.exam_items i
    join private.questions q on q.id = i.question_id
    join private.question_versions v on v.id = i.question_version_id
    join public.exam_sections s on s.id = i.exam_section_id
    where i.exam_id = target_exam and i.included
  )
  select null, 'Phần "' || s.title || '" chưa có câu hỏi' from public.exam_sections s
    where s.exam_id = target_exam and not exists (
      select 1 from private.exam_items i where i.exam_section_id = s.id and i.included)
  union all select null, 'Đề chưa có phần nào'
    where not exists (select 1 from public.exam_sections where exam_id = target_exam)
  union all select null, 'Phần "' || s.title || '" thiếu thang điểm cho câu đúng sai' from public.exam_sections s
    where s.exam_id = target_exam and s.question_type = 'true_false_group'
      and jsonb_array_length(coalesce(s.scoring -> 'true_false_scale', '[]')) = 0
  union all select code, 'Nội dung chưa duyệt' from items where review_status <> 'approved'
  union all select code, 'Đề đang dùng phiên bản cũ của câu' from items where current_version_id is distinct from version_id
  union all select code, 'Phiên bản câu chưa khóa' from items where sealed_at is null
  union all select code, 'Chưa có đáp án được duyệt' from items i where not exists (
    select 1 from private.answer_keys k where k.question_version_id = i.version_id and k.status <> 'missing')
  union all select code, 'Còn cờ kiểm duyệt chưa xử lý' from items i where exists (
    select 1 from private.review_issues r join private.questions q on q.id = r.question_id
    where q.external_id = i.code and r.resolved_at is null)
  union all select code, 'Thiếu ảnh' from items i where exists (
    select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id
    where qm.question_version_id = i.version_id and m.verified_at is null)
  union all select code, 'Dạng câu không khớp với phần' from items where question_type is not null and question_type <> type
  union all select code, 'Dạng câu này chưa làm được trên website' from items
    where type not in ('single_choice', 'true_false_group', 'short_answer')
$$;

-- Đề nháp được chứa câu chưa duyệt; điều kiện chặt chuyển sang lúc phát hành.
create or replace function private.guard_exam_item() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from private.questions q
    join public.exams e on e.id = new.exam_id
    join public.exam_sections s on s.id = new.exam_section_id
    where q.id = new.question_id and q.subject_id = e.subject_id
      and (s.question_type is null or s.question_type = q.type)
  ) then
    raise exception 'Đề chỉ nhận câu đúng môn và đúng dạng của phần' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create or replace function private.guard_exam() returns trigger
language plpgsql set search_path = '' as $$
declare problem record;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Đề mới phải ở trạng thái nháp' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if old.status <> 'draft' then
    if new.mode <> old.mode or new.subject_id <> old.subject_id then
      raise exception 'Đề đã phát hành, không đổi môn hay kiểu đề được' using errcode = 'restrict_violation';
    end if;
    if new.status = 'draft' and exists (select 1 from public.attempts where exam_id = old.id and not is_preview) then
      raise exception 'Đề đã có người làm, không đưa về nháp được' using errcode = 'restrict_violation';
    end if;
  end if;
  if new.status = 'published' and old.status <> 'published' then
    if new.mode = 'generated' then
      if not exists (select 1 from public.exam_sections where exam_id = new.id) or exists (
        select 1 from public.exam_sections s where s.exam_id = new.id
          and not exists (select 1 from private.exam_blueprints b where b.exam_section_id = s.id)) then
        raise exception 'Mỗi phần của đề phải có câu hỏi hoặc ma trận trước khi phát hành' using errcode = 'check_violation';
      end if;
    else
      select * into problem from private.exam_problems(new.id) limit 1;
      if found then
        raise exception 'Chưa phát hành được: %', coalesce(problem.question_code || ': ', '') || problem.problem
          using errcode = 'check_violation';
      end if;
    end if;
  end if;
  return new;
end $$;

-- Đề đã phát hành chỉ đổi được một thứ: chuyển câu sang phiên bản mới của chính câu đó.
-- Bài đang làm và đã nộp không đổi, vì mỗi lượt giữ bản chụp riêng.
create or replace function private.guard_exam_structure() returns trigger
language plpgsql set search_path = '' as $$
declare
  row_data jsonb;
  locked boolean;
begin
  if tg_table_name = 'exam_items' and tg_op = 'UPDATE'
     and to_jsonb(old) - 'question_version_id' = to_jsonb(new) - 'question_version_id' then
    return new;
  end if;
  for row_data in select value from jsonb_array_elements(jsonb_build_array(to_jsonb(old), to_jsonb(new))) loop
    select exists (
      select 1 from public.exams e where e.status <> 'draft' and e.id = coalesce(
        (row_data ->> 'exam_id')::uuid,
        (select s.exam_id from public.exam_sections s where s.id = (row_data ->> 'exam_section_id')::uuid))
    ) into locked;
    if locked then
      raise exception 'Đề đã phát hành, không đổi cấu trúc được' using errcode = 'restrict_violation';
    end if;
  end loop;
  return coalesce(new, old);
end $$;

-- Lượt làm -----------------------------------------------------------------------------

alter table public.attempts
  add column is_preview boolean not null default false,
  add column exam_version integer;
comment on column public.attempts.is_preview is 'Quản trị làm thử, có thể dùng đáp án nháp. Không tính vào thống kê.';

alter table private.attempt_items
  add column section_title text,
  add column scoring jsonb,
  add column answer_key jsonb,
  add column answer_revision integer;
comment on column private.attempt_items.answer_key is 'Đáp án lúc bắt đầu làm. Sửa đáp án sau đó không đổi điểm của lượt này.';

alter table public.responses add column revision integer not null default 1;

create or replace function private.guard_attempt_item() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from private.question_versions v
    where v.id = new.question_version_id and v.sealed_at is not null and (
      exists (select 1 from private.answer_keys k where k.question_version_id = v.id and k.status <> 'missing')
      or exists (select 1 from public.attempts t where t.id = new.attempt_id and t.is_preview))
  ) then
    raise exception 'Lượt làm chỉ nhận câu đã khóa và có đáp án' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- Tài khoản mới tự có hồ sơ và vai trò học sinh ---------------------------------------------

create function app.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, full_name)
    values (new.id, left(coalesce(to_jsonb(new) -> 'raw_user_meta_data' ->> 'full_name', ''), 200)) on conflict do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'student') on conflict do nothing;
  return null;
end $$;
create trigger create_profile after insert on auth.users
  for each row execute function app.create_profile();

-- RLS, trigger chung -------------------------------------------------------------------------

alter table public.course_modules enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_progress enable row level security;
alter table private.lesson_contents enable row level security;
alter table private.lesson_media enable row level security;
alter table private.review_issues enable row level security;
alter table private.answer_proposals enable row level security;
alter table private.answer_key_revisions enable row level security;

do $$
declare name text;
begin
  foreach name in array array['public.course_modules', 'public.lessons', 'private.lesson_contents', 'private.answer_proposals'] loop
    execute format('create trigger set_updated_at before update on %s for each row execute function app.set_updated_at()', name);
  end loop;
  foreach name in array array['public.courses', 'public.lessons', 'private.answer_proposals', 'private.review_issues'] loop
    execute format('create trigger write_audit after insert or update or delete on %s for each row execute function app.write_audit()', name);
  end loop;
end $$;

create or replace function app.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_row jsonb := to_jsonb(old) - 'answer' - 'explanation' - 'updated_at'; -- không chép đáp án, lời giải vào nhật ký
  new_row jsonb := to_jsonb(new) - 'answer' - 'explanation' - 'updated_at';
begin
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes)
  values (auth.uid(), lower(tg_op), tg_table_name, coalesce(new_row, old_row) ->> 'id',
          jsonb_strip_nulls(jsonb_build_object('old', old_row, 'new', new_row)));
  return null;
end $$;
