# Supabase

Thiết kế ở `docs/DATABASE.md`, project đang dùng ở `docs/PROJECT_STATUS.md`. Chạy trên máy: `npx supabase start`, rồi đặt `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` theo `npx supabase status` và `npm run dev`.

| Thư mục | Chứa |
|---|---|
| `migrations/` | Thay đổi database, chạy theo thứ tự tên. Không sửa tệp đã chạy trên Supabase |
| `functions/` | `sao-luu`: giao bản sao lưu đã mã hóa cho Apps Script (Q149), đưa lên với `verify_jwt = false` vì hàm tự kiểm tra mã truy cập. Mọi xử lý khác nằm trong hàm SQL (Q26) |
| `seed/` | Dữ liệu khởi tạo. Danh mục môn sinh từ `public/assets/js/config/subjects.js` bằng `npm run seed:build`, không gõ tay |
| `tests/` | Kiểm thử RLS và hàm bằng dữ liệu giả |

Không dùng Supabase project của website tiếng Anh. `config.toml` là cấu hình cho máy phát triển; cài đặt API của project thật phải chỉ mở schema `public`.
