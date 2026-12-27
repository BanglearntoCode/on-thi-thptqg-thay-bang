-- Đề, bài giao, lượt làm bài, theo dõi học tập, nhật ký.

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id),
  course_id uuid,
  mode text not null check (mode in ('fixed', 'generated')),
  title text not null,
  duration_seconds integer check (duration_seconds > 0), -- null: không giới hạn giờ
  max_attempts integer check (max_attempts > 0),         -- null: không giới hạn lượt
  answer_policy text not null default 'after_submit' check (answer_policy in ('after_submit', 'after_due', 'manual')),
  answers_released_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_by uuid references public.profiles (user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, subject_id),
  foreign key (course_id, subject_id) references public.courses (id, subject_id)
);
create index on public.exams (subject_id, status);
create index on public.exams (course_id, subject_id);
create index on public.exams (created_by);

alter table public.access_rules add foreign key (exam_id) references public.exams (id) on delete cascade;
create index on public.access_rules (exam_id);

create table public.exam_sections (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  position integer not null check (position > 0),
  title text not null,
  question_type text check (question_type in
    ('single_choice', 'true_false_group', 'short_answer', 'numeric', 'fill_blank')), -- null: nhiều dạng
  scoring jsonb not null check (coalesce(
    jsonb_typeof(scoring) = 'object'
    and jsonb_typeof(scoring -> 'points_per_question') = 'number'
    and jsonb_typeof(coalesce(scoring -> 'true_false_scale', '[]')) = 'array', false)),
  unique (id, exam_id),
  unique (exam_id, position)
);
comment on column public.exam_sections.scoring is
  'points_per_question: điểm mỗi câu; true_false_scale: điểm khi đúng 1, 2, 3, 4 ý, ví dụ [0.1, 0.25, 0.5, 1]';

-- exam_id và question_id lặp lại để database chặn một câu xuất hiện hai lần trong đề.
create table private.exam_items (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null,
  exam_section_id uuid not null,
  question_id uuid not null,
  question_version_id uuid not null,
  position integer not null check (position > 0),
  unique (exam_section_id, position),
  unique (exam_id, question_id),
  foreign key (exam_section_id, exam_id) references public.exam_sections (id, exam_id) on delete cascade,
  foreign key (question_version_id, question_id) references private.question_versions (id, question_id)
);
create index on private.exam_items (exam_section_id, exam_id);
create index on private.exam_items (question_version_id, question_id);

create table private.exam_blueprints (
  id uuid primary key default gen_random_uuid(),
  exam_section_id uuid not null references public.exam_sections (id) on delete cascade,
  topic_id uuid not null references public.topics (id),
  type text not null check (type in
    ('single_choice', 'true_false_group', 'short_answer', 'numeric', 'fill_blank')),
  level text check (level in ('nhan_biet', 'thong_hieu', 'van_dung')),
  count integer not null check (count > 0),
  unique nulls not distinct (exam_section_id, topic_id, type, level)
);
create index on private.exam_blueprints (topic_id);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id),
  title text not null,
  opens_at timestamptz not null default now(),
  due_at timestamptz check (due_at > opens_at),
  answers_released_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_by uuid references public.profiles (user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, exam_id)
);
create index on public.assignments (exam_id);
create index on public.assignments (created_by);

create table public.assignment_targets (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
  student_id uuid references public.profiles (user_id) on delete cascade,
  unique nulls not distinct (assignment_id, class_id, student_id),
  check (num_nonnulls(class_id, student_id) = 1)
);
create index on public.assignment_targets (class_id);
create index on public.assignment_targets (student_id);

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (user_id) on delete cascade,
  subject_id uuid not null references public.subjects (id),
  kind text not null check (kind in ('exam', 'practice')),
  exam_id uuid,
  topic_id uuid,
  assignment_id uuid,
  client_id uuid not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz check (expires_at > started_at),
  submitted_at timestamptz,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'expired')),
  score numeric(6, 3) check (score >= 0),
  max_score numeric(6, 3) check (max_score >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, client_id),
  unique (id, student_id),
  foreign key (exam_id, subject_id) references public.exams (id, subject_id),
  foreign key (topic_id, subject_id) references public.topics (id, subject_id),
  foreign key (assignment_id, exam_id) references public.assignments (id, exam_id),
  check ((kind = 'exam') = (exam_id is not null)),
  check (kind = 'practice' or topic_id is null),
  check (assignment_id is null or exam_id is not null),
  check ((status = 'in_progress') = (submitted_at is null)),
  check (status <> 'in_progress' or score is null),
  check (score <= max_score)
);
create index on public.attempts (student_id, created_at desc);
create index on public.attempts (subject_id);
create index on public.attempts (exam_id, subject_id);
create index on public.attempts (topic_id, subject_id);
create index on public.attempts (assignment_id, exam_id);
create index attempts_to_close on public.attempts (expires_at) where status = 'in_progress';
-- Mỗi đề hoặc bài giao chỉ có một lượt đang mở.
create unique index attempts_one_open on public.attempts (student_id, exam_id, assignment_id)
  nulls not distinct where status = 'in_progress' and kind = 'exam';

create table private.attempt_items (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  exam_section_id uuid references public.exam_sections (id),
  question_version_id uuid not null references private.question_versions (id),
  position integer not null check (position > 0),
  part_order jsonb check (jsonb_typeof(part_order) = 'array'), -- thứ tự phương án đã trộn
  unique (attempt_id, position),
  unique (attempt_id, question_version_id),
  unique (id, attempt_id)
);
create index on private.attempt_items (exam_section_id);
create index on private.attempt_items (question_version_id);

create table public.responses (
  attempt_item_id uuid primary key,
  attempt_id uuid not null,
  student_id uuid not null,
  answer jsonb not null check (jsonb_typeof(answer) = 'object' and pg_column_size(answer) <= 8192),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (attempt_item_id, attempt_id) references private.attempt_items (id, attempt_id) on delete cascade,
  foreign key (attempt_id, student_id) references public.attempts (id, student_id) on delete cascade
);
create index on public.responses (attempt_item_id, attempt_id);
create index on public.responses (attempt_id, student_id);

-- Tách khỏi responses: biết câu nào đúng cũng là biết đáp án, nên chỉ hiện khi chính sách của đề cho phép.
create table public.response_grades (
  attempt_item_id uuid primary key,
  attempt_id uuid not null,
  is_correct boolean not null,
  points numeric(6, 3) not null check (points >= 0),
  detail jsonb,
  graded_at timestamptz not null default now(),
  foreign key (attempt_item_id, attempt_id) references private.attempt_items (id, attempt_id) on delete cascade
);
create index on public.response_grades (attempt_item_id, attempt_id);
create index on public.response_grades (attempt_id);

create table public.mistakes (
  student_id uuid not null references public.profiles (user_id) on delete cascade,
  question_id uuid not null,
  subject_id uuid not null,
  wrong_count integer not null default 1 check (wrong_count > 0),
  last_wrong_at timestamptz not null default now(),
  mastered_at timestamptz,
  primary key (student_id, question_id),
  foreign key (question_id, subject_id) references private.questions (id, subject_id) on delete cascade
);
create index on public.mistakes (question_id, subject_id);

create table public.topic_progress (
  student_id uuid not null references public.profiles (user_id) on delete cascade,
  topic_id uuid not null,
  subject_id uuid not null,
  answered integer not null default 0 check (answered >= 0),
  correct integer not null default 0 check (correct between 0 and answered),
  last_activity_at timestamptz not null default now(),
  primary key (student_id, topic_id),
  foreign key (topic_id, subject_id) references public.topics (id, subject_id) on delete cascade
);
create index on public.topic_progress (topic_id, subject_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid, -- không khóa ngoại: nhật ký còn lại khi tài khoản bị xóa
  action text not null,
  target_type text not null,
  target_id text not null,
  changes jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_logs (target_type, target_id);
create index on public.audit_logs (created_at desc);

alter table public.exams enable row level security;
alter table public.exam_sections enable row level security;
alter table private.exam_items enable row level security;
alter table private.exam_blueprints enable row level security;
alter table public.assignments enable row level security;
alter table public.assignment_targets enable row level security;
alter table public.attempts enable row level security;
alter table private.attempt_items enable row level security;
alter table public.responses enable row level security;
alter table public.response_grades enable row level security;
alter table public.mistakes enable row level security;
alter table public.topic_progress enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- Ràng buộc đề -------------------------------------------------------------

create function private.guard_exam_item() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from private.question_versions v
    join private.questions q on q.id = v.question_id
    join private.answer_keys k on k.question_version_id = v.id
    join public.exams e on e.id = new.exam_id
    join public.exam_sections s on s.id = new.exam_section_id
    where v.id = new.question_version_id and q.current_version_id = v.id
      and q.review_status = 'approved' and k.status <> 'missing' and q.subject_id = e.subject_id
      and (s.question_type is null or s.question_type = q.type)
  ) then
    raise exception 'Đề chỉ nhận câu đã duyệt, có đáp án, đúng môn và đúng dạng của phần' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_exam_item before insert or update on private.exam_items
  for each row execute function private.guard_exam_item();

create function private.guard_attempt_item() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from private.question_versions v join private.answer_keys k on k.question_version_id = v.id
    where v.id = new.question_version_id and v.sealed_at is not null and k.status <> 'missing'
  ) then
    raise exception 'Lượt làm chỉ nhận câu đã khóa và có đáp án' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_attempt_item before insert or update on private.attempt_items
  for each row execute function private.guard_attempt_item();

-- Đáp án của câu đang nằm trong đề hoặc bài làm: sửa được, bỏ thì không.
create function private.guard_used_answer() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (tg_op = 'DELETE' or new.status = 'missing' or new.question_version_id <> old.question_version_id) and (
    exists (select 1 from private.exam_items where question_version_id = old.question_version_id)
    or exists (select 1 from private.attempt_items where question_version_id = old.question_version_id)
  ) then
    raise exception 'Câu đang được dùng trong đề hoặc bài làm, không bỏ đáp án được' using errcode = 'restrict_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_used_answer before update or delete on private.answer_keys
  for each row execute function private.guard_used_answer();

-- Đề đã phát hành thì cấu trúc không đổi.
create function private.guard_exam_structure() returns trigger
language plpgsql set search_path = '' as $$
declare
  row_data jsonb;
  locked boolean;
begin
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
create trigger guard_structure before insert or update or delete on public.exam_sections
  for each row execute function private.guard_exam_structure();
create trigger guard_structure before insert or update or delete on private.exam_items
  for each row execute function private.guard_exam_structure();
create trigger guard_structure before insert or update or delete on private.exam_blueprints
  for each row execute function private.guard_exam_structure();

create function private.guard_exam() returns trigger
language plpgsql set search_path = '' as $$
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
    if new.status = 'draft' and exists (select 1 from public.attempts where exam_id = old.id) then
      raise exception 'Đề đã có người làm, không đưa về nháp được' using errcode = 'restrict_violation';
    end if;
  end if;
  if new.status = 'published' and old.status <> 'published' and (
    not exists (select 1 from public.exam_sections where exam_id = new.id)
    or exists (
      select 1 from public.exam_sections s where s.exam_id = new.id and case new.mode
        when 'fixed' then not exists (select 1 from private.exam_items i where i.exam_section_id = s.id)
        else not exists (select 1 from private.exam_blueprints b where b.exam_section_id = s.id) end)
  ) then
    raise exception 'Mỗi phần của đề phải có câu hỏi hoặc ma trận trước khi phát hành' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_exam before insert or update on public.exams
  for each row execute function private.guard_exam();

-- Giờ thi do máy chủ giữ ----------------------------------------------------

create function private.guard_attempt() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.started_at <> old.started_at or new.student_id <> old.student_id or new.exam_id is distinct from old.exam_id then
    raise exception 'Không đổi giờ bắt đầu, học sinh hay đề của lượt làm' using errcode = 'restrict_violation';
  end if;
  if old.status <> 'in_progress' and new.status <> old.status then
    raise exception 'Lượt làm đã kết thúc, không mở lại được' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard_attempt before update on public.attempts
  for each row execute function private.guard_attempt();

create function private.guard_response() returns trigger
language plpgsql set search_path = '' as $$
declare attempt record;
begin
  -- Khóa dòng để lưu câu và nộp bài không chen nhau.
  select status, expires_at into strict attempt from public.attempts where id = new.attempt_id for share;
  if attempt.status <> 'in_progress' or clock_timestamp() > attempt.expires_at then
    raise exception 'Đã hết giờ hoặc đã nộp bài' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_response before insert or update on public.responses
  for each row execute function private.guard_response();

-- Nhật ký -------------------------------------------------------------------

create trigger append_only before update or delete on public.audit_logs
  for each row execute function app.reject_change();
create trigger append_only_truncate before truncate on public.audit_logs
  for each statement execute function app.reject_change();
revoke update, delete on public.audit_logs from service_role;

create function app.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_row jsonb := to_jsonb(old) - 'answer' - 'updated_at'; -- không chép đáp án vào nhật ký
  new_row jsonb := to_jsonb(new) - 'answer' - 'updated_at';
begin
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes)
  values (auth.uid(), lower(tg_op), tg_table_name, coalesce(new_row, old_row) ->> 'id',
          jsonb_strip_nulls(jsonb_build_object('old', old_row, 'new', new_row)));
  return null;
end $$;

do $$
declare name text;
begin
  foreach name in array array['public.user_roles', 'public.class_teachers', 'public.class_students',
    'public.access_rules', 'public.exams', 'public.assignments', 'private.answer_keys'] loop
    execute format('create trigger write_audit after insert or update or delete on %s
      for each row execute function app.write_audit()', name);
  end loop;
  for name in select format('%I.%I', table_schema, table_name) from information_schema.columns
    where column_name = 'updated_at' and table_schema in ('public', 'private') loop
    execute format('create trigger set_updated_at before update on %s
      for each row execute function app.set_updated_at()', name);
  end loop;
end $$;
