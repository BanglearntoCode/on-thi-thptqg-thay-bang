# 06. Nghiệm thu lần B

Cập nhật: 28/12/2026. Nền: `main` tại `487c4a6` (sau PR 26) cộng phần bài lý thuyết dạng chữ và tổng quan học liệu trong cùng commit với tệp này.

Kết quả: **59/59 ca đạt** (36 ca của lần A chạy lại, 23 ca mới). Bảng từng ca: [06-BANG-CHUNG-B.md](06-BANG-CHUNG-B.md), chạy lại bằng `node tools/acceptance.mjs --run B`. Không còn lỗi P0 đã biết trong mã.

## Đã chạy

| Lệnh | Kết quả | Ghi chú |
|---|---|---|
| `npm run check` | Đạt | |
| `npm test` | 325/325 | Đơn vị và database trong bộ nhớ (PGlite) |
| `test:ui`, 9 tệp dùng API giả | 53/53 | |
| `test:ui`, `learning.test.mjs` | 18/18 | Supabase Local, qua HTTP |

Không có môi trường staging. Chưa thử bằng tài khoản học sinh thật trên website.

## So với lần A

| Mục | Lần A | Lần B |
|---|---|---|
| Ca đạt | 36/36 | 59/59 |
| Ca từng thất bại | Không | Không. Trong lúc viết, một kiểm thử giao diện ngoài danh sách ca lỗi vì biểu thức tìm chữ trong kiểm thử sai, đã sửa kiểm thử và chạy lại |
| Thống kê, sổ câu sai, lớp, báo lỗi, sao lưu, học liệu | Chưa có | 21 ca |
| Cập nhật từ bản đang dùng, so với cài mới | Chưa làm | 2 ca, `supabase/tests/upgrade.test.mjs` |

Phép thử cập nhật: database thứ nhất dừng ở migration `20261228170000` (bản lần A), có bài đã nộp, rồi chạy các migration còn lại; database thứ hai cài mới. Cột, hàm, chỉ mục, ràng buộc, quyền giống hệt nhau. Bài làm, điểm, câu hỏi, đáp án và quyền học không đổi.

Database thật so với bản cài mới trên máy ngày 28/12/2026: cùng 351 hàm, 651 cột, 27 quy tắc RLS, cùng mã băm. Không có bảng nào tắt RLS.

## Kết luận theo môn

| Môn | Đang mở | Hoãn | Kết luận |
|---|---|---|---|
| Tiếng Anh | 45 đề, 1.800 câu | Chuyên đề: chưa có học liệu | Đủ điều kiện phần Đề luyện |
| Toán | 49 đề, 13 chuyên đề, 2.320 câu, 49 bài lý thuyết dạng chữ | 75 đề TT đang cất; 25 câu có ghi chú nên xem lại | Đủ điều kiện về kỹ thuật |
| Vật lý | 25 đề, 1 đề tự tạo, 4 bài kiểm tra, 673 câu, 42 bài lý thuyết | Đề 27 đến 57 đang cất | Đủ điều kiện về kỹ thuật |

"Đủ điều kiện về kỹ thuật" nghĩa là không còn lỗi chặn và mọi câu có đáp án. Đáp án Toán (2.184 câu) và Vật lý (673 câu) được duyệt cả loạt theo lệnh của chủ dự án, chưa có người đọc lại từng câu. Kiểm thử dùng dữ liệu giả nên không chứng minh đáp án đang lưu là đúng.

## Đưa lên và quay lui

Migration đã áp dụng thật theo thứ tự tên tệp, hai tệp mới nhất là `20261228240000_lesson_text` và `20261228250000_library_report`. Giao diện đổi khi gộp PR vào `main`. Quay lui giao diện: đảo ngược commit. Quay lui học liệu: xem [01-STATUS.md](01-STATUS.md) và [12-STATUS.md](12-STATUS.md). Quay lui migration: xem dòng "Quay lại" ở đầu tệp.

## Còn lại

- Chưa có bản sao lưu thật (xem [10-STATUS.md](10-STATUS.md)), cần chọn nơi giữ bản sao trước khi có nhiều học sinh.
- Chưa cấp quyền học cho ai, nên chưa có số liệu từ học sinh thật.
