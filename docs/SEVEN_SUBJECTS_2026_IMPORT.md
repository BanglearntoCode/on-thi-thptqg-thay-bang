# Nhập 7 môn 2026: Hóa, Sinh, Sử, Địa, GDKTPL, Tin, Công nghệ

Nguồn: `THAY_BANG_GOI_TRIEN_KHAI_WEBSITE.zip`, mỗi môn một gói định dạng `thay-bang-web-1`. Gói có đáp án, không nằm trong Git.

## Trạng thái

Đã nhập vào Supabase thật `xjiaogrnzhjfssmfkdhj` ngày 29/12/2026. **Hoàn thành một phần: 61 đề đã mở, 177 đề còn nháp chờ soát. Số liệu dưới đây là lúc vừa nhập, khi mọi đề còn là nháp.**

| Môn | Khóa | Bản phát hành | Đề | Câu | Câu phải duyệt từng câu |
|---|---|---|---:|---:|---:|
| Hóa học | `hoa-hoc-2026` | `HH26-C1` | 20 | 560 | 22 |
| Sinh học | `sinh-hoc-2026` | `SH26-C1` | 51 | 1.428 | 173 |
| Lịch sử | `lich-su-2026` | `LS26-C1` | 30 | 840 | 22 |
| Địa lý | `dia-ly-2026` | `DL26-C1` | 30 | 840 | 31 |
| Công nghệ | `cong-nghe-2026` | `CN26-C1` | 45 | 1.260 | 252 |
| Tin học | `tin-hoc-2026` | `TH26-C1` | 37 | 594 | 69 |
| GDKTPL | `gdktpl-2026` | `GK26-C1` | 25 | 700 | 164 |
| **Tổng** | | | **238** | **6.222** | **733** |

733 câu gồm 74 câu AI soạn thay và 659 câu có đáp án khác hoặc thiếu ở nguồn (`is_vetted = false`). Mọi đáp án do AI giải lại, chưa có người duyệt.

## Đã kiểm tra

- 21 tệp trong ZIP khớp mã băm. Bản vá áp vào đúng commit `8522a39`.
- Chạy thử trên Supabase thật: 0 xung đột. Nhập từng môn, bắt đầu từ Lịch sử, 12 dòng đối chiếu mỗi môn đều KHỚP. Chạy lại: thêm 0, đổi 0.
- Ảnh tải lên đều được đọc lại và khớp mã băm.
- So với bản sao lưu: không dòng nào của Toán, Vật lý, Tiếng Anh, tài khoản hay bài làm bị đổi hoặc mất. Riêng bảy dòng môn cũ trong `public.subjects` được ghi lại với cùng tên và trạng thái.
- Xem trên màn hình 360 và 1280 điểm ảnh, cả phòng thi và trang kết quả, ở database thử: không tràn ngang, không có đáp án trước khi nộp.

## Cách nhập

Môi trường chạy không có khóa secret, nên đi qua Edge Function tạm `nhap-lieu` với mã một lần, chỉ gọi được các hàm nhập và ghi ảnh của 7 môn. Cổng đã đóng ngay sau khi nhập. Các lần sau dùng khóa trong `.env`:

```bash
npm run import:canonical -- --package <thư mục gói>            # chạy thử
npm run import:canonical -- --package <thư mục gói> --apply    # ghi thật
npm run import:canonical -- --package <thư mục gói> --check    # đếm lại
npm run import:canonical -- --package <thư mục gói> --restore  # quay lại, thêm --apply để làm thật
```

Kiểm thử với gói thật: `CANONICAL_PACKAGES=<thư mục chứa các gói> node --test supabase/tests/canonical.test.mjs`. Không đặt biến này thì kiểm thử tự bỏ qua.

Không thêm đề khác vào 7 khóa này: lần nhập sau cất những đề không có trong gói.

## Sao lưu

Schema `backup_20261229_bay_mon`: 82 bảng `public` và `private`, 99.737 dòng, so mã băm khớp trước khi nhập. Không gồm `audit_logs`, tài khoản đăng nhập và tệp ảnh, và nằm cùng project nên không cứu được khi mất cả project. Xóa khi không còn cần.

## Đã mở ngày 29/12/2026

Thầy xác nhận được phép dùng tài liệu 7 môn và chọn mở trước 61 đề không có câu cần soát (Q90). Đáp án AI giải trùng đáp án nguồn; **duyệt cả loạt, chưa có người đọc lại từng câu**.

| Môn | Đề đã mở | Còn nháp |
|---|---|---|
| Hóa học | HH26: 02, 07, 08, 13, 15, 17, 20 | 13 |
| Sinh học | SH26: 19, 36 | 49 |
| Lịch sử | LS26: 02, 03, 08, 11, 12, 13, 14, 16, 17, 19, 22, 23, 24, 26, 27, 28, 29 | 13 |
| Địa lý | DL26: 01, 03, 05, 06, 08, 10, 11, 15, 16, 17, 18, 22, 23, 29 | 16 |
| GDKTPL | GK26: 09, 23 | 23 |
| Tin học | TH26: 03-CS, 03-ICT, 05-CS, 05-ICT, 10, 16-ICT, 17-CS | 30 |
| Công nghệ | CN26: 01, 02, 08, 10, 11, 12, 14, 15, 17, 18, 43, 50 | 33 |

- 7 khóa đang mở. Chưa cấp quyền học cho ai; thầy tự cấp ở trang quản trị.
- Mỗi môn một đợt, mã `<mã môn>-2026-12-29`, hoàn tác bằng `select private.undo_batch('<mã đợt>')`. Hoàn tác không cất khóa và không bỏ xác nhận quyền tài liệu.
- 1.656 câu được duyệt, không câu nào lệch nguồn, không câu nào nằm ngoài 61 đề.
- Diễn tập trên database thử với gói thật: học sinh có quyền làm cả 61 đề, chấm đúng, đề đang làm không có đáp án. Trên website thật mới kiểm tra được phần chưa đăng nhập.
- Chuyên đề tạm "Chưa phân chuyên đề" được ẩn khỏi mục luyện, thống kê, lộ trình và sổ câu sai của học sinh. Câu của nó nằm ở mục "Câu chưa xếp chuyên đề". Migration `20261229120000_unsorted_topic.sql`.

## Trước khi mở 177 đề còn lại

1. Xem các câu trong danh sách cần soát và câu AI soạn thay: Quản trị, tab Câu hỏi, ô "Cờ và ghi chú".
2. Duyệt và mở theo đợt với mã đợt mới. `batch_approve_standard` duyệt cả câu lệch nguồn, nên chỉ đưa vào đợt những đề không có các câu đó, hoặc đã xem xong.
3. Đề Tin học 20 có cả 24 câu trắc nghiệm đáp án A, mà website chưa có chức năng trộn phương án. Giữ nháp cho tới khi xử lý.
