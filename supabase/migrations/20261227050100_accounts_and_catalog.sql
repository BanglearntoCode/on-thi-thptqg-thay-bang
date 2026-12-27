-- Tài khoản, lớp, danh mục môn, khóa, chuyên đề, quyền học.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (length(full_name) <= 200),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  role text not null check (role in ('student', 'teacher', 'admin')),
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create table public.academic_years (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^\d{4}-\d{4}$'),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on > starts_on)
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z]+(-[a-z]+)*$'),
  name text not null unique,
  status text not null check (status in ('coming_soon', 'active', 'hidden')),
  position integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.subjects is 'Sinh từ public/assets/js/config/subjects.js bằng npm run seed:build. Không sửa tay.';

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id),
  academic_year_id uuid references public.academic_years (id),
  code text not null unique check (code ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'),
  title text not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, subject_id)
);
create index on public.courses (subject_id);
create index on public.courses (academic_year_id);

-- Cây chương và chuyên đề. Khóa ngoại kép giữ cha và con luôn cùng môn.
create table public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id),
  parent_id uuid,
  code text not null check (code ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'),
  title text not null,
  grade smallint check (grade in (10, 11, 12)),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, subject_id),
  unique (subject_id, code),
  foreign key (parent_id, subject_id) references public.topics (id, subject_id)
);
create index on public.topics (parent_id, subject_id);

create function app.reject_topic_cycle() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    with recursive ancestors as (
      select t.id, t.parent_id from public.topics t where t.id = new.parent_id
      union
      select t.id, t.parent_id from public.topics t join ancestors a on t.id = a.parent_id
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'Chuyên đề không thể nằm trong chính nó' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create trigger topics_no_cycle after insert or update of parent_id on public.topics
  for each row when (new.parent_id is not null) execute function app.reject_topic_cycle();

create table public.course_topics (
  course_id uuid not null,
  topic_id uuid not null,
  subject_id uuid not null,
  position integer not null default 0,
  primary key (course_id, topic_id),
  foreign key (course_id, subject_id) references public.courses (id, subject_id) on delete cascade,
  foreign key (topic_id, subject_id) references public.topics (id, subject_id) on delete cascade
);
create index on public.course_topics (course_id, subject_id);
create index on public.course_topics (topic_id, subject_id);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id),
  name text not null,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (academic_year_id, name)
);

create table public.class_teachers (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  teacher_id uuid not null references public.profiles (user_id) on delete cascade,
  subject_id uuid not null references public.subjects (id),
  can_grade boolean not null default false,
  can_assign boolean not null default false,
  created_at timestamptz not null default now(),
  unique (class_id, teacher_id, subject_id)
);
create index on public.class_teachers (teacher_id, subject_id);
create index on public.class_teachers (subject_id);

create table public.class_students (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (user_id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz check (left_at >= joined_at)
);
create unique index class_students_current on public.class_students (class_id, student_id) where left_at is null;
create index on public.class_students (class_id);
create index on public.class_students (student_id);

-- Một quy tắc: một đối tượng (lớp hoặc học sinh) và một phạm vi (môn, khóa, chuyên đề hoặc đề).
create table public.access_rules (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes (id) on delete cascade,
  student_id uuid references public.profiles (user_id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete cascade,
  course_id uuid references public.courses (id) on delete cascade,
  topic_id uuid references public.topics (id) on delete cascade,
  exam_id uuid, -- khóa ngoại thêm ở migration tạo bảng exams
  starts_at timestamptz not null default now(),
  expires_at timestamptz check (expires_at > starts_at),
  created_at timestamptz not null default now(),
  check (num_nonnulls(class_id, student_id) = 1),
  check (num_nonnulls(subject_id, course_id, topic_id, exam_id) = 1)
);
create index on public.access_rules (class_id);
create index on public.access_rules (student_id);
create index on public.access_rules (subject_id);
create index on public.access_rules (course_id);
create index on public.access_rules (topic_id);

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.academic_years enable row level security;
alter table public.subjects enable row level security;
alter table public.courses enable row level security;
alter table public.topics enable row level security;
alter table public.course_topics enable row level security;
alter table public.classes enable row level security;
alter table public.class_teachers enable row level security;
alter table public.class_students enable row level security;
alter table public.access_rules enable row level security;
