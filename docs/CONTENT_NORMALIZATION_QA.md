# Kiểm tra bản chuẩn hóa Vật lý

Chạy ngày 28/12/2026 trên PostgreSQL trong máy (PGlite) với gói thật và ảnh thật. Phần cuối là kết quả sau khi ghi lên database thật.

## Database

| Phép thử | Kết quả |
|---|---|
| Nhập gói V2 thật, chạy migration mới trên dữ liệu đó, rồi thay bằng V3 | Đạt |
| Chạy thử trước khi ghi | Không đổi dòng nào |
| Đếm lại sau khi ghi, so với gói | Khớp mọi mục |
| Chạy lại lệnh ghi | Thêm 0, đổi 0, lỗi 0 |
| Quay lại bản cũ | Câu, đề, chuyên đề, cờ, ảnh giống hệt trước khi thay |
| Áp dụng lại sau khi quay lại | Khớp, không tạo phiên bản thừa |
| Nhập vào database trống | Khớp mọi mục |

## Nội dung

| Phép thử | Kết quả |
|---|---|
| 8.127 công thức dựng bằng KaTeX | 0 lỗi |
| Đổi nội dung sang chữ để sửa rồi đổi lại | 700 câu, 24 nhóm giống hệt |
| Đối chiếu bằng mắt với ảnh gốc | 16 bảng số liệu, 38 câu từng sửa lỗi in, 12 câu nghi lệch chữ số, toàn bộ hình đã tách |
| Lời giải nháp | Đã giải và đối chiếu với đáp án nguồn; câu lệch nguồn đều có cờ |

## Giao diện

Mở từng câu và trang kết quả của cả 25 đề ở 1440, 820 và 360 điểm ảnh, tổng 2.175 lần kiểm tra: không trang nào tràn ngang, không công thức nào hỏng, không ảnh nào lỗi, không còn mã LaTeX thô.

Trình duyệt vẫn ghi một cảnh báo CSP cho mỗi mũi tên `\vec` vì cách KaTeX dựng hình. Mũi tên đã hiện đúng, cảnh báo không ảnh hưởng người dùng.

## Bảo mật

- Nội dung gửi cho học sinh trước khi nộp không có đáp án, lời giải, ảnh gốc.
- Hai bảng mới bật RLS, nằm ở schema `private`. Lệnh thay và quay lại chỉ chạy bằng khóa secret; duyệt cả đề chỉ quản trị đã xác thực hai lớp.

## Trên Supabase thật

- Số liệu đối chiếu khớp mọi mục; chạy lại lệnh ghi thêm 0, đổi 0.
- So với bản sao lưu: câu Toán, Tiếng Anh, bài làm, câu Vật lý 27 đến 57 và mọi phiên bản cũ giống hệt.
- Khách không gọi được hàm mới, không mở được đề Vật lý.

## Chưa kiểm tra

- Xem câu trên website thật bằng tài khoản quản trị (cần đăng nhập Google và xác thực hai lớp).
- Điện thoại thật. Kiểm tra trên bằng trình duyệt Chromium thu nhỏ khung.

## Lệnh

```bash
npm run check
npm test                                     # gồm supabase/tests/release.test.mjs
node --test "tests/ui/release.test.mjs"
```
