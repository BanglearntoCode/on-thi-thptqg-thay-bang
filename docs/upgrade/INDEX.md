# Tiến độ gói nâng cấp 12 prompt

Phiên mới đọc: tệp này, [RULES.md](RULES.md), [BASELINE.md](BASELINE.md), rồi prompt và `NN-STATUS.md` của nhiệm vụ đang làm.

| Thứ tự | Nhiệm vụ | Cần trước | Trạng thái |
|---|---|---|---|
| 1 | 00 Khởi động, quy tắc | | Xong, từ `c2daf3d` |
| 2 | [01 Chuyên đề Toán](01-STATUS.md) | 00 | Xong 28/12/2026: 13 chuyên đề đã mở, 1.242 câu, 49 bài lý thuyết dạng chữ |
| 3 | [02 Chuyên đề Vật lý](02-STATUS.md) | 00 | Đủ 42 bài lý thuyết, 4 bài kiểm tra, gói đã diễn tập; 75 câu có cờ chuyển sang 03; đã nhập thật 28/12/2026 |
| 4 | [03 Thay câu lỗi](03-STATUS.md) | 01, 02 | 75 câu Vật lý và 8 câu Toán đã phân loại, 59 câu có câu thay; đã ghi thật 28/12/2026 |
| 5 | [04 Quản trị, 15 lượt, mở khóa](04-STATUS.md) | 03 | Xong, đã áp dụng thật 28/12/2026 |
| 6 | 05 Giao diện học sinh | 04 | Xong, đã gộp PR 22 ([05-STATUS](05-STATUS.md)) |
| 7 | [06 Nghiệm thu lần A](06-STATUS.md) | 05 | Xong, 36/36 ca đạt; Toán và Vật lý chưa đủ điều kiện vì chờ duyệt đáp án |
| 8 | [07 Thống kê](07-STATUS.md) | 04, 06A | Xong, đã gộp PR 24 |
| bổ sung | [12 Mở Toán, Vật lý](12-STATUS.md) | 03, 04 | Xong 28/12/2026 |
| 9 | [08 Sổ câu sai](08-STATUS.md) | 04, 07 | Xong 28/12/2026 |
| 10 | [09 Lớp học, giao bài](09-STATUS.md) | 04, 07 | Xong 28/12/2026, migration đã áp dụng thật |
| 11 | [10 Vận hành, sao lưu](10-STATUS.md) | 04 đến 09 | Xong 28/12/2026; chưa có bản sao lưu thật, chờ thầy chọn nơi lưu |
| 12 | [11 Báo lỗi câu hỏi](11-STATUS.md) | 03, 04 | Xong 28/12/2026, migration đã áp dụng thật |
| 13 | [06 Nghiệm thu lần B](06-STATUS-B.md) | 11 | Xong 28/12/2026, 59/59 ca đạt |
| 14 | [13 Bài thử, đề miễn phí, khung ba khu](13-STATUS.md) | 12 | Xong 29/12/2026, 5 phần, migration đã áp dụng thật |

Thầy Bằng yêu cầu làm lần lượt cả gói và báo cáo sau mỗi prompt, nên làm tiếp prompt sau không cần chờ. Mọi nhiệm vụ dùng nhánh `claude/project-thread-bwjow3`.

**Bước kế:** không còn nhiệm vụ trong gói. Việc cần thầy: chọn nơi giữ bản sao lưu, xem 25 câu Toán có ghi chú.

## Nguồn học liệu riêng

Trong thư mục tệp của dự án (`/mnt/project-files/`), không có trong Git. Giải nén vào thư mục tạm ngoài kho mã.

| Tệp | Dùng cho |
|---|---|
| `goi-toan.zip` | Bộ Toán đang dùng: đề, đáp án đề xuất, lời giải, 1.965 ảnh, `math-needs-review.csv` |
| `toan-2026/chatgpt/toan-ca-bo-191-dot.zip` | Ảnh câu hỏi của toàn bộ 3.914 câu Toán, gồm phần đang ẩn |
| `toan-anh.zip` | Ảnh gốc từng câu và trang lý thuyết của bộ Toán cũ |
| `toan-2026/chuyen-de/` | Lời giải 651 câu, 6 bài học, gói nhập v2, bảng độ phủ, sổ đối chiếu của nhiệm vụ 01; `bai-hoc-chu/` 43 bài dạng chữ kèm hình, `cau-them/` 26 câu biên soạn |
| `toan-2026/hoan-tac/` | Tệp trạng thái để hoàn tác lần thay bộ Toán |
| `vat-ly/database-moi/VatLy_2026_V3.zip` | Vật lý V3: SQLite, hình, báo cáo |
| `vat-ly/chuyen-de/` | Bài lý thuyết, câu soạn thêm, gói nhập, bảng độ phủ của nhiệm vụ 02 |
| `DoiChieu_V2.zip` | Ảnh gốc đề và lời giải Vật lý, đủ 56 đề |

Phạm vi thi 2027: xem cuối [02-STATUS.md](02-STATUS.md). Còn thiếu toàn văn chương trình môn Toán, Vật lý để đối chiếu từng yêu cầu cần đạt.

## Kiểm tra chỉ đọc và chạy thử

```bash
npm ci
npm run check
npm test                 # database tạm trong bộ nhớ, dữ liệu giả ở tests/fixtures
npm run test:ui          # trình duyệt, dữ liệu giả
npm run import:math -- --package <gói> --images <gói>/anh       # cần .env; không có --apply thì không ghi
```

Không có `.env` thì mở gói bằng SQLite ở chế độ chỉ đọc hoặc nhập vào database tạm qua `createDatabase()` trong `supabase/tests/database.mjs`.
