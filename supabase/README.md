# Supabase

Chưa có Supabase project. Database đã viết xong và kiểm thử trên máy bằng `npm run test:db`; thiết kế ở `docs/DATABASE.md`.

| Thư mục | Chứa |
|---|---|
| `migrations/` | Thay đổi database, chạy theo thứ tự tên. Không sửa tệp đã chạy trên Supabase |
| `functions/` | Edge Functions; mã dùng chung đặt ở `functions/_shared/` |
| `seed/` | Dữ liệu khởi tạo. Danh mục môn sinh từ `public/assets/js/config/subjects.js` bằng `npm run seed:build`, không gõ tay |
| `tests/` | Kiểm thử RLS và hàm bằng dữ liệu giả |

Không dùng Supabase project của website tiếng Anh. `config.toml` là cấu hình cho máy phát triển; cài đặt API của project thật phải chỉ mở schema `public`.
