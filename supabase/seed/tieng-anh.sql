-- Khóa dùng bộ đề đọc hiểu. Chạy lại không đổi trạng thái khóa mà quản trị đã đặt.
insert into public.courses (subject_id, code, title, status, kind, engine, position)
  select id, 'anh-luyen-de-2026', 'Luyện đề thi thử các trường 2025-2026', 'active', 'exam', 'reading', 1
  from public.subjects where code = 'tieng-anh'
on conflict (code) do nothing;
