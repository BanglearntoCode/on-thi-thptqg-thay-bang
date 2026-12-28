# 03 Kiểm tra đủ điều kiện và thay câu lỗi

SHA nền `aed70a9`. Phạm vi: 25 đề Vật lý (01 đến 26, không có đề 15), 49 đề MH và chuyên đề Toán đang dùng. Đề đang cất không xử lý. **Chưa ghi gì lên Supabase thật.**

## Kết quả

| Mục | Xong / tổng |
|---|---|
| Câu Vật lý có cờ chặn đã phân loại | 75/75: 52 cần thay, 19 câu đề đúng chỉ sai đáp án nguồn, 4 chỉ là ghi chú |
| Câu Vật lý đã có câu thay | 51/52 |
| Câu chuyên đề Toán đề lỗi, không giải được | 8/8 có câu biên soạn thay |
| Đề Vật lý đủ kỹ thuật (trên database tạm, sau khi thay) | 25/25 |
| Đề Vật lý đủ điều kiện đưa thầy duyệt | 11/25 (trước khi thay: 5) |
| Đề Toán MH đủ kỹ thuật và đủ điều kiện đưa thầy duyệt | 49/49 |
| Đề đủ điều kiện phát hành | 0, vì chưa đáp án nào được thầy duyệt |

- 142 câu Toán MH đã được thay từ trước không làm lại.
- Câu thay Vật lý lấy từ đề đang cất, cùng dạng, cùng kiểu trả lời, không trùng với câu nào trong đề nhận. Cả 51 câu đã đối chiếu với đề gốc: 32 câu bằng máy, 19 câu xem ảnh gốc.
- Câu thay Toán tự biên soạn, giữ mã và vị trí, cùng dạng và mức độ, đáp án tính lại bằng script. Luôn chờ thầy duyệt.

## Đã làm

- Hàm đánh giá chung cho hai luồng (`admin_readiness`, `admin_course_readiness`): lý do theo từng mã câu, chia ba mức kỹ thuật, duyệt, phát hành.
- `npm run replace:questions`: lập kế hoạch thay, chạy thử, ghi, hoàn tác từng đề. Chạy lại không đổi thêm. Nhập lại gói không đè câu đã thay.
- Bài học sinh đã làm giữ nguyên câu, đáp án, lời giải lúc làm, kể cả khi câu Toán hoặc Tiếng Anh bị sửa. Sửa nội dung thì đáp án đã duyệt về lại "chờ duyệt".
- Câu thiếu lời giải hoặc trùng trong cùng đề chặn phát hành lần mới. Đề đã mở không bị đóng.
- Công cụ dựng gói Toán nhận `--replacements`, chỉ thay được câu mà bản gốc ghi là không giải được.

## Kiểm tra đã chạy

- `npm run check` đạt. `npm test` đạt cả 208 bài (1 bài lỗi lượt đầu do kỳ vọng sai trong kiểm thử mới, đã sửa và chạy lại riêng tệp đó). `public/` không đổi nên không chạy lại kiểm thử giao diện.
- Diễn tập gói thật trên database tạm: thay 51 câu, chạy lại bỏ qua 51, hoàn tác đề 01 chỉ đổi đề 01. Gói Toán nhập, quay lại, nhập lại đúng.

## Còn thiếu

| Việc | Cần gì |
|---|---|
| VL26-12-25 (dạng KC-03) | Không có câu thay cùng dạng. Cần thầy đưa một câu, hoặc cho phép soạn mới |
| 19 câu Vật lý đáp án nguồn sai | Thầy xác nhận đáp án tính lại |
| 51 câu Vật lý và 8 câu Toán thay | Thầy đọc và duyệt |
| VL26-19-26 và 19-27 gần giống nhau | Có sẵn trong đề gốc, chỉ cảnh báo |

## Ghi lên hệ thống thật (chờ thầy đồng ý)

Kế hoạch, bảng trước và sau nằm ở thư mục tệp riêng: `vat-ly/thay-cau/`, `toan-2026/chuyen-de/thay-cau/`. Gói Toán trước khi thay ở `goi-v2/de-truoc-thay-cau`.

1. Áp dụng migration `20261228140000_exam_readiness.sql`, sau các migration trước nó.
2. Lập lại kế hoạch trên database thật, vì phiên bản câu ở đó khác database tạm: `npm run replace:questions`. Xem bản chạy thử rồi mới thêm `--apply`.
3. Hoàn tác theo từng đề cũng bằng lệnh này, xem đầu tệp `tools/replace-questions.mjs`.

Bước kế: nhiệm vụ 04. Hoàn tác phần mã: đảo ngược commit.
