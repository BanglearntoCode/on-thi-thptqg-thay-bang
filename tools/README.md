# Công cụ

| Tệp | Lệnh | Việc |
|---|---|---|
| `dev-server.mjs` | `npm run dev` | Chạy website trên máy, chỉ phục vụ `public/` |
| `check.mjs` | `npm run check` | Kiểm tra tĩnh dự án |
| `build-seed.mjs` | `npm run seed:build` | Sinh danh mục môn cho database từ `subjects.js` |
| `import-content.mjs` | `npm run import` | Nhập gói học liệu và ảnh vào Supabase, mặc định chạy thử |
| `import-english.mjs` | `npm run import:english` | Nhập gói đề Tiếng Anh, mặc định chạy thử |
| `import-math.mjs` | `npm run import:math` | Nhập gói đề Toán và ảnh, mặc định chạy thử. Gói chứa đáp án, không commit |
| `import-lessons.mjs` | `npm run import:lessons` | Nhập bài lý thuyết Toán dạng chữ và hình, mặc định chạy thử, hoàn tác bằng `private.undo_lessons`. Bài không commit |
| `import-physics.mjs` | `npm run import:physics` | Nhập gói Vật lý kèm ảnh đối chiếu, mặc định chạy thử |
| `configure.mjs` | `npm run configure` | Ghi địa chỉ Supabase vào `runtime.js` và CSP |
| `backup.mjs`, `restore.mjs` | `npm run backup`, `npm run restore` | Sao lưu có mã hóa ra thư mục ngoài, khôi phục vào project trống, mặc định chạy thử |
| `site-config.mjs` | | Phần dùng chung của hai lệnh `dev` và `configure` |

Công cụ nào ghi lên Supabase phải mặc định là dry-run.
