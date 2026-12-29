-- Đề miễn phí của bảy môn mới, mỗi định hướng một đề khi môn có hai định hướng. Chỉ chọn đề đang mở, đủ lời giải, ít câu từng bị gắn cờ nhất.
-- Chỉ có mã đề, không có nội dung. Database chưa có học liệu, hoặc môn đã đặt đề khác, thì bỏ qua.
insert into private.free_exams (subject_id, track, resource_id)
select s.id, x.track, x.resource from (values
  ('hoa-hoc', '', 'standard:exam:HH26-02'), ('sinh-hoc', '', 'standard:exam:SH26-19'), ('lich-su', '', 'standard:exam:LS26-02'), ('dia-ly', '', 'standard:exam:DL26-01'), ('gdktpl', '', 'standard:exam:GK26-23'),
  ('tin-hoc', 'khoa-hoc-may-tinh', 'standard:exam:TH26-05-CS'), ('tin-hoc', 'tin-hoc-ung-dung', 'standard:exam:TH26-05-ICT'),
  ('cong-nghe', 'cong-nghiep', 'standard:exam:CN26-10'), ('cong-nghe', 'nong-nghiep', 'standard:exam:CN26-02')) x(subject, track, resource)
join public.subjects s on s.code = x.subject where private.free_problem(s.id, x.resource) is null
on conflict do nothing;
