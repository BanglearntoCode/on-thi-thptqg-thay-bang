# 01. Gỡ nút thắt: ôn câu sai không trừ lượt, trang kết quả có bước tiếp theo

**Kết quả cần có.** Học sinh luyện lại câu sai thoải mái mà không mất lượt. Nộp bài xong, ở mọi môn, các em thấy yếu chỗ nào và bấm một nút là học tiếp.

## Mở đúng các tệp này trước

- `supabase/migrations/20261228200000_notebook.sql` (`start_notebook_practice`), `20261228150000_study_access.sql` (`attempts_used`, `check_new_attempt`, `count_attempt`), `20261229130000_admin_only_exams.sql` (bản mới của `study_access`).
- `pages/notebook-panel.js`, `services/notebook-service.js`, `pages/result.js`, `pages/reading-result.js`, `services/reading-service.js` (`summarizeSkills`).

## A. Luyện từ sổ câu sai không trừ lượt

1. Bộ luyện từ sổ không tính vào 15 lượt, kể cả khi chuyên đề đã hết lượt. Giới hạn 15 lượt của đề và bài luyện thường giữ nguyên.
2. **Bẫy cần tránh:** dòng trong `private.practice_picks` được ghi *sau* khi tạo lượt, còn trigger `count_attempt` kiểm tra *trước* khi tạo. Chỉ loại các lượt có `practice_picks` trong `attempts_used` thì học sinh hết lượt vẫn bị chặn. Cần đánh dấu nguồn ngay trên lượt làm (ví dụ cột `origin` có giá trị `notebook`) ở cả `public.attempts` và `private.thpt_attempts`, để trigger nhận biết được. Trình duyệt không tự đặt được giá trị này.
3. Lượt cũ có `practice_picks` cũng không còn bị tính.
4. Chống lạm dụng: tối đa 20 bộ luyện từ sổ mỗi ngày, mỗi học sinh.
5. Sửa chữ: bỏ câu nói bộ luyện tính một lượt, thay bằng "Luyện câu sai không trừ lượt". Chuyên đề hết lượt vẫn hiện nút "Luyện lại".
6. Vẫn giữ: kiểm tra quyền học, câu đang thu hồi, mở lại bộ đang dở, thống kê và sổ câu sai cập nhật như cũ.

## B. Trang kết quả

1. Tạo **một component dùng chung** cho hai trang kết quả, đặt ngay dưới điểm.
2. Phần "Cần xem lại": tối đa 3 chuyên đề hoặc dạng mất nhiều điểm nhất trong bài, mỗi dòng ghi số câu đúng và số điểm mất. Ngân hàng chung hiện chưa trả chuyên đề ở `attempt_result`, nên bổ sung trên máy chủ, chỉ khi đáp án đã được mở.
3. Câu chưa có chuyên đề gộp thành "Chưa phân loại", không đưa vào gợi ý. Nếu cả bài chưa phân loại thì hiện theo phần của đề.
4. Một nút chính, chọn theo thứ tự: "Sửa N câu sai" (bộ luyện từ các câu sai của đúng bài này); nếu không có câu sai thì đề hoặc chuyên đề tiếp theo; nếu chưa có quyền thì "Nhập mã học".
5. Nút phụ: xem lời giải, về danh sách, làm lại.
6. Không thêm ghi chú phòng hờ kiểu "chưa đủ để kết luận". Lời nhận xét làm ở giai đoạn 02, chừa chỗ ngay cạnh điểm.
7. Giáo viên xem bài học sinh thì không thấy nút luyện.

## Nghiệm thu

- [ ] Học sinh đã dùng 15/15 lượt vẫn luyện được từ sổ; số lượt còn lại không đổi. Kiểm thử ở cả hai kho câu.
- [ ] Bài luyện thường thứ 16 vẫn bị chặn. Gọi thẳng API không giả được nguồn `notebook`.
- [ ] Nộp bài ở Toán, Tiếng Anh, Vật lý và một môn mới đều có phần xem lại và một nút chính chạy được.
- [ ] Bài chưa được mở đáp án không lộ câu nào sai, kể cả qua phần gợi ý.
- [ ] Bài đúng hết, bài bỏ trống hết và bài chờ điểm đều hiện đúng.
