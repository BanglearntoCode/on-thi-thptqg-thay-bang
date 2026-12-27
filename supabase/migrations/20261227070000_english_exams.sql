-- Luyện đề Tiếng Anh THPT: bảng dữ liệu
-- Mọi bảng nằm trong schema private. Trình duyệt chỉ đi qua các hàm public.thpt_*.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.thpt_settings (
  key text primary key,
  value jsonb not null
);
insert into private.thpt_settings values ('open_access', 'false');  -- true: ai đăng nhập cũng làm được đề

-- Thành viên. Nếu dự án đã có bảng tài khoản, sửa 2 hàm thpt_is_staff và thpt_can_access thay vì dùng bảng này.
create table private.thpt_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'student' check (role in ('student','teacher','admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table private.thpt_exams (
  id text primary key,                       -- TA26-01
  sort integer not null unique,
  title text not null,
  school text not null,
  province text not null,
  round text not null default '',
  school_year text not null,
  duration_minutes integer not null check (duration_minutes between 5 and 240),
  question_count integer not null,
  points_per_question numeric(6,4) not null,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  version integer not null default 1,
  source_files text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table private.thpt_passages (
  id text primary key,                       -- TA26-01-P1
  exam_id text not null references private.thpt_exams(id) on delete cascade,
  position integer not null,
  genre text not null,                       -- advertisement, leaflet, announcement, article, news, guide, passage
  title text not null default '',
  blocks jsonb not null,                     -- [{type, html, p?}], chỗ trống viết {{7}}
  word_count integer not null,
  unique (exam_id, position)
);

-- Bản dịch có thể làm lộ đáp án nên tách riêng, chỉ trả về sau khi nộp.
create table private.thpt_passage_translations (
  passage_id text primary key references private.thpt_passages(id) on delete cascade,
  paragraphs jsonb not null                  -- ["<html>", ...]
);

create table private.thpt_sections (
  id text primary key,                       -- TA26-01-S1
  exam_id text not null references private.thpt_exams(id) on delete cascade,
  position integer not null,
  type text not null check (type in ('cloze_word','cloze_sentence','arrangement','reading')),
  instruction text not null,
  passage_id text references private.thpt_passages(id),
  first_no integer not null,
  last_no integer not null,
  unique (exam_id, position),
  check ((type = 'arrangement') = (passage_id is null))
);

create table private.thpt_skills (
  id text primary key,
  type text not null check (type in ('cloze_word','cloze_sentence','arrangement','reading')),
  name_vi text not null,
  sort integer not null
);
insert into private.thpt_skills (id, type, name_vi, sort) values
  ('cloze_word','cloze_word','Điền từ, cụm từ vào thông báo, quảng cáo, tờ rơi',1),
  ('cloze_sentence','cloze_sentence','Điền mệnh đề, câu vào đoạn văn',2),
  ('arrange_dialogue','arrangement','Sắp xếp hội thoại',3),
  ('arrange_letter','arrangement','Sắp xếp thư, email',4),
  ('arrange_paragraph','arrangement','Sắp xếp đoạn văn',5),
  ('synonym','reading','Từ đồng nghĩa',6),
  ('opposite','reading','Từ trái nghĩa',7),
  ('reference','reading','Từ quy chiếu',8),
  ('paraphrase','reading','Diễn đạt lại câu gạch chân',9),
  ('sentence_insertion','reading','Chèn câu vào đoạn',10),
  ('paragraph_location','reading','Tìm đoạn chứa thông tin',11),
  ('summary_paragraph','reading','Tóm tắt đoạn, mục đích của đoạn',12),
  ('main_idea','reading','Ý chính, tiêu đề, tóm tắt cả bài',13),
  ('detail','reading','Chi tiết trong bài',14),
  ('not_mentioned','reading','Thông tin KHÔNG được nhắc tới',15),
  ('true_false','reading','Phát biểu đúng theo bài',16),
  ('inference','reading','Suy luận',17);

create table private.thpt_questions (
  id text primary key,                       -- TA26-01-Q01
  exam_id text not null references private.thpt_exams(id) on delete cascade,
  section_id text not null references private.thpt_sections(id) on delete cascade,
  number integer not null check (number > 0),
  skill text not null references private.thpt_skills(id),
  stem_html text not null default '',        -- rỗng với câu điền ô trống và câu sắp xếp
  arrange jsonb,                             -- câu sắp xếp: {intro, items:[{id, html}], outro}
  options jsonb not null check (jsonb_array_length(options) = 4),  -- [{id:"A", html}]
  unique (exam_id, number)
);
create index thpt_questions_skill on private.thpt_questions (skill);
create index thpt_questions_section on private.thpt_questions (section_id);

create table private.thpt_answers (
  question_id text primary key references private.thpt_questions(id) on delete cascade,
  correct text not null check (correct in ('A','B','C','D')),
  explanation jsonb not null default '[]',   -- ["<html>", ...]
  stem_vi text not null default '',          -- bản dịch câu hỏi và phương án, nếu file có
  key_source text not null check (key_source in ('file','de_xuat')),          -- de_xuat: file không có đáp án
  explanation_source text not null check (explanation_source in ('file','bien_soan','khong_co')),
  review_status text not null default 'ok' check (review_status in ('ok','can_duyet')),
  review_note text not null default '',
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz
);

create table private.thpt_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null,                   -- tạo một lần cho mỗi lượt làm, chống tạo trùng
  mode text not null check (mode in ('exam','practice')),
  exam_id text references private.thpt_exams(id),
  exam_version integer,
  question_ids text[] not null,
  answer_key jsonb not null,                 -- chụp lại lúc bắt đầu; sửa đáp án sau này không đổi điểm cũ
  points_per_question numeric(6,4) not null,
  started_at timestamptz not null default now(),
  deadline_at timestamptz,                   -- null: luyện tập không giới hạn giờ
  submitted_at timestamptz,
  correct_count integer,
  score numeric(5,2),
  unique (user_id, client_id),
  check ((mode = 'exam') = (exam_id is not null))
);
create index thpt_attempts_user on private.thpt_attempts (user_id, started_at desc);
create unique index thpt_one_open_exam on private.thpt_attempts (user_id, exam_id) where submitted_at is null and mode = 'exam';

create table private.thpt_attempt_answers (
  attempt_id uuid not null references private.thpt_attempts(id) on delete cascade,
  question_id text not null references private.thpt_questions(id),
  choice text check (choice in ('A','B','C','D')),
  flagged boolean not null default false,
  is_correct boolean,
  updated_at timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

-- Lớp bảo vệ thứ hai: bật RLS và không tạo policy nào.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'private' and tablename like 'thpt\_%' loop
    execute format('alter table private.%I enable row level security', t);
    execute format('revoke all on private.%I from public, anon, authenticated', t);
  end loop;
end $$;
