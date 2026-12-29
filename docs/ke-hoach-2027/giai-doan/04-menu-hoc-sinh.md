# 04. Menu học sinh 5 mục và Trang cá nhân

**Kết quả cần có.** Mỗi vai trò có khung riêng dễ nhận ra. Học sinh có menu 5 mục và chỉ thấy các môn mình thi.

## A. Khung dùng chung: kiểm tra lại, không làm lại

Khung đã có ở `components/app-shell.js`, menu ở `config/areas.js`. Menu học sinh hiện là Hôm nay, Bài giao, Môn học, Tiến độ, Câu sai; đổi sang 5 mục ở phần B bằng cách sửa `areas.js`. Ngoài ra chỉ sửa khi chưa đạt: nhãn vai trò có icon và màu; menu bên trên máy tính; thanh dưới cho học sinh và menu trượt cho giáo viên, quản trị trên điện thoại; chỉ hiện khu có quyền; phòng làm bài không dùng khung; mọi `#hash` cũ còn chạy.

## B. Menu học sinh, đúng thứ tự này

| Mục | Mở ra |
|---|---|
| Trang chủ | Tin tuyển sinh và "Học tiếp". Trước giai đoạn 08 dùng trang chủ hiện có |
| Môn học | Các môn thi của mình: chuyên đề, lý thuyết, tiến độ |
| Luyện đề | Đề có giờ của các môn mình thi, lọc theo môn và trạng thái |
| Câu sai | Sổ câu sai hiện có |
| Chăm học | Trước giai đoạn 10 hiện "Tiến độ học tập" và "Bài đã làm" hiện có |

Ảnh đại diện mở **Trang cá nhân**: tên, lớp, nhập mã học, môn thi, mục tiêu, bài báo lỗi của tôi, quyền riêng tư, đăng xuất. Bài được giao hiện ở đầu Trang chủ và có số đếm trên menu. Các địa chỉ cũ (`hoc-tap.html#ma-hoc`, `#bai-da-lam`...) vẫn tới đúng nơi.

## C. Các môn của tôi

Lựa chọn khối và môn đã làm ở giai đoạn 03. Ở đây chỉ dùng lại:

1. "Môn học" hiện Toán và 2 môn tự chọn, "Luyện đề" lọc sẵn theo các môn đó, có liên kết nhỏ "Xem tất cả môn". Web tạm chưa làm Ngữ văn nên không có thẻ môn này.
2. Môn đang được giao bài luôn hiện, dù không nằm trong danh sách đã chọn.
3. Trang cá nhân đổi được khối, môn, định hướng, mục tiêu, số phút mỗi ngày. Đổi môn không xóa bài làm, không đổi quyền học. Chọn môn mới thì mời làm bài kiểm tra đầu vào của môn đó.
4. Học sinh cũ chưa chọn: hiện một dải nhắc và gợi ý theo môn đã làm, không chặn việc học.
5. Điểm mục tiêu chỉ để so với kết quả thật.

## Nghiệm thu

- [ ] Trang Môn học hiện đúng Toán và 2 môn đã chọn ở bài kiểm tra đầu vào. Học sinh không đọc hay sửa được lựa chọn của người khác.
- [ ] Đổi môn rồi đổi lại, bài làm và tiến độ còn nguyên.
- [ ] Mọi liên kết cũ và mọi `#hash` của quản trị vẫn chạy. Học sinh gõ địa chỉ quản trị vẫn bị chặn như trước.
- [ ] Menu dùng được bằng bàn phím; thanh dưới không che nút cuối trang trên điện thoại.
