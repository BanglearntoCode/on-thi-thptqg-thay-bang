# Bán khóa bằng quét mã QR

Học sinh chọn gói, quét mã QR, tiền vào thẳng tài khoản ngân hàng của thầy. SePay báo cho web, web tự mở khóa. **Chức năng đang tắt cho tới khi thầy tự bật.**

## Chuẩn bị và bật, làm theo thứ tự

### 1. Ở SePay (my.sepay.vn)

1. Nối tài khoản ngân hàng nhận tiền với SePay.
2. **Cấu hình Công ty, Cấu hình chung, Cấu trúc mã thanh toán**: tiền tố `TBKH`, hậu tố từ 10 đến 10 ký tự, kiểu "Số và chữ".
3. **Webhooks, Thêm webhook**: địa chỉ nhận `https://xjiaogrnzhjfssmfkdhj.supabase.co/functions/v1/nhan-tien`, sự kiện **Tiền vào**, chọn đúng tài khoản, bảo mật **HMAC-SHA256**. Chép Secret Key ngay vì chỉ hiện đủ một lần. Không bật "Chỉ gửi khi có mã thanh toán", để giao dịch ghi sai nội dung vẫn vào mục Cần xem.

### 2. Dán khóa vào Supabase

Supabase, project của web này, **Edge Functions, Secrets**: thêm `SEPAY_WEBHOOK_SECRET` và dán khóa. Muốn thử bằng Test mode của SePay thì thêm `SEPAY_WEBHOOK_SECRET_TEST` với khóa của webhook bên Test mode. Không gửi khóa qua chat, không ghi vào kho mã.

### 3. Ở Quản trị, Bán khóa, Giá bán

1. Xem giá, sửa nếu cần. Bấm "Xem trước trang Gói học".
2. Điền tài khoản nhận tiền, đúng tài khoản đã nối SePay. Nếu ngân hàng chỉ báo qua tài khoản ảo (VA) thì điền số tài khoản ảo.
3. Điền người bán, liên hệ, điều khoản, chính sách hoàn tiền; đọc trang Quyền riêng tư; tích hai ô xác nhận.
4. Chuyển một khoản nhỏ bất kỳ vào tài khoản để web nhận tín hiệu thật đầu tiên. Ô "khóa webhook thật" chuyển thành Xong.

### 4. Bật và thử

Bấm **Bật bán khóa**, dùng một tài khoản học sinh mua một gói nhỏ bằng tiền thật. Khóa mở rồi mới báo cho học sinh. Có gì lạ thì bấm Tắt, đơn đã tạo vẫn được xử lý.

## Việc hằng ngày

- **Đơn hàng, Cần xem:** tiền vào mà chưa khớp đơn. Ghép vào đơn để mở, hoặc hoàn ở ngân hàng rồi bấm "Đã xử lý xong".
- **Cần liên hệ:** học sinh đã trả tiền nhóm kèm.
- **Hoàn tiền:** chuyển trả ở app ngân hàng trước, rồi bấm "Đã hoàn tiền" và chọn giữ hay thu quyền.

| Tình huống | Web làm gì |
|---|---|
| Đúng mã, đúng tiền | Mở khóa |
| Thừa tiền | Mở khóa, vào Cần xem |
| Thiếu tiền, chia nhiều lần | Không mở, vào Cần xem |
| Trễ dưới 7 ngày sau khi đơn hết hạn | Mở khóa |
| Trễ từ 7 ngày, đơn đã trả rồi, mã không khớp, hạn trọn khóa đã qua | Không mở, vào Cần xem |
| Khoản tiền khác của thầy, không có tiền tố TBKH | Bỏ qua |

## Hoàn tác

1. Nhanh nhất: Quản trị, Giá bán, **Tắt bán khóa**.
2. Gỡ hẳn: tắt webhook ở SePay, xóa Edge Function `nhan-tien`, chạy `docs/upgrade/hoan-tac/20270102100000_shop.sql`, hoàn tác commit của đợt này. Tệp hoàn tác tự dừng nếu đã có đơn trả tiền thật, và giữ nguyên quyền học đã mở.

## Kỹ thuật

`supabase/migrations/20270102100000_shop.sql`; `supabase/functions/nhan-tien/` (`sepay.js` đọc gói tin, đổi nhà cung cấp thì chỉ thay tệp này; đưa lên với `verify_jwt = false` vì SePay không có phiên đăng nhập); `public/assets/js/services/vietqr.js`, `shop-service.js`; kiểm thử `supabase/tests/shop*.test.mjs`, `tests/unit/shop.test.mjs`, `tests/ui/shop.test.mjs`. Quyết định Q183 đến Q188.
