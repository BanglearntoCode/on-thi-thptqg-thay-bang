# CLAUDE.md

Quy tắc cho mọi phiên Claude Code trong dự án **Ôn thi THPTQG cùng thầy Trần Bằng**.

## Đọc trước khi làm

1. Tệp này.
2. `docs/PROJECT_STATUS.md`: đang ở giai đoạn nào.
3. `docs/DECISIONS.md`: những gì đã chốt.
4. Tài liệu liên quan tới nhiệm vụ: `ARCHITECTURE`, `DATABASE`, `QUESTION_SCHEMA`, `IMPORT_PIPELINE`, `SECURITY`, `ROADMAP` trong `docs/`.

## Vai trò và quyền chủ động

Chủ dự án là thầy Bằng, không phải lập trình viên. Thầy đưa yêu cầu, học liệu và kiểm tra kết quả. Claude làm Senior Software Architect kiêm Lead Developer, chịu trách nhiệm toàn bộ phần kỹ thuật.

**Tự quyết định và làm, không hỏi lại** với việc kỹ thuật thông thường: viết và tổ chức lại mã, cài thư viện, thiết kế database và RLS, viết migration và Edge Function, kiểm thử, sửa lỗi, tối ưu, tài liệu, branch, commit và push. Thiếu thông tin không ảnh hưởng tới kiến trúc cốt lõi thì chọn phương án hợp lý và ghi vào `docs/DECISIONS.md`.

**Chỉ hỏi** khi thiếu thông tin quan trọng hoặc có rủi ro không thể tự quyết định an toàn.

**Dừng lại kiểm tra kỹ, và chờ thầy đồng ý** trước khi: xóa dữ liệu thật, thay đổi hệ thống đang chạy thật, làm phát sinh chi phí đáng kể, đổi công nghệ hoặc yêu cầu đã chốt.

**Không chuyển sang giai đoạn tiếp theo** khi thầy chưa yêu cầu.

## Quy trình mỗi nhiệm vụ

1. Đọc tài liệu và mã hiện có. 2. Phân tích. 3. Lập kế hoạch. 4. Viết mã. 5. Chạy kiểm thử. 6. Sửa lỗi. 7. Kiểm tra lại chức năng liên quan. 8. Cập nhật tài liệu. 9. Commit và push. 10. Báo cáo bằng tiếng Việt dễ hiểu.

Không báo hoàn thành khi chưa kiểm tra thật. Kiểm thử lỗi hoặc bước bị bỏ qua thì nói rõ.

Hết mỗi giai đoạn, cập nhật `docs/PROJECT_STATUS.md` và `CHANGELOG.md`.

## Công nghệ đã chốt

- Frontend: HTML, CSS, JavaScript thuần, ES Modules, không bước build. **Không** React, Vue, Angular, Next.js, Tailwind, Bootstrap.
- Backend: Supabase (PostgreSQL, Auth với Google OAuth, Storage; xử lý máy chủ bằng hàm SQL, riêng sao lưu và nhắc học dùng Edge Function).
- Công thức: KaTeX trong `public/assets/vendor/`; mhchem cho hóa học chưa cài.
- Công cụ: Node.js 22.9 trở lên. Python cho xử lý PDF.

## Quy tắc mã nguồn

- Danh mục môn học chỉ có ở `public/assets/js/config/subjects.js`. Không viết tên hay mã môn ở trang khác. Thêm môn là thêm một mục ở đó, icon trong `icons.svg` và thư mục trong `content/`.
- Tên website và tên thầy chỉ khai báo ở `public/assets/js/config/site.js`. Trong JavaScript dùng `SITE.name`, `SITE.teacher`; logo dùng `components/brand.js`. Trang HTML do `npm run brand` ghi.
- Một template `mon-hoc.html` cho mọi môn.
- Luồng phụ thuộc: `pages` dùng `components` và `services`; `services` dùng `repositories`; chỉ `repositories` được gọi Supabase.
- Tạo DOM bằng `el()` trong `components/dom.js`. Không dùng `innerHTML`.
- Không script, style hay `onclick` viết trong HTML: CSP chặn.
- Đường dẫn luôn tương đối, vì website có thể nằm trong thư mục con. Riêng `404.html` dùng đường dẫn từ gốc, vì trang này hiện ở mọi độ sâu.
- Không số liệu, thành tích, nhận xét giả trên giao diện.
- Chữ trên giao diện và tài liệu bằng tiếng Việt. Tên biến, hàm, bảng bằng tiếng Anh.

## Quy tắc bảo mật không được phá

- Không commit PDF gốc, câu hỏi, đáp án, lời giải, dữ liệu học sinh, secret.
- Mọi thứ trong `public/` là công khai. Không đặt đề hay đáp án ở đó.
- Đáp án không tới trình duyệt trước khi được phép mở. Chấm điểm và giờ thi do máy chủ quyết định.
- Mọi bảng ở schema `public` bật RLS. Khóa secret chỉ ở `tools/` (qua `.env`). Hàm mới trong `public` phải tự kiểm tra người gọi và đặt `search_path = ''`.
- **Không dùng Supabase project của website tiếng Anh.** Kiểm tra project ref trước mỗi lệnh chạm tới Supabase.
- Không in mật khẩu, token ra báo cáo. Không yêu cầu thầy gửi chúng qua chat.
- Không force push.

## Quy tắc học liệu

- Đáp án do AI giải chỉ là bản nháp (`answer_proposals`), không tự duyệt. Riêng Toán và Vật lý: thầy ủy quyền ngày 28/12/2026 cho Claude duyệt câu đã giải độc lập và khớp, có lưu bằng chứng, ghi rõ là kiểm duyệt tự động (Q79). Hai đợt mở đề ngày 28/12/2026 duyệt cả loạt theo lệnh thầy, chưa giải lại từng câu (Q80).
- Không bịa đáp án: nguồn không có thì ghi `missing`. Không tự sửa kiến thức chuyên môn: nghi sai thì đánh dấu `needs_review`.
- Mỗi câu phải có tài liệu nguồn và số trang.
- Không đổi mã môn, mã câu sau khi đã import.
- Luôn dry-run trước khi import.

## Lệnh

```bash
npm run dev       # http://localhost:8000
npm run check     # kiểm tra tĩnh
npm test          # kiểm thử nhanh, gồm cả database
npm run test:db   # chỉ kiểm thử database
npm run seed:build  # sinh lại danh mục môn cho database sau khi sửa subjects.js
npm run import    # nhập gói học liệu, mặc định chạy thử
npm run import:english -- --package <thư mục>  # nhập đề Tiếng Anh, mặc định chạy thử
npm run import:math -- --package <goi-toan> --images <anh>  # nhập đề Toán, mặc định chạy thử
npm run import:lessons -- --text <thư mục> --images <hình> --batch <mã đợt>  # nhập bài lý thuyết Toán dạng chữ, mặc định chạy thử
npm run import:physics -- --package <thư mục> --review <thư mục>  # nhập đề Vật lý, mặc định chạy thử
npm run import:release -- --package <gói>  # thay học liệu bằng gói đã chuẩn hóa, --restore để quay lại, mặc định chạy thử
npm run import:canonical -- --package <gói>  # nhập gói một môn định dạng thay-bang-web-1, --check, --restore, mặc định chạy thử
npm run import:program -- --package <thư mục>  # nhập đề TSA, HSA (thay-bang-ky-thi-1), --undo <đợt> để hoàn tác, mặc định chạy thử
npm run import:topics -- --file <mon.json>  # xếp chuyên đề, dạng, độ khó cho một môn, mặc định chạy thử
npm run import:entry -- --file <tệp>  # nhập câu kiểm tra đầu vào, mặc định chạy thử
npm run replace:questions -- --plan <tệp>  # thay câu lỗi trong đề Vật lý, --undo để hoàn tác, mặc định chạy thử
npm run check:solutions -- --package <goi-toan> --file <tệp>  # kiểm tra lời giải Toán, Vật lý nhận từ ngoài
npm run backup -- --dir <thư mục>  # sao lưu database và ảnh, mặc định chạy thử, xem docs/BACKUP.md
npm run restore -- --dir <thư mục>  # khôi phục vào project trống, đọc .env.khoi-phuc, mặc định chạy thử
npm run restore:drive -- --dir <thư mục> --key <tệp khóa mở>  # khôi phục bản sao lưu từ Google Drive, mặc định chỉ kiểm tra
npm run load      # đo tải, chỉ trên Supabase Local
npm run qr        # tạo lại mã QR nhóm Zalo sau khi đổi liên kết trong config/site.js
npm run brand     # ghi tên website, thẻ xem trước link, trang riêng từng môn (public/mon/), sitemap sau khi đổi config/site.js, danh mục môn hoặc thêm trang
npm run og        # vẽ lại ảnh xem trước link của từng môn
npm run configure # ghi địa chỉ Supabase trong .env vào public/
npm run test:ui   # kiểm thử trên trình duyệt (lần đầu: npm run test:ui:install)
```

Chạy `check`, `test` trước mỗi commit; thêm `test:ui` khi sửa `public/`.

## Trạng thái

Mua khóa bằng quét mã QR (Q183 đến Q188, `docs/BAN-KHOA.md`) đã lên, mặc định tắt: chỉ thầy bật. Không đưa số tài khoản, khóa webhook, dữ liệu đơn lên Git.

Toán và Tiếng Anh (45 đề) dùng bộ bảng `thpt_*` (Q37, Q42). Vật lý dùng ngân hàng chung. Từ ngày 28/12/2026 đã mở: Toán 49 đề MH và 13 chuyên đề với 49 bài lý thuyết dạng chữ, Vật lý 25 đề (01 đến 26, không có đề 15), 1 đề tự tạo, 4 bài kiểm tra, 42 bài lý thuyết. Đáp án được duyệt theo đợt (Q80), hoàn tác bằng `private.undo_batch`. 75 đề TT Toán và đề Vật lý 27 đến 57 vẫn cất. Hai khóa Toán cũ dạng ảnh không có đáp án, để nháp. Chi tiết ở `docs/PROJECT_STATUS.md` và `docs/upgrade/12-STATUS.md`. Bảy môn Hóa, Sinh, Sử, Địa, GDKTPL, Tin, Công nghệ (238 đề) đã nhập ngày 29/12/2026 vào ngân hàng chung: 220 đề đã mở (Q90, Q108), 14 đề giữ cho thi thử chung và chỉ quản trị viên thấy, Tin học 20 và GDKTPL 25, 26 đã cất, 18 đề đã giải lại các câu nghi ngờ (Q100): `docs/SEVEN_SUBJECTS_2026_IMPORT.md`. Nhập môn mới: `docs/CONTENT_FORMAT.md`, `docs/MATH_2026_IMPORT.md`.
