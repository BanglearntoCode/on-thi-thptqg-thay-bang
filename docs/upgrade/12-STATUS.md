# 12 Mở Toán và Vật lý (prompt bổ sung 28/12/2026)

Mã trước khi làm: `4365234`. Project Supabase: `xjiaogrnzhjfssmfkdhj`.

Thầy yêu cầu bật đề lên, không giải lại từng câu, câu lỗi Vật lý thì thay bằng câu cùng dạng (Q80).

## Đã làm trên hệ thống thật

| Việc | Số lượng |
|---|---|
| Đáp án Toán chuyển sang đã duyệt | 2.158 (tổng cộng 2.294 câu đang mở) |
| Đề Toán đang mở | 49 đề, 12 trong 13 chuyên đề |
| Câu Toán trùng trong cùng chuyên đề, thay bằng câu soạn mới | 9 |
| Câu Toán sửa lỗi in rõ ràng, giữ đáp án | 6 |
| Câu Vật lý lỗi được thay bằng câu cùng dạng | 51 |
| Câu Vật lý sửa đơn vị in nhầm (VL26-12-25, pm thành μm) | 1 |
| Câu Vật lý chuyển sang đã duyệt | 673 |
| Đề Vật lý đã mở | 25 đề, 1 đề tự tạo, 4 bài kiểm tra |
| Bài lý thuyết Vật lý đã mở | 42 |

19 câu Vật lý có khóa in trong nguồn nghi sai dùng đáp án đã tính lại, không dùng khóa nguồn.

## Kiểm tra

- `npm run check` đạt, `npm test` 254/254 đạt.
- Trên database thật, trong giao dịch luôn hủy: tài khoản thử chưa có quyền bị chặn ở cả hai môn; có quyền thì làm đúng hết cả 49 đề Toán đều được 10 điểm, cả 30 bài Vật lý đều được điểm tối đa; bài Vật lý nào nộp xong cũng có lời giải; mở được 42 bài lý thuyết Vật lý và 12 chuyên đề Toán. Nội dung gửi khi chưa nộp không chứa đáp án hay lời giải. Sau khi hủy không còn tài khoản thử.
- Không còn lỗi chặn ở đề đang mở.

Phép thử này chứng minh máy chấm đúng theo đáp án đang lưu. Nó không chứng minh đáp án đang lưu là đúng.

## Còn vướng

- Đáp án duyệt theo đợt chưa có người đọc lại từng câu. Toán mới giải độc lập đối chiếu 327 câu, khớp cả 327. Vật lý dựa vào khóa nguồn và lời giải đã có.
- Khoảng 20 câu Toán có hai cách hiểu đã ghi chú ở `review_note` (bắt đầu bằng "Cần thầy xác nhận").
- Ba câu CD07 số 122, 181, 184 gần như cùng một đề, chỉ khác hình.
- Đã xong sau đó trong ngày: chuyên đề Toán 05 có 20 câu và đã mở, 41 bài lý thuyết đã thành chữ ([01-STATUS.md](01-STATUS.md)).
- Hai khóa Toán cũ dạng ảnh: khoảng 3.860 trong 3.916 câu không có đáp án, không chấm được, giữ nháp.

## Hoàn tác

`select private.undo_batch('toan-2026-12-28');` và `select private.undo_batch('vat-ly-2026-12-28');` đưa đề, bài và đáp án về trạng thái cũ. Đề đã có người làm được cất, không về nháp, bài làm giữ nguyên. Câu Vật lý đã thay hoàn tác bằng `npm run replace:questions -- --undo`. Câu Toán lấy lại bản cũ ở trang quản trị.

## Số liệu trên trang quản trị

Tab Quản lý học liệu có khung "Tổng quan và lịch sử học liệu của môn": số câu đang mở, nháp, lưu trữ; đã thành chữ, có đáp án, đã duyệt; tách câu có người duyệt, câu duyệt cả loạt theo quyền chủ dự án giao, câu có sẵn đáp án khi nhập; từng chuyên đề; câu nên xem lại có đường dẫn; 30 thay đổi gần nhất. Migration `20261228250000_library_report.sql`, chỉ đọc, đã áp dụng thật.
