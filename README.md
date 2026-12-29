# Ôn thi THPTQG cùng thầy Trần Bằng

Website luyện thi tốt nghiệp THPT cho mười môn: Toán, Vật lý, Hóa học, Sinh học, Lịch sử, Địa lý, Tiếng Anh, Giáo dục kinh tế và pháp luật, Tin học, Công nghệ.

Đã có hai khóa Toán (theo chuyên đề và luyện đề), làm bài và chấm trên máy chủ, sổ tay câu sai, trang quản trị và trang giáo viên. Học liệu chỉ mở sau khi thầy duyệt. Tình trạng mới nhất ở [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Chạy trên máy

Cần [Node.js](https://nodejs.org) 22.9 trở lên.

```bash
git clone https://github.com/BanglearntoCode/on-thi-thptqg-thay-bang
cd on-thi-thptqg-thay-bang
npm install
npm run dev
```

Mở http://localhost:8000. Dừng bằng `Ctrl + C`.

Không mở tệp HTML bằng cách bấm đúp: trình duyệt chặn ES Modules khi không có máy chủ.

## Các lệnh

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy website tại http://localhost:8000. Đổi cổng bằng biến `PORT` |
| `npm run check` | Kiểm tra danh mục môn, cấu trúc thư mục, liên kết, secret, tệp cấm |
| `npm test` | Kiểm thử môn học, máy chủ local, schema câu hỏi, `.gitignore`, cấu trúc và quyền của database |
| `npm run test:ui` | Kiểm thử trên Chromium ở bốn cỡ màn hình. Lần đầu chạy `npm run test:ui:install` |
| `npm run import` | Nhập gói học liệu, mặc định chỉ chạy thử. Xem [docs/MATH_2026_IMPORT.md](docs/MATH_2026_IMPORT.md) |
| `npm run import:english -- --package <thư mục>` | Nhập gói đề Tiếng Anh, mặc định chỉ chạy thử. Xem mục dưới |
| `npm run import:math -- --package <goi-toan> --images <anh>` | Nhập gói đề Toán và ảnh, mặc định chỉ chạy thử |
| `npm run configure` | Ghi địa chỉ Supabase trong `.env` vào website trước khi đưa lên mạng |

## Đề Tiếng Anh

Thêm hoặc sửa đề: đặt hai tệp cùng tên vào `du-lieu/de/` và `du-lieu/dap-an/` trong gói, chạy thử rồi thêm `--apply` để ghi. Nhập lại không tạo trùng, không đổi trạng thái đề và không ghi đè đáp án đã duyệt.

```bash
npm run import:english -- --package ../goi-du-lieu --only TA26-46
npm run import:english -- --package ../goi-du-lieu --only TA26-46 --apply
```

Gói có đáp án, nên để ngoài kho mã. Sao lưu: giữ gói gốc, và xuất database bằng `npx supabase db dump --data-only` vì gói miễn phí không tự sao lưu bài làm và đáp án đã sửa.

## Cấu trúc

```
public/                     Toàn bộ những gì trình duyệt được phép tải
  index.html                Trang chủ
  mon-hoc.html              Template chung cho mọi môn: mon-hoc.html?mon=toan
  quyen-rieng-tu.html        Quyền riêng tư, Google yêu cầu có khi mở đăng nhập
  admin/, teacher/          Khu quản trị và giáo viên
  khoa-hoc, chuyen-de, ly-thuyet, lam-bai, ket-qua, hoc-tap.html   Các trang học
  de-thi, lam-de, ket-qua-de, luyen-tap, on-chuyen-de.html  Đề và chuyên đề của bộ thpt_* (Tiếng Anh, Toán)
  assets/js/config/         Cấu hình website và danh mục môn học
  assets/js/repositories/   Truy cập dữ liệu
  assets/js/services/       Quy tắc nghiệp vụ phía giao diện
  assets/js/components/     Thành phần giao diện
  assets/js/pages/          Mã khởi động của từng trang
supabase/                   Migration, Edge Function, seed, kiểm thử database
content/<môn>/              Học liệu trên máy, không lên GitHub
schemas/                    Định dạng câu hỏi, đáp án, lời giải, tài liệu nguồn
tools/                      Máy chủ local, kiểm tra, công cụ học liệu
tests/                      Kiểm thử
docs/                       Tài liệu
```

## Tài liệu

| Tệp | Nội dung |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Quy tắc bắt buộc cho mọi phiên làm việc |
| [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) | Đã làm gì, chưa làm gì |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Các quyết định và lý do |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Kiến trúc tổng thể |
| [docs/DATABASE.md](docs/DATABASE.md) | Thiết kế database |
| [docs/QUESTION_SCHEMA.md](docs/QUESTION_SCHEMA.md) | Định dạng câu hỏi |
| [docs/IMPORT_PIPELINE.md](docs/IMPORT_PIPELINE.md) | Quy trình từ PDF tới câu hỏi |
| [docs/CONTENT_FORMAT.md](docs/CONTENT_FORMAT.md) | Định dạng gói học liệu cho môn tiếp theo |
| [docs/MATH_2026_IMPORT.md](docs/MATH_2026_IMPORT.md) | Cách nhập và đối chiếu hai khóa Toán |
| [docs/loi-du-lieu.md](docs/loi-du-lieu.md) | Câu Tiếng Anh cần thầy xem lại |
| [docs/TEST_REPORT_MATH.md](docs/TEST_REPORT_MATH.md) | Báo cáo kiểm thử |
| [docs/SECURITY.md](docs/SECURITY.md) | Quy tắc bảo mật |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Các giai đoạn tiếp theo |

## Bản quyền phông chữ

Be Vietnam Pro dùng theo SIL Open Font License, xem `public/assets/fonts/OFL.txt`. KaTeX và supabase-js dùng theo giấy phép MIT, đặt trong `public/assets/vendor/`.
