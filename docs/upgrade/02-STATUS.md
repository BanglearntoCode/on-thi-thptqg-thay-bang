# 02 Chuyên đề Vật lý

SHA nền `f3e5581`. Phạm vi: khóa mới `vat-ly-chuyen-de-2026`, dùng lại 700 câu của 25 đề V3 đang có. Đề 27 đến 57 vẫn cất, không đụng tới. **Đã nhập lên Supabase thật ngày 28/12/2026** (thầy đồng ý trong luồng), khớp mọi số đếm, nhập lại ra 0 thay đổi, tất cả ở dạng nháp.

## Kết quả

| Mục | Xong / tổng |
|---|---|
| Bài lý thuyết soạn mới, dạng chữ (mỗi dạng một bài, trừ nhóm "chưa xếp được" KC-99) | 42/42 |
| Câu soạn thêm cho dạng thiếu câu | 51 |
| Bài kiểm tra chuyên đề (Nhiệt, Khí, Từ, Hạt nhân; mỗi bài 18 + 4 + 6 câu) | 4 |
| Câu gán lại dạng sau khi đọc | 6 |

| Tỷ lệ | Giá trị |
|---|---|
| Phủ nội dung chương trình (có bài học, câu luyện, câu đánh giá) | 41/41 |
| Chuẩn hóa bài lý thuyết | 42/42 |
| Câu dùng được, không còn cờ chặn | 676/751 |
| Đã kiểm duyệt, được phát hành | 0/751 |

41/41 tính trên Phụ lục I của **bản dự thảo năm 2022** cho giáo dục thường xuyên. Chưa đọc được toàn văn chương trình môn Vật lí và chưa có văn bản phạm vi thi 2027, nên **chưa công nhận 100%**.

Câu đưa vào bài chuyên đề mang theo hằng số của đề gốc, dữ kiện chung, bảng và hình. Đề gốc chưa xác nhận hằng số thì câu bị chặn phát hành, không mượn hằng số của đề khác.

## Kiểm tra đã chạy

- So chữ số 700 câu V3 với chữ trích từ PDF: 565 khớp. 135 câu máy không so được vì PDF mất công thức; đã xem lại 17 câu với ảnh gốc, đều khớp. **118 câu còn lại không xem lại trong đợt này**, chỉ dựa vào lần đối chiếu khi chuẩn hóa V3.
- 51 câu mới: `check:solutions` 0 lỗi, 33 câu tính lại bằng script đều đúng, 18 câu lý thuyết chỉ đọc lại. 37 ví dụ trong bài học tính lại đều đúng.
- Fixture: hai câu chung đồ thị, chỉ lấy câu thứ hai; hai đề có hai giá trị g; hình mất nhãn trục, bảng đảo cột, đổi đơn vị đều bị phát hiện (`supabase/tests/physics-topics.test.mjs`).
- Diễn tập gói thật trên database tạm: nhập lần hai không đổi gì, khóa luyện đề không đổi, quay lại và áp dụng lại đúng.
- `check` đạt; `npm test` đạt cả 196 bài (1 bài lỗi ở lượt đầu do kỳ vọng sai trong kiểm thử, đã sửa và chạy lại riêng tệp đó); `test:ui` 31/31 (nhóm cần Supabase Local không chạy).
- Xem ở bề rộng 390px: 42 bài học, làm bài và kết quả của 7 câu thật. Không tràn, không lỗi công thức, không hỏng ảnh.

## Còn thiếu

| Việc | Cần gì |
|---|---|
| 75 câu bị chặn (77 vấn đề): 42 cần thầy quyết định, 31 lỗi đề gốc, 3 xem lại hình, 1 thiếu hình | Nhiệm vụ 03 |
| VL26-13-28 thiếu hình và dữ kiện | Trang đề gốc còn đủ hình; bài kiểm tra chuyên đề không dùng câu này |
| 51 câu soạn thêm, 42 bài lý thuyết | Thầy đọc và duyệt |
| Trang chuyên đề chưa có nút luyện ngẫu nhiên | Nhiệm vụ 05 |

## Nhập lên hệ thống thật (chờ thầy đồng ý)

Gói và báo cáo riêng ở thư mục tệp của dự án, `vat-ly/chuyen-de/` (`goi`, `bao-cao/coverage.csv`, `issues.csv`, `manifest.json`).

1. Áp dụng migration `20261228130000_physics_topics.sql`.
2. `npm run import:release -- --package <goi>` để chạy thử, thêm `--apply` để ghi. Khóa, bài học và bài kiểm tra đều ở dạng nháp.
3. Quay lại: `npm run import:release -- --package <goi> --restore`, chạy thử trước rồi thêm `--apply`.

Bước kế: nhiệm vụ 03. Hoàn tác phần mã: đảo ngược commit.

## Phạm vi thi năm 2027 (tra ngày 28/12/2026)

| Nội dung | Nguồn | Tình trạng |
|---|---|---|
| Nội dung thi bám chương trình THPT, "chủ yếu là chương trình lớp 12" | [Quy chế thi, văn bản hợp nhất 02/VBHN-BGDĐT năm 2026, Điều 4](https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/4/02-vbhn-bgddt-kem.pdf) | Đang dùng |
| Vật lý 50 phút: 18 câu nhiều lựa chọn, 4 câu đúng sai, 6 câu trả lời ngắn | [Quyết định 764/QĐ-BGDĐT ngày 08/3/2024](https://luatvietnam.vn/giao-duc/quyet-dinh-764-qd-bgddt-2024-cau-truc-de-thi-ky-thi-tot-nghiep-thpt-tu-2025-302643-d1.html) | Áp dụng cho kỳ thi từ năm 2025 |
| Kỳ thi 2027 giữ ổn định như 2026 | [Báo Chính phủ, 27/11/2026](https://baochinhphu.vn/de-xuat-quy-che-thi-tot-nghiep-trung-hoc-pho-thong-moi-102261127090339597.htm) | Quy chế mới còn là **dự thảo** |

Chưa tìm thấy đề tham khảo 2027 hay ma trận số câu theo từng chuyên đề của Bộ. Các bảng ma trận trên trang luyện thi là do trang đó tự lập, không dùng làm căn cứ. Bốn bài kiểm tra 18 + 4 + 6 câu và bốn chuyên đề lớp 12 của khóa này khớp hai văn bản trên. Độ phủ 41/41 vẫn là **tham chiếu tạm thời**, cần xem lại khi quy chế 2027 được ban hành.
