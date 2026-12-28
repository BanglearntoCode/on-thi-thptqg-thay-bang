# Nhập khóa Vật lý 2026

Nguồn: gói `VatLy_V2` (SQLite và ảnh hình vẽ) cùng bộ ảnh đối chiếu `DoiChieu_V2` (thư mục `q/` là ảnh đề, `s/` là ảnh lời giải). Gói và ảnh không nằm trong Git. Gói chỉ được đọc, công cụ không sửa.

## Trạng thái

Đã nhập vào Supabase thật `xjiaogrnzhjfssmfkdhj` ngày 27/12/2026, sau khi hai migration đã chạy và giao diện đã gộp. Khóa và cả 57 đề ở trạng thái nháp, 0 câu và 0 đáp án đã duyệt.

- Bảng đối chiếu bên dưới khớp trên database thật. Chạy thử lại sau khi nhập: thêm 0, sửa 0.
- 3.654 ảnh đều được đọc lại sau khi tải lên và khớp mã băm.
- Thân của 146 hàm trên database thật giống hệt bản kiểm thử trên máy.
- Lần ghi đầu dừng giữa chừng vì tải ảnh lâu, chạy lại thì tiếp tục đúng chỗ. Lô đó ghi `failed` trong `import_batches`.
- Khách và học sinh thấy tên khóa cùng số đề ở trang môn, ghi là chưa mở, không vào được đề.

## Ánh xạ

| Gói | Database |
|---|---|
| 56 đề | Khóa `vat-ly-2026`, chuyên đề `VL26-DE`, bài `VL26-01` đến `VL26-56`, trạng thái nháp |
| Đề ngẫu nhiên theo cấu trúc 18 câu, 4 câu, 6 câu | Bài `VL26-TH-01`, `mode = generated`, ma trận ở `private.exam_blueprints` |
| Câu `VL26-xx-yy` | `private.questions`, giữ nguyên mã |
| Dữ kiện dùng chung | `private.question_groups`, mã `VL26-DK-…`, ghép vào phiên bản câu |
| Phần "Cho biết" ở đầu đề | `private.exam_notes`, quản trị phải xác nhận trước khi mở đề |
| Đáp án | `private.answer_proposals`, luôn là bản nháp, kể cả 32 câu gói đánh dấu `checked` |
| 32 câu `checked` | Cờ `vetted`, chỉ dùng cho phòng thử nội bộ của quản trị |
| Cặp câu trùng | `duplicate_candidates` và `duplicate_cluster`: đề tự tạo không lấy hai câu cùng cụm |
| Ảnh `q/`, `s/` | `private.question_references`, chỉ quản trị xem được |
| Biến thể câu 13-28 | Câu riêng `VL26-ALT-13-28`, không ghi đè câu gốc, không thuộc đề nào |

## Cài đặt lên Supabase thật

Làm đúng thứ tự. Bước 1, 2 và 5 đổi hệ thống đang chạy, phải có thầy đồng ý.

1. Sao lưu database, vì gói miễn phí không có sao lưu tự động. Lần này chép 60 bảng `public` và `private` sang schema `backup_20261227_vat_ly` trong cùng database (không gồm tài khoản đăng nhập và tệp ảnh); xóa schema đó khi không còn cần. Kiểm tra project ref là `xjiaogrnzhjfssmfkdhj`.
2. Áp dụng `20261227090000_shared_context_practice.sql` rồi `20261227090100_review_and_import.sql`. Phải làm trước khi gộp mã, vì giao diện mới gọi hàm mới.
3. Gộp mã vào `main`.
4. Chạy thử, đọc kết quả:

   ```bash
   npm run import:physics -- --package <VatLy_V2> --review <DoiChieu_V2>
   ```

5. Ghi thật bằng cùng lệnh, thêm `--apply`. Đứt giữa chừng thì chạy lại đúng lệnh đó.

Lần nhập đầu đi qua Edge Function tạm `nhap-vat-ly` dùng mã một lần, vì máy chạy không có khóa secret. Cổng đã đóng, xóa được trên trang Supabase. Các lần sau dùng lệnh trên với khóa trong `.env`.

`.env` cần `SUPABASE_PROJECT_REF`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`.

Chạy lại gói cho cùng kết quả. Câu thầy đã sửa tay hoặc đã duyệt được giữ nguyên; bài học sinh đã làm không đổi, vì mỗi lượt làm giữ phiên bản câu và đáp án lúc bắt đầu. Mỗi lô ghi trọn hoặc không ghi gì, nhưng một đề gồm nhiều lô: lỗi giữa chừng thì phần đã ghi vẫn ở trạng thái nháp.

## Quay lại

- Giao diện: hoàn tác lần gộp trên `main`. Migration chỉ thêm bảng, cột và hàm, nên giao diện cũ vẫn chạy trên database mới.
- Học liệu: khóa mới ở trạng thái nháp nên học sinh không thấy. Nếu đã mở, chuyển khóa về nháp ở trang quản trị.
- Database: khôi phục từ bản sao lưu ở bước 1. Không viết sẵn lệnh xóa hàng loạt, để tránh xóa nhầm bài làm của học sinh.

## Đối chiếu

Chạy thử không ghi gì. Lần ghi đầu thêm đủ, lần hai thêm 0 và sửa 0.

| Loại | Gói và database |
|---|---:|
| Đề | 56 |
| Câu trong đề | 1.568 |
| Câu hỏi, gồm một biến thể | 1.569 |
| Phương án và ý | 4.928 |
| Đáp án nháp của 56 đề, tính từng ý | 2.239 |
| Nhóm dữ kiện chung | 51 |
| Cặp nghi trùng | 217 |
| Câu gói đã kiểm | 32 |
| Câu gói đánh dấu nháp | 1.535 |
| Câu bị chặn | 1 (`VL26-13-28`) |
| Cờ cần xem | 3.381 |
| Ảnh đối chiếu | 3.136 |
| Tệp ảnh | 3.654 |

278 trong 796 ảnh của `media/` chỉ là dấu bản quyền lặp lại, công cụ bỏ qua và in ra số lượng.

## Việc thầy cần làm

- Xác nhận quyền dùng nguồn cho từng đề. Ảnh gốc có dấu của TailieuOnthi. Chưa xác nhận thì câu không ra tới học sinh.
- Duyệt câu: `Quản trị`, chọn đề, bấm "Bắt đầu duyệt từ câu đầu tiên". Câu đúng sai phải đánh dấu từng ý đã đối chiếu.
- 47 câu có công thức hỏng khi gói tách chữ từ PDF. Trang duyệt gạch chân lượn sóng công thức hỏng, và có nút dùng ảnh đề gốc thay chữ.
- `VL26-13-28` thiếu dữ liệu, giữ nguyên trạng thái chặn. Đề 13 chưa mở được cho tới khi có số liệu thật.

## Kiểm thử trên máy

```bash
npm run check
npm test
npm run test:ui
```

`tests/ui/practice.test.mjs` dựng database trong Node với gói giả và tự tạo hai tài khoản (quản trị, học sinh), không cần mật khẩu hay Docker. Gói thật không dùng trong kiểm thử của kho mã.

## Khóa theo chuyên đề

`tools/physics-topics.mjs` dựng gói `chuyen-de.json` từ gói V3, bài lý thuyết, câu soạn thêm và bảng gán dạng. Nhập bằng `npm run import:release` như gói đề. `tools/physics-coverage.mjs` lập bảng độ phủ theo `docs/loi-giai/do-phu-vat-ly.json`. Cách nhập và quay lại: [upgrade/02-STATUS.md](upgrade/02-STATUS.md).

## Chưa có

- Thời gian làm từng câu.
- Độ khó lấy từ gói, chưa hiệu chỉnh theo bài làm thật.
- Sửa kết luận hai câu có trùng nhau hay không.
- Thử giao diện trên website thật bằng tài khoản quản trị và học sinh.
