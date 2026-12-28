# 11 Báo lỗi câu hỏi

Ngày 28/12/2026. Nền: `b20771d`. Migration `20261228230000_error_reports.sql` **đã áp dụng lên database thật**; mã băm các hàm khớp với bản trên máy.

## Cách hoạt động

**Học sinh.** Nút "Báo lỗi" ở từng câu khi đang làm và khi xem lại, cho cả hai kho bài. Chọn loại lỗi, vị trí, mô tả tới 500 ký tự. Khi đang thi không nêu loại "đáp án", "lời giải"; đồng hồ vẫn chạy, câu trả lời giữ nguyên. Mất mạng thì chữ vẫn còn, bấm gửi lại không tạo báo cáo thứ hai. Trạng thái và câu trả lời của thầy hiện ở trang kết quả và góc học tập. Câu trả lời chỉ hiện sau khi bài đó được mở đáp án, vì có thể nói đáp án.

**Quản trị, tab Báo lỗi.** Một hồ sơ là một loại lỗi trên đúng một nội dung của câu gốc; phản hồi của từng học sinh giữ riêng. Mỗi hồ sơ có: phản hồi, mọi đề đang dùng câu (còn hay đã hết nội dung bị báo), bài đã nộp bị ảnh hưởng, mức độ, người phụ trách, nhật ký.

| Việc | Quy tắc |
|---|---|
| Có báo cáo mới | Không tự ẩn đề, không đổi đáp án, không đổi điểm hay lượt |
| Xác nhận lỗi nặng | Không phát hành được đề còn nội dung đó. Đề đang mở không tự đóng: thầy chọn đóng đề, sửa hoặc thay câu |
| Sửa câu | Làm ở trang câu như trước, từng đề một; bản mới phải duyệt lại; bài đã làm giữ bản cũ |
| Đóng là "Đã sửa" | Máy chủ từ chối khi còn đề đang mở hoặc bộ luyện dùng nội dung bị báo |
| Khôi phục lại bản lỗi | Hồ sơ tự quay lại hàng chờ, đề lại bị chặn |
| Học sinh báo lại nội dung đang dùng | Hồ sơ đã đóng được mở lại |
| Điểm cũ | Chỉ có danh sách bài bị ảnh hưởng, không tự chấm lại |
| Giới hạn gửi | 5 lần trong 10 phút, 30 lần mỗi ngày, theo từng tài khoản |

## Bằng chứng

| Kiểm tra | Kết quả |
|---|---|
| `npm run check` | Đạt |
| `npm test` | 315 bài: 1 bài lỗi vì thiếu chỉ mục cho khóa ngoại, đã thêm, chạy lại tệp đó 39/39 |
| `error-reports.test.mjs` | 13/13: hai học sinh cùng lỗi, gửi lặp, nhiều phiên bản, đề đã cất, báo sai, khôi phục, câu dùng lại ở 3 đề, cả hai kho |
| `tests/ui/reports.test.mjs` | 3/3: mất mạng, bấm đúp, hết giờ khi đang mở hộp báo lỗi, quản trị |
| Giao diện khác | Học sinh 12, trang chung 9, đọc 8, đề ảnh 7, luyện 4, phát hành 4, học liệu 3, lớp 2 |
| Toàn luồng trên Supabase Local | 18/18, có gửi báo lỗi ở đề Vật lý |
| Database thật, trong giao dịch luôn hủy | Gửi, gộp đúng 2 đề dùng chung câu, chặn phát hành được. Không để lại dữ liệu |

Mọi dữ liệu trong kiểm thử là giả, kể cả tên học sinh trong ảnh chụp khi kiểm thử. Ảnh chụp không đưa lên Git.

## Điều cần biết

- 35 câu Tiếng Anh dùng lại nằm trong bài đọc khác đôi chút với bản gốc, nên báo lỗi ở hai bên thành hai hồ sơ. Trang hồ sơ ghi rõ "Nội dung khác" và nêu hồ sơ liên quan.
- Thay tệp ảnh nhưng giữ nguyên tên thì danh sách bài bị ảnh hưởng có thể thiếu các bài làm trước lần thay.
- Báo cáo chưa đóng: hiện 0, chưa có học sinh nào gửi.

## Tổng hợp thay đổi 00 đến 11

| Nhiệm vụ | Thay đổi chính | Mục 06 lần B cần chạy lại |
|---|---|---|
| 00 | Quy tắc, hiện trạng | |
| 01, 02 | Chuyên đề Toán, Vật lý, lý thuyết, bài kiểm tra | Độ phủ, công thức, ảnh |
| 03 | Thay câu lỗi, đánh giá từng đề | Không trùng câu, hoàn tác |
| 04 | Kho học liệu, 15 lượt, lộ trình | Quyền, giới hạn lượt |
| 05 | Giao diện học sinh | Điện thoại, trạng thái quyền |
| 07 | Thống kê | Đối chiếu số liệu |
| 08 | Sổ câu sai | Trạng thái, bộ luyện |
| 09 | Lớp, giao bài | Hạn nộp, quyền theo lớp |
| 10 | Tăng tốc, sao lưu | Kết quả không đổi, thử khôi phục |
| 11 | Báo lỗi | Không đổi bài, chặn phát hành |

## Hoàn tác

Giao diện: đảo ngược commit. Database: chạy lại `exam_findings`, `thpt_findings`, `exam_paused` của `20261228140000`, rồi xóa các hàm và ba bảng `private.error_*`. Xóa bảng là mất báo lỗi đã nhận, nên sao lưu trước.

Bước kế: 06 lần B, chạy trên commit của nhiệm vụ này.
