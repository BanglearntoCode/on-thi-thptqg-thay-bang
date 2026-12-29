-- TỆP SINH TỰ ĐỘNG từ public/assets/js/config/subjects.js bằng npm run seed:build. Không sửa tay.
insert into public.subjects (code, name, status, position) values
  ('toan', 'Toán', 'coming_soon', 1),
  ('vat-ly', 'Vật lý', 'coming_soon', 2),
  ('hoa-hoc', 'Hóa học', 'coming_soon', 3),
  ('sinh-hoc', 'Sinh học', 'coming_soon', 4),
  ('lich-su', 'Lịch sử', 'coming_soon', 5),
  ('dia-ly', 'Địa lý', 'coming_soon', 6),
  ('tieng-anh', 'Tiếng Anh', 'coming_soon', 7),
  ('gdktpl', 'Giáo dục kinh tế và pháp luật', 'coming_soon', 8),
  ('tin-hoc', 'Tin học', 'coming_soon', 9),
  ('cong-nghe', 'Công nghệ', 'coming_soon', 10)
on conflict (code) do update set name = excluded.name, status = excluded.status, position = excluded.position;
