# Mốc công việc chuẩn hóa học liệu

Cập nhật 28/12/2026.

| Việc | Trạng thái |
|---|---|
| Chuẩn hóa Vật lý 01 đến 26 | Xong, gói V3 đã giao thầy |
| Migration `20261228030000_content_releases.sql` | Viết và kiểm thử xong, **chưa áp dụng lên Supabase thật** |
| Công cụ `npm run import:release` | Xong |
| Thay dữ liệu trên Supabase thật | Chờ thầy chạy theo prompt trong gói giao |
| Thầy duyệt câu | Chưa bắt đầu |
| Vật lý 27 đến 57 | Chưa chuẩn hóa. Sẽ cất đi khi áp dụng V3 |
| Toán | Luồng riêng |

## Làm tiếp

1. Sao lưu, áp dụng migration, chạy thử, ghi, đếm lại, theo prompt `PROMPT_CAP_NHAT_WEB.md` trong gói giao.
2. Đứt giữa chừng: chạy lại đúng lệnh `--apply`. Phần đã ghi được bỏ qua.
3. Đổi ý: `npm run import:release -- --package <gói> --restore`, đọc kết quả, rồi thêm `--apply`.
4. Sửa vài câu trong gói: `--only VL26-07,VL26-10-12`.
5. Làm tiếp đề 27 trở đi: tạo gói mới cùng định dạng, mã phát hành mới, nhập với `--keep-others`.
