# 11. Link thách đấu 5 câu

**Kết quả cần có.** Học sinh gửi một link, bạn bè bấm vào làm ngay 5 câu mà không cần đăng nhập, so điểm rồi được mời học tiếp.

## Hành trình

1. **Tạo.** Người đã đăng nhập bấm "Thách bạn bè" ở trang kết quả, trang Môn học hoặc sau nhiệm vụ. Chọn môn, có thể chọn chuyên đề, đặt biệt danh, làm 5 câu trước, rồi nhận link.
2. **Gửi.** Dùng menu chia sẻ của điện thoại; máy không hỗ trợ thì có nút chép link. Nội dung mẫu: "Mình đúng 4/5 câu Vật lý. Bạn thử xem!" Học sinh sửa được trước khi gửi. Không tự đăng thay.
3. **Nhận.** Trang link hiện môn, 5 câu, khoảng 5 phút và biệt danh người thách. Bấm một nút là làm, không đăng nhập. Điểm người thách chỉ hiện sau khi nộp, để không gây nản trước khi làm.
4. **Kết quả.** So điểm rồi tới thời gian, xem lời giải, nhập biệt danh nếu muốn vào bảng của link này. Nút chính: "Làm đề miễn phí" hoặc "Tạo thách đấu của bạn". Nút phụ: thách lại.

## Quy tắc

1. Câu chỉ lấy từ **kho công khai** của giai đoạn 06. Trước khi mở tính năng, mỗi môn cần ít nhất 30 câu công khai; môn chưa đủ thì ẩn. Đề xuất danh sách bổ sung để thầy duyệt, không tự công khai câu của đề trả phí.
2. Người cùng một link nhận cùng 5 câu, cùng thứ tự. Máy chủ chấm, đáp án chỉ trả sau khi nộp.
3. Mã link ngẫu nhiên tối thiểu 128 bit. Giới hạn theo `THONG-TIN.md`: hết hạn sau 7 ngày, tối đa 50 người. Mỗi học sinh tạo tối đa 10 link mỗi ngày.
4. Khách có thể làm lại bằng trình duyệt khác. Chấp nhận điều này: bảng chỉ để vui, không cộng streak, không vào thống kê học tập, không có thưởng.
5. **Riêng tư.** Mặc định là biệt danh ngẫu nhiên, không lấy họ tên, email hay ảnh Google. Biệt danh 2 đến 20 ký tự, chữ thuần, chặn link, số điện thoại và từ tục cơ bản. Không có ô nhắn tin tự do.
6. Người tạo xóa được link và từng dòng trong bảng. Quản trị xem và khóa được link bị báo xấu. Xóa kết quả của khách sau 30 ngày bằng thao tác dọn đơn giản nhất đang có.
7. Chống gọi dồn dập ở mức mỗi link và toàn hệ thống. Không khóa theo địa chỉ mạng, vì cả lớp dùng chung mạng trường (Q83).
8. Ảnh xem trước trên Zalo, Facebook dùng thẻ Open Graph chung của web. Web tĩnh không tạo ảnh riêng cho từng link; không thêm dịch vụ chỉ để làm việc này.
9. Chạy được trong trình duyệt của Zalo và Messenger. Khi cần đăng nhập thì dùng `components/embedded-notice.js`.

## Nghiệm thu

- [ ] Từ lúc bấm link tới câu đầu tiên: tối đa 2 lần bấm, không yêu cầu đăng nhập, ở màn 360px.
- [ ] Gọi thẳng API: không lấy được đáp án trước khi nộp, không lấy được câu ngoài link.
- [ ] Link sai, hết hạn, đủ người hoặc bị khóa có thông báo rõ và lối sang bài thử.
- [ ] Biệt danh chứa HTML hiện thành chữ thường. Không có họ tên hay email trong mọi phản hồi cho khách.
- [ ] Hai người nộp cùng lúc không vượt giới hạn 50 và không mất kết quả.
- [ ] Câu bị thu hồi sau khi tạo link: link vẫn mở được, câu đó không tính điểm.
