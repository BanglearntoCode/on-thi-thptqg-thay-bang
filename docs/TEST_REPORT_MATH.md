# Báo cáo kiểm thử hai khóa Toán

Ngày 27/12/2026. Môi trường: Supabase đầy đủ (Auth, PostgREST, Storage, PostgreSQL 17) chạy trên máy bằng Docker, Chromium.

| Nhóm | Lệnh | Kết quả |
|---|---|---|
| Kiểm tra tĩnh: secret, tệp cấm, liên kết, CSP, cú pháp | `npm run check` | Đạt |
| Schema, quyền, hàm máy chủ, chấm điểm, công cụ giao diện | `npm test` | 98 đạt, 0 lỗi |
| Trang công khai ở bốn cỡ màn hình | `npm run test:ui` (`pages`) | 9 đạt, 0 lỗi |
| Luồng thật với Supabase trên máy | `npm run test:ui` (`learning`) | 17 đạt, 0 lỗi |
| Nhập gói thật, đếm lại, nhập lần hai | `npm run import` | Khớp toàn bộ, xem [MATH_2026_IMPORT.md](MATH_2026_IMPORT.md) |

`learning` bị bỏ qua nếu chưa chạy Supabase trên máy và chưa đặt `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. Nó tự tạo khóa học và tài khoản giả, và từ chối chạy với địa chỉ không phải máy cục bộ.

## Đã kiểm tra

- **Quyền:** khách, học sinh ngoài lớp, học sinh trong lớp, giáo viên đúng và sai lớp, quản trị chưa và đã xác thực hai lớp. Gọi thẳng hàm, bảng và ảnh bằng phiên người ngoài đều bị từ chối. Tự nâng quyền và tự sửa điểm đều bị từ chối.
- **Lộ đáp án:** nội dung gửi tới trình duyệt trong lúc làm không có đáp án, lời giải.
- **Duyệt:** còn cờ thì không duyệt được; thiếu một câu là không mở được bài; đáp án nháp không chấm học sinh; nhập đáp án có lỗi thì không ghi dòng nào.
- **Chấm:** đề 22 câu đúng hết được 10 điểm; thang đúng sai 0,1; 0,25; 0,5; 1; bỏ trống; `−4,41`, `-4.41`; nộp hai lần cho một kết quả; sửa câu hay đáp án sau đó không đổi bài đã nộp.
- **Làm bài:** bàn phím, tải lại trang, mất mạng rồi có lại, hai thiết bị, hết giờ, nộp bài, luyện lại câu sai.
- **Giao diện:** 320, 390, 768, 1440 px không tràn ngang, không lỗi JavaScript hay CSP. Đã xem bằng mắt ảnh chụp từng trang với học liệu thật.

## Lỗi tìm thấy và đã sửa

| Lỗi | Cách sửa |
|---|---|
| Nút phóng to che một phần hình và phương án | Đưa nút ra dưới ảnh |
| Chữ trong ảnh quá nhỏ trên điện thoại | Mặc định giữ cỡ đọc được, cuộn ngang trong khung, có nút "Vừa màn hình" |
| Tab chồng chữ lên nhau trên điện thoại | Cho cuộn ngang |
| Hàm import nhầm tên cột | Đổi tên biến |

## Chưa kiểm tra

- Đăng nhập Google thật: cần thông tin OAuth của thầy Bằng.
- Điện thoại thật, Safari, trình đọc màn hình; tải nhiều học sinh cùng lúc.
- Nội dung toán của 3.916 câu và 55 đáp án nháp: việc này cần người có chuyên môn duyệt.
