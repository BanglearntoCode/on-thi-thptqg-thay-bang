# 06. Kho câu công khai, trang gói học, nhóm Zalo

**Kết quả cần có.** Người lạ học được ngay trong 15 phút, thấy giá trị rồi mới đăng nhập, và biết cách mua khóa đầy đủ.

## A. Kho câu công khai

Nhiệm vụ cho tài khoản miễn phí và link thách đấu cần câu mà người chưa mua được xem. Mở rộng cách kiểm tra của `private.trial_problems` thành **một kho "câu công khai"** cho cả hai kho câu:

- Chỉ nhận câu đã duyệt, có đáp án và lời giải, không cờ, không thu hồi, không thuộc đề `admin_only`.
- Mặc định gồm câu của bài kiểm tra đầu vào và đề miễn phí. Quản trị thêm, bớt và xem được danh sách.
- Ghi rõ trong trang quản trị: câu công khai có thể bị sao chép ra ngoài.
- Đếm số lượt bắt đầu và nộp bài kiểm tra đầu vào theo ngày và môn, không gắn với người dùng.

## B. Trang gói học

1. Trang công khai `goi-hoc.html`: so sánh Miễn phí và các gói trong `THONG-TIN.md`. Gói thiếu giá hoặc mô tả thì ẩn. Không ghi số học viên, cam kết điểm hay giảm giá không có thật.
2. Nút "Liên hệ để đăng ký" mở link của thầy. **Chưa làm cổng thanh toán, không thu thông tin thẻ.** (Từ 02/01/2027 đã thay bằng mua khóa quét mã QR, xem Q183; vẫn không thu thông tin thẻ.)
3. Mở gói bằng mã học hoặc cấp quyền có hạn như hiện nay. Trang báo cần mã học dẫn tới trang này.

## C. Nhóm Zalo

1. Đây là nhóm cộng đồng, khác với Zalo cá nhân để nhận mã học. Link lưu một chỗ trong `config/site.js`, chỉ nhận `https://zalo.me/`. Trống thì ẩn.
2. Công cụ trong `tools/` tạo mã QR dạng SVG vào `public/assets/img/`; thư viện chỉ là devDependency, không gọi dịch vụ ngoài. `npm run check` báo lỗi khi mã QR không khớp link.
3. Một component: máy tính hiện QR và nút, điện thoại hiện nút, QR trong mục mở rộng. Đặt ở Trang cá nhân, cuối trang kết quả của chính học sinh, và trang báo cần mã học.
4. Ghi cạnh nút: "Không gửi mật khẩu, mã học hay thông tin riêng tư trong nhóm." Không truyền dữ liệu học sinh sang Zalo.

## D. Đăng nhập trong ứng dụng khác

Kiểm tra phần hướng dẫn mở bằng Chrome hoặc Safari đã có ở đợt trước; bổ sung nút chép link nếu thiếu.

## Nghiệm thu

- [ ] Khách không đọc được câu nào ngoài kho công khai, và không có đáp án trước khi nộp. Có kiểm thử gọi thẳng API.
- [ ] Tài khoản không có mã chỉ làm được các đề miễn phí; link trực tiếp tới đề khác bị chặn.
- [ ] Gỡ một câu khỏi kho công khai hoặc thu hồi câu thì bài kiểm tra đầu vào báo quản trị, không vỡ trang.
- [ ] Máy đọc lại được mã QR và đúng link.
- [ ] Gói thiếu giá không hiện; nút liên hệ mở đúng Zalo và Facebook của thầy.
