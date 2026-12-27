-- Hai khóa Toán dùng bộ bảng thpt_*. Để nháp: thầy mở ở trang quản trị. Chạy lại không đổi trạng thái đã đặt.
insert into public.courses (subject_id, code, title, status, kind, engine, position)
  select s.id, c.code, c.title, 'draft', c.kind, 'reading', c.position
  from public.subjects s, (values
    ('toan-theo-chuyen-de-2026', 'Toán – Luyện theo chuyên đề', 'topic', 1),
    ('toan-de-thi-2026', 'Toán – Luyện đề', 'exam', 2)) as c (code, title, kind, position)
  where s.code = 'toan'
on conflict (code) do nothing;
