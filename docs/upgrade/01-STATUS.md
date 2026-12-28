# 01 Chuyên đề Toán

SHA nền `9c3fea0`. Phạm vi: khóa `toan-theo-chuyen-de-2026`. Không xử lý đề TT đang lưu trữ. **Đã nhập lên Supabase thật ngày 28/12/2026** (thầy đồng ý trong luồng), gói đã gồm 8 câu thay của nhiệm vụ 03: thêm 30, đổi 621, giữ nguyên 477 câu; tải 147 ảnh; nhập lại ra 0 thay đổi. 7 chuyên đề mới đưa về ở dạng nháp. Bản chụp để quay lại: `toan-2026/hoan-tac/` ngoài Git.

## Kết quả

| Mục | Xong / tổng |
|---|---|
| Câu chuyên đề đang ẩn đã thành chữ, công thức, bảng, có lời giải (CD07 câu 141 đến 185, CD08 đến CD13) | 621/621 |
| Trong đó: chắc chắn / cần thầy xác nhận / đề lỗi, chưa có đáp án | 581 / 32 / 8 |
| Hình cắt riêng của 621 câu | 150 |
| Câu biên soạn thêm cho 6 dạng thiếu bài luyện (CD01, 02, 03, 04, 13) | 30 |
| Bài lý thuyết dạng chữ biên soạn thêm cho 6 dạng chưa có bài | 6 |

Bốn tỷ lệ tách riêng, tính trên khóa chuyên đề sau khi nhập và 49 đề MH (2.294 câu, 47 bài):

| Tỷ lệ | Giá trị |
|---|---|
| Phủ chương trình (dạng có đủ bài học, luyện, đánh giá) | 55/60 |
| Chuẩn hóa câu hỏi, không tính 147 câu trùng và 8 câu đề lỗi | 2.139/2.294 |
| Chuẩn hóa bài lý thuyết (41 bài cũ còn là ảnh trang) | 6/47 |
| Đã kiểm duyệt, được phát hành | 0/2.294 |

Vì vậy **chưa công nhận 100%**.

## Kiểm tra đã chạy

- `check:solutions`: 0 lỗi định dạng, công thức KaTeX và khớp đáp án với từng phương án trên 621 câu.
- So chữ số của bản chép với chữ trích từ PDF trong database (chỉ đọc): 570/621 câu khớp hoàn toàn. 51 câu còn lại đã xem từng câu, chỗ lệch do số nằm trong hình hoặc bảng, hoặc do phần sửa đã ghi chú. Dấu trừ, π, ∞ khớp; ký hiệu căn không trích được từ PDF nên chỉ xem bằng mắt.
- Ba lỗi cố ý (thiếu câu nhưng đủ tổng, bỏ `x ≠ 0`, đổi cận tích phân) đều bị phát hiện: `tests/unit/math-package.test.mjs`.
- Diễn tập với dữ liệu đầy đủ trên database tạm: thêm 30 câu, cập nhật 621, giữ nguyên 477; nhập lần hai không đổi gì; không trùng mã; đề MH không đổi; bài làm cũ của CD07, CD08 còn xem được; quay lại bản chụp đúng nội dung, trạng thái ban đầu.
- `check` đạt, `npm test` 182/182, `test:ui` 31/31 (nhóm cần Supabase Local không chạy). Hiển thị thử 6 câu và 2 bài học thật ở bề rộng 390px.

## Còn thiếu

| Việc | Cần gì |
|---|---|
| Giới hạn của hàm số; Hàm số liên tục (lớp 11) | Tài liệu nguồn của thầy không có, cần thầy gửi hoặc đồng ý biên soạn |
| CD04-01, CD13-01, CD13-02 chưa có câu trong đề đánh giá | Bổ sung khi có đề mới |
| 8 câu đề lỗi: CD07-Q155; CD08-Q025, Q133, Q211, Q212; CD10-Q079; CD12-Q055; CD13-Q036 | Nhiệm vụ 03 hoặc bản gốc đúng |
| 41 bài lý thuyết còn là ảnh trang | Chuyển thành chữ ở đợt sau |
| Bài lý thuyết CD04-LT01 in "(P) ⊂ (Q)" ở dấu hiệu nhận biết hai mặt phẳng vuông góc | Thầy xác nhận là lỗi in của "(P) ⊥ (Q)" |
| Phạm vi thi năm 2027 và yêu cầu cần đạt từng mục | Chưa có văn bản; mới đối chiếu tên nội dung trong Thông tư 32/2018 |

## Nhập lên hệ thống thật (chờ thầy đồng ý)

Gói và báo cáo riêng ở thư mục tệp của dự án, `toan-2026/chuyen-de/` (`goi-v2`, `bao-cao/coverage.csv`, `issues.csv`, `manifest.json`).

1. Áp dụng migration `20261228120000_thpt_import_snapshot.sql`.
2. `npm run import:math -- --package <goi-v2> --images <anh>` để chạy thử, thêm `--unhide --apply` để ghi. **Không dùng `--replace-set`.**
3. CD01 đến CD04, CD07 đang ở trạng thái mở nên câu mới hiện ngay cho người có quyền (hiện chưa ai có). CD05, CD08 đến CD13 về bản nháp.
4. Quay lại: `npm run import:math -- --restore-snapshot <bản chụp> --apply`.

Bước kế: nhiệm vụ 02. Hoàn tác phần mã: đảo ngược commit.

## Bổ sung 28/12/2026: bài lý thuyết dạng chữ, câu còn thiếu

| Việc | Số lượng |
|---|---|
| Bài lý thuyết chuyển từ ảnh sang chữ, công thức, bảng | 41 |
| Bài biên soạn mới: Giới hạn của hàm số, Hàm số liên tục (chuyên đề 02) | 2 |
| Hình cắt riêng trong bài | 44 |
| Câu biên soạn cho chuyên đề 05 (trước đó không có câu nào) | 20 |
| Câu biên soạn cho dạng CD13-01, CD13-02 | 6 |

Cả 49 bài lý thuyết Toán đều là chữ, 13 chuyên đề đều mở. CD04-01 đã có 13 câu luyện nên không soạn thêm. Trang học ghi rõ bài nào chép từ tài liệu, bài nào biên soạn. Mỗi bài chép có thêm một ví dụ và một lỗi hay gặp, ghi "(biên soạn thêm)".

**Chỗ in sai trong tài liệu đã sửa khi chép:** CD01-LT01 dấu của cot a trừ cot b; CD02-LT02 kí hiệu tổng cấp số nhân lùi vô hạn và điều kiện q khác 1; CD03-LT01 giá trị e và điều kiện a dương của căn; CD04-LT01 điều kiện hai mặt phẳng vuông góc, đường vuông góc mặt phẳng; CD04-LT02 mặt phẳng của góc nhị diện; CD05-LT02 định lí bắt tay (số cạnh, không phải số đỉnh); CD07-LT01 tách biến cố độc lập và biến cố bất kì; CD08-LT01 điều kiện đơn điệu trên khoảng; CD08-LT02 dấu của a; CD09-LT02 tọa độ điểm theo ba vectơ đơn vị; CD09-LT03 tích có hướng bằng vectơ không; CD10-LT03 thiếu bình phương trong thể tích; CD12-LT01 điều kiện vuông góc và cắt nhau; CD13 ghi chú về đỉnh bậc 2.

**Kiểm tra:** 2.182 công thức vẽ không lỗi. 43 bài xem ở 1.100 px và 375 px không tràn trang; sau đó đổi cách in đậm đề mục, chỉ xem lại ở khổ máy tính. Đáp số 20 câu chuyên đề 05 và 6 câu chuyên đề 13 đã tính lại bằng script. Chưa có giáo viên đọc lại. Trên database thật: chạy lại công cụ nhập báo 43 bài giữ nguyên, 44/44 hình có trong kho, 9 lượt làm cũ không đổi.

**Hoàn tác:** `select private.undo_lessons('bai-hoc-chu-2026-12-28');` trả bài ảnh cũ, `select private.undo_batch('toan-cau-bien-soan-2026-12-28');` đưa 26 câu và chuyên đề 05 về nháp. Bản chụp trước khi thay: `toan-2026/hoan-tac/truoc-bai-hoc-chu-2026-12-28.json`.
