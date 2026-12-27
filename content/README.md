# Học liệu theo môn

Tệp trong thư mục này **không lên GitHub** và **không được website phục vụ**. Chỉ khung thư mục, tệp này và `manifests/*.source.json` được commit.

| Thư mục | Chứa |
|---|---|
| `raw/` | PDF, Word gốc. Không sửa |
| `extracted/` | Chữ và hình lấy ra theo từng trang |
| `normalized/` | Câu hỏi, đáp án, lời giải theo `schemas/`, ở các tệp riêng |
| `review/` | Báo cáo kiểm tra và câu chờ duyệt |
| `approved/` | Câu đã duyệt, sẵn sàng import |
| `media/` | Hình, đồ thị, bản đồ |
| `manifests/` | Thông tin tài liệu nguồn |

Quy trình: `docs/IMPORT_PIPELINE.md`.
