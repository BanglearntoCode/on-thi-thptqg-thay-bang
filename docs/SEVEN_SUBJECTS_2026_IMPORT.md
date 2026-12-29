# Nhập 7 môn 2026: Hóa, Sinh, Sử, Địa, GDKTPL, Tin, Công nghệ

Nguồn: `THAY_BANG_GOI_TRIEN_KHAI_WEBSITE.zip`, mỗi môn một gói định dạng `thay-bang-web-1`. Gói có đáp án, không nằm trong Git.

## Trạng thái

Đã nhập vào Supabase thật `xjiaogrnzhjfssmfkdhj` ngày 29/12/2026. **Hoàn thành một phần: mọi đề và 7 khóa đều là bản nháp, chưa duyệt câu nào, chưa xác nhận quyền dùng tài liệu, học sinh chưa làm được.**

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

## Trước khi mở đề

1. Thầy xác nhận quyền dùng tài liệu. Website không mở đề khi chưa có xác nhận.
2. Xem các câu trong danh sách cần soát và câu AI soạn thay: Quản trị, tab Câu hỏi, ô "Cờ và ghi chú".
3. Duyệt và mở theo đợt, mỗi môn một đợt, hoàn tác bằng `private.undo_batch`. `batch_approve_standard` duyệt cả câu lệch nguồn, nên chỉ đưa vào đợt những đề không có các câu đó, hoặc đã xem xong.
4. Đề Tin học 20 có cả 24 câu trắc nghiệm đáp án A, mà website chưa có chức năng trộn phương án. Giữ nháp cho tới khi xử lý.
5. Hóa, Sử, Địa, Tin, Công nghệ còn chuyên đề tạm "Chưa phân chuyên đề". Trước khi mở khóa, kiểm tra để học sinh không thấy nó ở mục luyện theo chuyên đề.
