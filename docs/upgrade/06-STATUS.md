# 06. Nghiệm thu lần A

Cập nhật: 28/12/2026. Nền: `main` tại `f6394fa` (sau PR 22). SHA: commit chứa tệp này. Phạm vi: nền tảng 00 đến 05. **Chức năng của 07 đến 11 chưa có và không được tính.**

Kết quả: **36/36 ca đạt, không còn lỗi P0 đã biết trong mã.** Bảng từng ca: [06-BANG-CHUNG-A.md](06-BANG-CHUNG-A.md). Danh sách ca: `06-ca-nghiem-thu.json`, chạy lại bằng `node tools/acceptance.mjs --run A`.

## Môi trường

| Mục | Giá trị |
|---|---|
| Node | 22.24.0 |
| Lockfile | `package-lock.json`, sha256 bắt đầu `853e82b27b38e004` |
| Database trong bộ nhớ | PGlite 0.3.16, chạy mọi migration |
| Database trên máy | Supabase Local (PostgreSQL 17), cài mới từ đầu bằng toàn bộ migration và dữ liệu nền |
| Trình duyệt | Chromium của Playwright 1.63.0 |

Không có môi trường staging. Database thật chỉ được đọc trong nhiệm vụ này.

## Đã chạy

| Lệnh | Kết quả | Ghi chú |
|---|---|---|
| `npm run check` | Đạt | |
| `npm test` | 234/234 | Gồm cả 177 kiểm thử của `test:db`, 57 kiểm thử còn lại là đơn vị |
| `npm run test:db` | 177/177 | Tập con của `npm test`, không cộng dồn |
| `test:ui`, 7 tệp dùng API giả | 45/45 | Chạy song song từng tệp |
| `test:ui`, `learning.test.mjs` | 18/18 | Supabase Local thật, có đăng nhập, RLS, Storage qua HTTP. Trước đây luôn bị bỏ qua |

## Lỗi tìm thấy ở lần A

| Lỗi | Loại | Cách sửa |
|---|---|---|
| `learning.test.mjs` hỏng 13/17 khi lần đầu chạy trên Supabase Local | Kiểm thử cũ: chữ giao diện đã đổi, câu mẫu chỉ có ảnh nên bị quy tắc chặn phát hành | Sửa chữ và dữ liệu mẫu. Không nới quy tắc |
| Ô mã ở trang quản trị còn đọc là "mã kích hoạt" cho trình đọc màn hình | Sản phẩm, nhỏ | Đổi thành "Mã học mới" |

Kiểm thử mới: `supabase/tests/acceptance.test.mjs` quét mọi hàm công khai theo vai trò, so 42 bài làm ngẫu nhiên với điểm tính độc lập ở ba môn; `learning.test.mjs` thêm ca 8 yêu cầu tạo lượt cùng lúc qua HTTP khi còn một lượt.

## Kết luận theo môn

Đếm trên database thật ngày 28/12/2026. Kiểm thử dùng dữ liệu giả, nên không chứng minh đáp án trong ngân hàng thật là đúng.

| Môn | Đủ điều kiện | Hoãn | Kết luận |
|---|---|---|---|
| Tiếng Anh | 45 đề, 1.800 câu có đáp án đã duyệt và lời giải, không đề nào có lỗi chặn | Chuyên đề: chưa có học liệu | **Đủ điều kiện phần Đề luyện** |
| Toán | Không có đề nào đủ | 49 đề (1.078 câu) và 6 chuyên đề đang mở còn 1.578 đáp án chờ thầy duyệt, mới duyệt 136; 7 chuyên đề nháp (580 câu) | **Chưa đủ điều kiện** |
| Vật lý | Không có đề nào phát hành | 26 đề và 4 bài kiểm tra ở dạng nháp; 19 đáp án cần thầy xác nhận; 51 câu thay chưa ghi | **Chưa đủ điều kiện** |

## Migration, đưa lên, quay lui

Bốn migration của gói này đã áp dụng thật, theo đúng thứ tự: `20261228140000`, `150000`, `160000`, `170000`. Nhiệm vụ 06 không thêm migration.

Thứ tự cho các lần sau: áp dụng migration, đối chiếu mã băm hàm, rồi mới gộp PR, vì website tự cập nhật từ `main`. Quay lui giao diện: đảo ngược commit trên `main`. Quay lui database: xem mục Hoàn tác của từng `NN-STATUS.md`; bảng thêm mới để nguyên, không xóa.

## Để dành cho lần B

Nâng cấp từ bản đang dùng và cài mới trên hai database tách biệt; thống kê, sổ câu sai, lớp học, báo lỗi, báo cáo khôi phục.

Bước kế: nhiệm vụ 07.
