# Mốc công việc chuẩn hóa học liệu

Cập nhật 28/12/2026.

| Việc | Trạng thái |
|---|---|
| Chuẩn hóa Vật lý 01 đến 26 | Xong, gói V3 đã giao thầy |
| Migration `20261228030000_content_releases.sql` | Đã áp dụng lên Supabase thật ngày 28/12/2026, 196 hàm khớp bản kiểm thử |
| Công cụ `npm run import:release` | Xong |
| Thay dữ liệu trên Supabase thật | Xong ngày 28/12/2026. Mọi mục đối chiếu khớp, chạy lại thêm 0 và đổi 0. Bản sao lưu ở schema `backup_20261228_vat_ly` |
| Thầy duyệt câu | Chưa bắt đầu |
| Vật lý 27 đến 57 | Chưa chuẩn hóa. Đã cất, không xóa |
| Toán: mã hiển thị, công cụ, migration `20261228100000_thpt_replace_set.sql` | Xong trong mã, chưa áp dụng lên Supabase thật |
| Toán: chạy thử với gói 55 đề và chuyên đề | Xong, khớp số liệu mong đợi |
| Toán: sao lưu | Xong, schema `backup_20261228_toan` |
| Toán: nhập thật | Chờ thầy đồng ý |
| Toán đang chờ chuyển đổi và thêm đáp án, sẽ tạm ẩn khi nhập thật | 75 đề `TOAN-TT01` đến `TOAN-TT75`; chuyên đề 05, 08 đến 13; câu 141 đến 185 của chuyên đề 07 (đề ẩn `TOAN-CD07-AN`) |

## Làm tiếp

1. Thầy duyệt câu, xác nhận hằng số và quyền dùng tài liệu từng đề, rồi mở đề và khóa.
2. Đứt giữa chừng: chạy lại đúng lệnh `--apply`. Phần đã ghi được bỏ qua.
3. Đổi ý: `npm run import:release -- --package <gói> --restore`, đọc kết quả, rồi thêm `--apply`.
4. Sửa vài câu trong gói: `--only VL26-07,VL26-10-12`.
5. Làm tiếp đề 27 trở đi: tạo gói mới cùng định dạng, mã phát hành mới, nhập với `--keep-others`.

## Làm tiếp phần Toán

1. Gộp mã, chờ Cloudflare cập nhật, áp dụng migration, chạy lệnh nhập ở [MATH_2026_IMPORT.md](MATH_2026_IMPORT.md) với `--replace-set --apply`, rồi chạy lại không có `--apply`: phải ra 0 thay đổi.
2. Thầy duyệt đáp án từng đề, rồi mở hai khóa Toán.
3. Phần đang ẩn: chờ gói sau, nhập bằng `--unhide`.
