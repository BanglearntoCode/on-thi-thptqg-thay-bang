-- Ngân hàng câu hỏi. Câu hỏi, đáp án và lời giải ở các bảng riêng.
-- Phiên bản đã khóa (sealed_at) không sửa được nữa; sửa nội dung là tạo phiên bản mới.

create table private.source_documents (
  id uuid primary key default gen_random_uuid(),
  external_id text not null unique check (external_id ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'),
  subject_id uuid not null references public.subjects (id),
  title text not null,
  file_name text not null,
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  page_count integer not null check (page_count > 0),
  storage_path text unique,
  academic_year text check (academic_year ~ '^\d{4}-\d{4}$'),
  publisher text,
  received_on date,
  answer_availability text not null default 'unknown'
    check (answer_availability in ('in_document', 'separate_document', 'none', 'unknown')),
  answer_document_id uuid references private.source_documents (id),
  rights_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on private.source_documents (subject_id);
create index on private.source_documents (answer_document_id);

create table private.media_assets (
  id uuid primary key default gen_random_uuid(),
  external_id text not null unique check (external_id ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'),
  subject_id uuid not null references public.subjects (id),
  kind text not null check (kind in
    ('image', 'graph', 'diagram', 'map', 'table_image', 'chemical_structure', 'audio')),
  file_name text not null,
  mime_type text not null check (mime_type ~ '^(image|audio)/[a-z0-9.+-]+$'),
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text unique,
  width integer check (width > 0),
  height integer check (height > 0),
  alt_text text,
  source_document_id uuid not null references private.source_documents (id),
  page_start integer not null check (page_start > 0),
  page_end integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (page_end >= page_start)
);
create index on private.media_assets (subject_id);
create index on private.media_assets (source_document_id);

create table private.question_groups (
  id uuid primary key default gen_random_uuid(),
  external_id text not null unique check (external_id ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'),
  subject_id uuid not null references public.subjects (id),
  kind text not null check (kind in ('reading', 'cloze_passage', 'shared_context')),
  source_document_id uuid not null references private.source_documents (id),
  page_start integer not null check (page_start > 0),
  page_end integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, subject_id),
  check (page_end >= page_start)
);
create index on private.question_groups (subject_id);
create index on private.question_groups (source_document_id);

-- Bài đọc cũng có phiên bản: sửa bài đọc không được làm đổi bài đã nộp.
create table private.question_group_versions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references private.question_groups (id) on delete cascade,
  version integer not null check (version > 0),
  instruction jsonb check (app.is_content(instruction)),
  stimulus jsonb not null check (app.is_content(stimulus)),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  sealed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (group_id, version)
);

create table private.questions (
  id uuid primary key default gen_random_uuid(),
  external_id text not null unique check (external_id ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'),
  subject_id uuid not null references public.subjects (id),
  type text not null check (type in
    ('single_choice', 'true_false_group', 'short_answer', 'numeric', 'fill_blank')),
  group_id uuid,
  group_position integer check (group_position > 0),
  grade smallint check (grade in (10, 11, 12)),
  level text check (level in ('nhan_biet', 'thong_hieu', 'van_dung')),
  classified_by text check (classified_by in ('source', 'tool', 'teacher')),
  review_status text not null default 'extracted'
    check (review_status in ('extracted', 'normalized', 'needs_review', 'approved', 'rejected')),
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, subject_id),
  unique (group_id, group_position),
  check ((group_id is null) = (group_position is null)),
  foreign key (group_id, subject_id) references private.question_groups (id, subject_id)
);
create index on private.questions (subject_id, type, review_status);
create index on private.questions (group_id, subject_id);

create table private.question_versions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references private.questions (id) on delete cascade,
  version integer not null check (version > 0),
  group_version_id uuid references private.question_group_versions (id),
  stem jsonb not null check (app.is_content(stem)),
  answer_input jsonb check (jsonb_typeof(answer_input) = 'object'),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  search_text text not null default '',
  sealed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (question_id, version),
  unique (id, question_id)
);
comment on column private.question_versions.search_text is 'Văn bản đã chuẩn hóa, dùng tìm câu gần trùng';
create index on private.question_versions (group_version_id);
create index on private.question_versions (content_hash);
create index question_versions_search on private.question_versions using gin (search_text extensions.gin_trgm_ops);

alter table private.questions
  add foreign key (current_version_id, id) references private.question_versions (id, question_id)
  deferrable initially deferred;
create index on private.questions (current_version_id, id);

create table private.question_parts (
  id uuid primary key default gen_random_uuid(),
  question_version_id uuid not null references private.question_versions (id) on delete cascade,
  kind text not null check (kind in ('option', 'statement', 'blank')),
  key text not null check (key ~ '^[A-Za-z0-9]{1,8}$'),
  parent_key text, -- mã ô trống, khi phương án thuộc về một ô
  content jsonb check (app.is_content(content)),
  position integer not null check (position > 0),
  unique nulls not distinct (question_version_id, kind, parent_key, key),
  unique nulls not distinct (question_version_id, kind, parent_key, position),
  check ((kind = 'blank') = (content is null)),
  check (parent_key is null or kind = 'option')
);

create table private.question_media (
  question_version_id uuid not null references private.question_versions (id) on delete cascade,
  media_id uuid not null references private.media_assets (id),
  primary key (question_version_id, media_id)
);
create index on private.question_media (media_id);

create table private.question_group_media (
  group_version_id uuid not null references private.question_group_versions (id) on delete cascade,
  media_id uuid not null references private.media_assets (id),
  primary key (group_version_id, media_id)
);
create index on private.question_group_media (media_id);

create table private.answer_keys (
  id uuid primary key default gen_random_uuid(),
  question_version_id uuid not null unique references private.question_versions (id) on delete cascade,
  status text not null check (status in ('from_source', 'teacher_confirmed', 'missing')),
  answer jsonb check (jsonb_typeof(answer) = 'object'),
  source_document_id uuid references private.source_documents (id),
  page_start integer check (page_start > 0),
  page_end integer check (page_end >= page_start),
  confirmed_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'missing') = (answer is null)),
  check (status <> 'from_source' or num_nonnulls(source_document_id, page_start, page_end) = 3),
  check (status <> 'teacher_confirmed' or confirmed_by is not null)
);
create index on private.answer_keys (source_document_id);

create table private.solutions (
  id uuid primary key default gen_random_uuid(),
  question_version_id uuid not null references private.question_versions (id) on delete cascade,
  origin text not null check (origin in ('source', 'teacher')),
  content jsonb not null check (app.is_content(content)),
  source_document_id uuid references private.source_documents (id),
  page_start integer check (page_start > 0),
  page_end integer check (page_end >= page_start),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (question_version_id, origin),
  check (origin <> 'source' or num_nonnulls(source_document_id, page_start, page_end) = 3)
);
create index on private.solutions (source_document_id);

create table private.question_sources (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references private.questions (id) on delete cascade,
  source_document_id uuid not null references private.source_documents (id),
  page_start integer not null check (page_start > 0),
  page_end integer not null,
  label text,
  bbox numeric[] check (array_length(bbox, 1) = 4),
  unique nulls not distinct (question_id, source_document_id, page_start, label),
  check (page_end >= page_start)
);
create index on private.question_sources (source_document_id);

create table private.question_topics (
  question_id uuid not null,
  topic_id uuid not null,
  subject_id uuid not null,
  is_primary boolean not null default false,
  primary key (question_id, topic_id),
  foreign key (question_id, subject_id) references private.questions (id, subject_id) on delete cascade,
  foreign key (topic_id, subject_id) references public.topics (id, subject_id)
);
create unique index question_topics_one_primary on private.question_topics (question_id) where is_primary;
create index on private.question_topics (question_id, subject_id);
create index on private.question_topics (topic_id, subject_id);

create table private.duplicate_candidates (
  question_id uuid not null references private.questions (id) on delete cascade,
  other_question_id uuid not null references private.questions (id) on delete cascade,
  score numeric(4, 3) not null check (score between 0 and 1),
  decision text not null default 'pending' check (decision in ('pending', 'duplicate', 'distinct')),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (question_id, other_question_id),
  check (question_id < other_question_id) -- mỗi cặp chỉ có một dòng
);
create index on private.duplicate_candidates (other_question_id);

create table private.review_events (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references private.questions (id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_id uuid, -- không khóa ngoại: lịch sử còn lại khi tài khoản bị xóa
  created_at timestamptz not null default now()
);
create index on private.review_events (question_id, created_at);

create table private.import_batches (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id),
  mode text not null check (mode in ('dry_run', 'apply')),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  summary jsonb not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on private.import_batches (subject_id);

create table private.import_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references private.import_batches (id) on delete cascade,
  external_id text not null,
  action text not null check (action in ('insert', 'update', 'skip', 'error')),
  message text,
  unique (batch_id, external_id)
);

create table private.activation_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  class_id uuid not null references public.classes (id) on delete cascade,
  expires_at timestamptz not null,
  used_by uuid references public.profiles (user_id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  check (used_by is null or used_at is not null)
);
create index on private.activation_codes (class_id);
create index on private.activation_codes (used_by);

do $$
declare name text;
begin
  for name in select tablename from pg_catalog.pg_tables where schemaname = 'private' loop
    execute format('alter table private.%I enable row level security', name);
  end loop;
end $$;

-- Kiểm tra cấu trúc -------------------------------------------------------

create function private.media_ids(content jsonb) returns setof text
language sql immutable set search_path = '' as $$
  select block ->> 'media_id' from jsonb_array_elements(content) as block where block ->> 'kind' = 'media'
$$;

create function private.structure_problems(version_id uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  q record;
  problems text[] := '{}';
  part_kinds text[];
  top_options integer;
begin
  select questions.type, questions.group_id, versions.group_version_id, versions.stem into strict q
    from private.question_versions versions join private.questions on questions.id = versions.question_id
    where versions.id = version_id;
  select coalesce(array_agg(distinct kind order by kind), '{}'),
         count(*) filter (where kind = 'option' and parent_key is null)
    into part_kinds, top_options
    from private.question_parts where question_version_id = version_id;

  if q.type = 'single_choice' and (part_kinds <> '{option}' or top_options < 2
      or exists (select 1 from private.question_parts where question_version_id = version_id and parent_key is not null)) then
    problems := problems || 'Câu một đáp án cần ít nhất hai phương án và không có phần khác'::text;
  elsif q.type = 'true_false_group' and part_kinds <> '{statement}' then
    problems := problems || 'Câu đúng sai cần ít nhất một ý và không có phần khác'::text;
  elsif q.type in ('short_answer', 'numeric') and part_kinds <> '{}' then
    problems := problems || 'Câu trả lời ngắn và câu hỏi số không có phương án'::text;
  elsif q.type = 'fill_blank' and (not 'blank' = any (part_kinds) or 'statement' = any (part_kinds)
      or exists (
        select 1 from private.question_parts o
        where o.question_version_id = version_id and o.kind = 'option' and not exists (
          select 1 from private.question_parts b
          where b.question_version_id = version_id and b.kind = 'blank' and b.key = o.parent_key))) then
    problems := problems || 'Câu điền khuyết cần ô trống, và mọi phương án phải thuộc một ô'::text;
  end if;

  if (q.group_id is null) <> (q.group_version_id is null) or (q.group_id is not null and not exists (
      select 1 from private.question_group_versions g
      where g.id = q.group_version_id and g.group_id = q.group_id and g.sealed_at is not null)) then
    problems := problems || 'Phiên bản dữ kiện chung không khớp với nhóm câu, hoặc chưa khóa'::text;
  end if;

  if exists (
    select private.media_ids(q.stem)
    union select private.media_ids(p.content) from private.question_parts p
      where p.question_version_id = version_id and p.content is not null
    except select m.external_id from private.question_media qm join private.media_assets m on m.id = qm.media_id
      where qm.question_version_id = version_id
  ) then
    problems := problems || 'Nội dung nhắc tới media chưa được gắn vào câu'::text;
  end if;
  return problems;
end $$;

create function private.answer_problems(version_id uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  q_type text;
  a jsonb;
  is_valid boolean;
  expected text[];
begin
  select q.type, k.answer into strict q_type, a
    from private.question_versions v
    join private.questions q on q.id = v.question_id
    left join private.answer_keys k on k.question_version_id = v.id
    where v.id = version_id;
  if a is null then return '{}'; end if; -- thiếu đáp án không phải lỗi, chỉ không được đưa vào đề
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
    is_valid := jsonb_typeof(a -> 'accepted') = 'array' and a -> 'accepted' <> '[]';
  else
    is_valid := jsonb_typeof(a -> 'value') = 'number' and jsonb_typeof(a -> 'tolerance') = 'number'
      and (a ->> 'tolerance')::numeric >= 0;
  end if;
  if not coalesce(is_valid, false) then return array['Đáp án không khớp với các phần của câu hỏi']; end if;
  return '{}';
end $$;

create function private.raise_problems(problems text[]) returns void
language plpgsql set search_path = '' as $$
begin
  if cardinality(problems) > 0 then
    raise exception '%', array_to_string(problems, '; ') using errcode = 'check_violation';
  end if;
end $$;

-- Khóa phiên bản ----------------------------------------------------------

create function private.guard_sealed_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.sealed_at is not null then
    raise exception 'Phiên bản đã khóa, hãy tạo phiên bản mới' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard_sealed before update on private.question_versions
  for each row execute function private.guard_sealed_row();
create trigger guard_sealed before update on private.question_group_versions
  for each row execute function private.guard_sealed_row();

-- Phần, media của phiên bản đã khóa cũng không đổi được. Khi xóa cả câu thì dòng cha đã mất nên được phép.
create function private.guard_sealed_child() returns trigger
language plpgsql set search_path = '' as $$
declare
  parent_ids uuid[] := '{}';
  sealed boolean;
begin
  if tg_op <> 'INSERT' then parent_ids := parent_ids || (to_jsonb(old) ->> tg_argv[1])::uuid; end if;
  if tg_op <> 'DELETE' then parent_ids := parent_ids || (to_jsonb(new) ->> tg_argv[1])::uuid; end if;
  execute format('select exists (select 1 from private.%I where id = any ($1) and sealed_at is not null)', tg_argv[0])
    into sealed using parent_ids;
  if sealed then
    raise exception 'Phiên bản đã khóa, hãy tạo phiên bản mới' using errcode = 'restrict_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_sealed before insert or update or delete on private.question_parts
  for each row execute function private.guard_sealed_child('question_versions', 'question_version_id');
create trigger guard_sealed before insert or update or delete on private.question_media
  for each row execute function private.guard_sealed_child('question_versions', 'question_version_id');
create trigger guard_sealed before insert or update or delete on private.question_group_media
  for each row execute function private.guard_sealed_child('question_group_versions', 'group_version_id');

create function private.validate_sealed_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform private.raise_problems(private.structure_problems(new.id) || private.answer_problems(new.id));
  return null;
end $$;
create trigger validate_sealed after insert or update on private.question_versions
  for each row when (new.sealed_at is not null) execute function private.validate_sealed_version();

create function private.validate_answer_key() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from private.question_versions where id = new.question_version_id and sealed_at is not null) then
    perform private.raise_problems(private.answer_problems(new.question_version_id));
  end if;
  return null;
end $$;
create trigger validate_answer after insert or update on private.answer_keys
  for each row execute function private.validate_answer_key();

-- Kiểm duyệt ---------------------------------------------------------------

create function private.guard_question() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.external_id <> old.external_id or new.subject_id <> old.subject_id or new.type <> old.type then
      raise exception 'Không đổi mã, môn hay dạng của câu đã import' using errcode = 'restrict_violation';
    end if;
    if old.review_status = 'approved' and new.review_status = 'approved'
       and (new.current_version_id is distinct from old.current_version_id
            or new.group_id is distinct from old.group_id) then
      raise exception 'Nội dung mới phải được duyệt lại' using errcode = 'check_violation';
    end if;
  end if;
  if new.review_status = 'approved' and (tg_op = 'INSERT' or old.review_status <> 'approved') then
    if not exists (select 1 from private.question_versions v
                   where v.id = new.current_version_id and v.question_id = new.id and v.sealed_at is not null) then
      raise exception 'Chỉ duyệt được câu có phiên bản đã khóa' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from private.question_sources where question_id = new.id)
       or exists (select 1 from private.question_sources s join private.source_documents d on d.id = s.source_document_id
                  where s.question_id = new.id and s.page_end > d.page_count) then
      raise exception 'Câu chưa có nguồn, hoặc số trang vượt quá tài liệu' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger guard_question before insert or update on private.questions
  for each row execute function private.guard_question();

create function private.log_review() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into private.review_events (question_id, to_status, actor_id) values (new.id, new.review_status, auth.uid());
  elsif new.review_status <> old.review_status then
    insert into private.review_events (question_id, from_status, to_status, actor_id)
      values (new.id, old.review_status, new.review_status, auth.uid());
  end if;
  return null;
end $$;
create trigger log_review after insert or update on private.questions
  for each row execute function private.log_review();
