-- Bài lý thuyết của kho thpt_* chuyển từ ảnh sang chữ: thay nội dung theo mã bài, giữ bản cũ để hoàn tác.
-- Không đụng câu hỏi, đáp án, bài làm hay trạng thái mở của chuyên đề.

create table private.thpt_lesson_versions (
  id bigint generated always as identity primary key,
  batch text not null,
  lesson_id text not null,
  -- null nghĩa là bài được thêm mới trong đợt này.
  title text,
  pages jsonb,
  replaced_at timestamptz not null default now(),
  undone_at timestamptz
);
comment on table private.thpt_lesson_versions is 'Nội dung bài lý thuyết trước mỗi đợt thay, để hoàn tác';
create index on private.thpt_lesson_versions (batch, id);
create index on private.thpt_lesson_versions (lesson_id);
alter table private.thpt_lesson_versions enable row level security;
revoke all on private.thpt_lesson_versions from public, anon, authenticated;

-- p_lessons: [{id, exam_id, position, title, pages}]. Trả về {insert, update, skip}. Chạy lại không đổi gì.
create function public.thpt_import_lessons(p_batch text, p_lessons jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l record; old private.thpt_lessons; added int := 0; changed int := 0; same int := 0;
begin
  if coalesce(p_batch, '') = '' then raise exception 'Cần tên đợt để hoàn tác được'; end if;
  for l in select * from jsonb_to_recordset(p_lessons) as x(id text, exam_id text, position int, title text, pages jsonb) loop
    if coalesce(l.title, '') = '' or jsonb_typeof(l.pages) is distinct from 'array' or jsonb_array_length(l.pages) = 0 then raise exception 'Bài % thiếu tên hoặc nội dung', l.id; end if;
    if not exists (select 1 from private.thpt_exams e where e.id = l.exam_id) then raise exception 'Bài % thuộc chuyên đề chưa có: %', l.id, l.exam_id; end if;
    select * into old from private.thpt_lessons x where x.id = l.id;
    if not found then
      added := added + 1;
      if p_apply then
        insert into private.thpt_lessons (id, exam_id, position, title, pages) values (l.id, l.exam_id, l.position, l.title, l.pages);
        insert into private.thpt_lesson_versions (batch, lesson_id) values (p_batch, l.id);
      end if;
    elsif old.exam_id <> l.exam_id then raise exception 'Bài % đang thuộc chuyên đề khác: %', l.id, old.exam_id;
    elsif (old.title, old.pages) is not distinct from (l.title, l.pages) then same := same + 1;
    else
      changed := changed + 1;
      if p_apply then
        insert into private.thpt_lesson_versions (batch, lesson_id, title, pages) values (p_batch, l.id, old.title, old.pages);
        update private.thpt_lessons set title = l.title, pages = l.pages where id = l.id;
      end if;
    end if;
  end loop;
  return jsonb_build_object('insert', added, 'update', changed, 'skip', same);
end $$;

-- Hoàn tác một đợt: trả nội dung cũ; bài thêm mới thì gỡ, trừ bài đã có học sinh đánh dấu đã đọc. Trả về số bài đã trả lại.
create function private.undo_lessons(p_batch text) returns integer
language plpgsql set search_path = '' as $$
declare v private.thpt_lesson_versions; done int := 0;
begin
  for v in select * from private.thpt_lesson_versions x where x.batch = p_batch and x.undone_at is null order by x.id desc loop
    if v.pages is null then
      delete from private.thpt_lessons l where l.id = v.lesson_id and not exists (select 1 from private.thpt_lesson_reads r where r.lesson_id = l.id);
      continue when not found;
    else update private.thpt_lessons set title = v.title, pages = v.pages where id = v.lesson_id;
    end if;
    update private.thpt_lesson_versions set undone_at = now() where id = v.id;
    done := done + 1;
  end loop;
  return done;
end $$;

revoke all on function public.thpt_import_lessons(text, jsonb, boolean), private.undo_lessons(text) from public, anon, authenticated;
grant execute on function public.thpt_import_lessons(text, jsonb, boolean) to service_role;
