-- TỆP SINH TỰ ĐỘNG từ public/assets/js/config/programs.js và tools/program-topics.mjs bằng npm run seed:build. Không sửa tay.
-- Bản database cũ chưa có bảng kỳ thi thì bỏ qua.
do $$ begin
if to_regclass('public.programs') is null then return; end if;
insert into public.programs (code, name, position) values
  ('tsa', 'TSA', 1),
  ('hsa', 'HSA', 2)
on conflict (code) do update set name = excluded.name, position = excluded.position;
insert into public.subjects (code, name, status, position, program_id)
  select v.code, v.name, 'active', v.position, p.id from (values
  ('tsa-toan', 'TSA Tư duy Toán học', 'tsa', 101),
  ('tsa-doc-hieu', 'TSA Tư duy Đọc hiểu', 'tsa', 102),
  ('tsa-khoa-hoc', 'TSA Tư duy Khoa học, giải quyết vấn đề', 'tsa', 103)
  ) v(code, name, program, position) join public.programs p on p.code = v.program
on conflict (code) do update set name = excluded.name, status = excluded.status, position = excluded.position, program_id = excluded.program_id;

if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'topics' and column_name = 'kind') then return; end if;
insert into public.topics (subject_id, code, title, kind, position)
  select s.id, v.code, v.title, v.kind, v.position from (values
  ('tsa-toan', 'tsa-toan-so-hoc', 'Số học', 'topic', 1),
  ('tsa-toan', 'tsa-toan-dai-so', 'Đại số', 'topic', 2),
  ('tsa-toan', 'tsa-toan-ham-so', 'Hàm số', 'topic', 3),
  ('tsa-toan', 'tsa-toan-hinh-hoc', 'Hình học', 'topic', 4),
  ('tsa-toan', 'tsa-toan-thong-ke-xac-suat', 'Thống kê và xác suất', 'topic', 5),
  ('tsa-toan', 'tsa-toan-chia-het', 'Chia hết, số dư, đồng dư', 'topic', 1),
  ('tsa-toan', 'tsa-toan-uoc-boi', 'Số nguyên tố, ước và bội', 'topic', 2),
  ('tsa-toan', 'tsa-toan-chu-so', 'Chữ số và cấu tạo số', 'topic', 3),
  ('tsa-toan', 'tsa-toan-day-so', 'Dãy số, cấp số cộng, cấp số nhân', 'topic', 1),
  ('tsa-toan', 'tsa-toan-to-hop', 'Tổ hợp, nhị thức Newton', 'topic', 2),
  ('tsa-toan', 'tsa-toan-phuong-trinh', 'Phương trình, bất phương trình, hệ phương trình', 'topic', 3),
  ('tsa-toan', 'tsa-toan-dai-so-khac', 'Đại số tổng hợp', 'topic', 4),
  ('tsa-toan', 'tsa-toan-khao-sat', 'Đạo hàm và khảo sát hàm số', 'topic', 1),
  ('tsa-toan', 'tsa-toan-gioi-han', 'Giới hạn, hàm số liên tục', 'topic', 2),
  ('tsa-toan', 'tsa-toan-luong-giac', 'Hàm số lượng giác', 'topic', 3),
  ('tsa-toan', 'tsa-toan-mu-logarit', 'Hàm số mũ và logarit', 'topic', 4),
  ('tsa-toan', 'tsa-toan-tich-phan', 'Nguyên hàm, tích phân', 'topic', 5),
  ('tsa-toan', 'tsa-toan-hinh-hoc-phang', 'Hình học phẳng', 'topic', 1),
  ('tsa-toan', 'tsa-toan-hinh-hoc-khong-gian', 'Hình học không gian', 'topic', 2),
  ('tsa-toan', 'tsa-toan-oxyz', 'Tọa độ trong không gian', 'topic', 3),
  ('tsa-toan', 'tsa-toan-thong-ke', 'Thống kê mẫu số liệu', 'topic', 1),
  ('tsa-toan', 'tsa-toan-xac-suat', 'Xác suất', 'topic', 2),
  ('tsa-toan', 'tsa-toan-xac-suat-co-dieu-kien', 'Xác suất có điều kiện', 'topic', 3),
  ('tsa-toan', 'tsa-toan-doc-do-thi-bang', 'Đọc đồ thị, bảng', 'skill', 101),
  ('tsa-toan', 'tsa-toan-mo-hinh-hoa', 'Mô hình hóa thực tế', 'skill', 102),
  ('tsa-toan', 'tsa-toan-suy-luan-logic', 'Suy luận lôgic', 'skill', 103),
  ('tsa-doc-hieu', 'tsa-doc-hieu-khoa-hoc', 'Văn bản khoa học', 'topic', 1),
  ('tsa-doc-hieu', 'tsa-doc-hieu-van-hoc', 'Văn bản văn học', 'topic', 2),
  ('tsa-doc-hieu', 'tsa-doc-hieu-bao-chi', 'Văn bản báo chí', 'topic', 3),
  ('tsa-doc-hieu', 'tsa-doc-hieu-y-chinh', 'Ý chính', 'skill', 101),
  ('tsa-doc-hieu', 'tsa-doc-hieu-chi-tiet', 'Chi tiết', 'skill', 102),
  ('tsa-doc-hieu', 'tsa-doc-hieu-suy-luan', 'Suy luận', 'skill', 103),
  ('tsa-doc-hieu', 'tsa-doc-hieu-tu-ngu', 'Từ ngữ', 'skill', 104),
  ('tsa-doc-hieu', 'tsa-doc-hieu-thai-do-muc-dich', 'Thái độ, mục đích', 'skill', 105),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-vat-ly', 'Vật lý', 'topic', 1),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-hoa-hoc', 'Hóa học', 'topic', 2),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-sinh-hoc', 'Sinh học', 'topic', 3),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-trai-dat-cong-nghe', 'Trái Đất và công nghệ', 'topic', 4),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-co-hoc', 'Cơ học', 'topic', 1),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-nhiet', 'Vật lý nhiệt, khí lí tưởng', 'topic', 2),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-dao-dong-song', 'Dao động, sóng', 'topic', 3),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-dien-tu', 'Điện và từ', 'topic', 4),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-hat-nhan', 'Vật lý hạt nhân, lượng tử', 'topic', 5),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-hoa-dai-cuong', 'Hóa học đại cương', 'topic', 1),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-hoa-vo-co', 'Hóa học vô cơ', 'topic', 2),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-hoa-huu-co', 'Hóa học hữu cơ', 'topic', 3),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-te-bao-vi-sinh', 'Tế bào, vi sinh vật', 'topic', 1),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-sinh-ly', 'Sinh học cơ thể', 'topic', 2),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-di-truyen', 'Di truyền', 'topic', 3),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-tien-hoa-sinh-thai', 'Tiến hóa, sinh thái', 'topic', 4),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-doc-du-lieu', 'Đọc dữ liệu', 'skill', 101),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-thiet-ke-thi-nghiem', 'Thiết kế thí nghiệm', 'skill', 102),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-so-sanh-quan-diem', 'So sánh quan điểm', 'skill', 103)
  ) v(subject, code, title, kind, position) join public.subjects s on s.code = v.subject
on conflict (subject_id, code) do update set title = excluded.title, kind = excluded.kind, position = excluded.position;
update public.topics t set parent_id = p.id from (values
  ('tsa-toan-chia-het', 'tsa-toan-so-hoc'),
  ('tsa-toan-uoc-boi', 'tsa-toan-so-hoc'),
  ('tsa-toan-chu-so', 'tsa-toan-so-hoc'),
  ('tsa-toan-day-so', 'tsa-toan-dai-so'),
  ('tsa-toan-to-hop', 'tsa-toan-dai-so'),
  ('tsa-toan-phuong-trinh', 'tsa-toan-dai-so'),
  ('tsa-toan-dai-so-khac', 'tsa-toan-dai-so'),
  ('tsa-toan-khao-sat', 'tsa-toan-ham-so'),
  ('tsa-toan-gioi-han', 'tsa-toan-ham-so'),
  ('tsa-toan-luong-giac', 'tsa-toan-ham-so'),
  ('tsa-toan-mu-logarit', 'tsa-toan-ham-so'),
  ('tsa-toan-tich-phan', 'tsa-toan-ham-so'),
  ('tsa-toan-hinh-hoc-phang', 'tsa-toan-hinh-hoc'),
  ('tsa-toan-hinh-hoc-khong-gian', 'tsa-toan-hinh-hoc'),
  ('tsa-toan-oxyz', 'tsa-toan-hinh-hoc'),
  ('tsa-toan-thong-ke', 'tsa-toan-thong-ke-xac-suat'),
  ('tsa-toan-xac-suat', 'tsa-toan-thong-ke-xac-suat'),
  ('tsa-toan-xac-suat-co-dieu-kien', 'tsa-toan-thong-ke-xac-suat'),
  ('tsa-khoa-hoc-co-hoc', 'tsa-khoa-hoc-vat-ly'),
  ('tsa-khoa-hoc-nhiet', 'tsa-khoa-hoc-vat-ly'),
  ('tsa-khoa-hoc-dao-dong-song', 'tsa-khoa-hoc-vat-ly'),
  ('tsa-khoa-hoc-dien-tu', 'tsa-khoa-hoc-vat-ly'),
  ('tsa-khoa-hoc-hat-nhan', 'tsa-khoa-hoc-vat-ly'),
  ('tsa-khoa-hoc-hoa-dai-cuong', 'tsa-khoa-hoc-hoa-hoc'),
  ('tsa-khoa-hoc-hoa-vo-co', 'tsa-khoa-hoc-hoa-hoc'),
  ('tsa-khoa-hoc-hoa-huu-co', 'tsa-khoa-hoc-hoa-hoc'),
  ('tsa-khoa-hoc-te-bao-vi-sinh', 'tsa-khoa-hoc-sinh-hoc'),
  ('tsa-khoa-hoc-sinh-ly', 'tsa-khoa-hoc-sinh-hoc'),
  ('tsa-khoa-hoc-di-truyen', 'tsa-khoa-hoc-sinh-hoc'),
  ('tsa-khoa-hoc-tien-hoa-sinh-thai', 'tsa-khoa-hoc-sinh-hoc')
  ) v(code, parent) join public.topics p on p.code = v.parent where t.code = v.code and t.subject_id = p.subject_id and t.parent_id is distinct from p.id;
insert into public.courses (subject_id, code, title, kind, status, position)
  select s.id, v.code, v.title, 'exam', 'active', v.position from (values
  ('tsa-toan', 'tsa-toan-2027', 'TSA 2027: Tư duy Toán học', 1),
  ('tsa-doc-hieu', 'tsa-doc-hieu-2027', 'TSA 2027: Tư duy Đọc hiểu', 2),
  ('tsa-khoa-hoc', 'tsa-khoa-hoc-2027', 'TSA 2027: Tư duy Khoa học, giải quyết vấn đề', 3)
  ) v(subject, code, title, position) join public.subjects s on s.code = v.subject
on conflict (code) do update set title = excluded.title;
insert into public.course_topics (course_id, topic_id, subject_id, position)
  select c.id, t.id, t.subject_id, t.position from public.courses c join public.topics t on t.subject_id = c.subject_id and t.parent_id is null and t.kind = 'topic'
  where c.code in ('tsa-toan-2027', 'tsa-doc-hieu-2027', 'tsa-khoa-hoc-2027')
on conflict (course_id, topic_id) do nothing;
end $$;
