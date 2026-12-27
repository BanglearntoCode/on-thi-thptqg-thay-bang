# Supabase

Chưa có Supabase project. Thư mục này mới là khung cho giai đoạn 1; thiết kế ở `docs/DATABASE.md`.

| Thư mục | Chứa |
|---|---|
| `migrations/` | Thay đổi database, tạo bằng `supabase migration new`. Không sửa tệp đã chạy |
| `functions/` | Edge Functions; mã dùng chung đặt ở `functions/_shared/` |
| `seed/` | Dữ liệu khởi tạo. Danh mục môn sinh từ `public/assets/js/config/subjects.js`, không gõ tay |
| `tests/` | Kiểm thử RLS và hàm bằng dữ liệu giả |

Không dùng Supabase project của website tiếng Anh. `supabase init` sẽ tạo `config.toml` khi bắt đầu giai đoạn 1.
