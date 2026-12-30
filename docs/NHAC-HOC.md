# Cài web như ứng dụng và nhắc học

Web cài lên màn hình chính, không có trên App Store hay CH Play.

## Các phần

| Phần | Ở đâu |
|---|---|
| Khai báo ứng dụng | `public/site.webmanifest`, sinh bằng `npm run brand` |
| Phần chạy nền: nhận thông báo, trang "Đang mất mạng". Không lưu đệm gì | `public/sw.js` |
| Cài đặt, xin quyền, đăng ký máy | `services/app-service.js` |
| Lời mời cài (trang kết quả nhiệm vụ), khung Nhắc học, nút "Nhắc tôi" của buổi thi | `pages/install-card.js`, `pages/push-panel.js` |
| Chọn ai cần nhắc, chống gửi trùng | migration `20261230130000_study_push` |
| Mã hóa và gửi | Edge Function `nhac-hoc` |

Mỗi phút `pg_cron` chạy `private.push_tick()`. Có việc mới gọi Edge Function. Edge Function ghi vào `private.push_log` trước khi gửi; khóa duy nhất ở đó khiến chạy trùng vẫn chỉ gửi một lần. Đổi lại, thông báo lỡ hỏng giữa chừng thì không gửi lại.

## Quy tắc nhắc

- Mỗi em nhiều nhất một thông báo nhắc học mỗi ngày, gửi tới máy dùng gần nhất. Nhắc buổi thi thử tính riêng.
- Không nhắc khi đã xong nhiệm vụ hôm nay hoặc đã học đủ số phút tự đặt (chưa đặt thì 60 phút, theo mức của streak).
- "Bỏ qua" là sau lần nhắc em không học và không mở web trên máy đã bật. Đủ 7 lần liên tiếp thì mỗi tuần một lần, học lại thì nhắc như cũ.
- Lịch chậm quá một giờ thì bỏ lần đó, không nhắc muộn.

## Kiểm tra và tắt khẩn cấp

```sql
select last_run_at, last_result, public_key is not null as co_khoa from private.push_secrets;
select kind, status, count(*) from private.push_log where created_at > now() - interval '1 day' group by 1, 2;
update private.push_secrets set is_on = false; -- ngừng gửi ngay
```

Khóa VAPID do máy chủ sinh ở lần chạy đầu, chỉ nằm trong `private.push_secrets`, không vào bản sao lưu. Khôi phục sang project mới thì khóa mới được sinh, học sinh phải bật lại; nhớ sửa cột `address`.

## Gỡ phần chạy nền từ xa

1. Bình thường: đổi `HAS_WORKER` thành `false` trong `services/app-service.js` rồi đưa lên web. Máy nào mở web là tự gỡ.
2. `sw.js` hỏng tới mức trang không mở được: thay toàn bộ `public/sw.js` bằng đoạn dưới. Trình duyệt luôn hỏi lại tệp này (`Cache-Control: no-cache`), nên lần mở sau là gỡ xong.

```js
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.registration.unregister()));
```

## Thử trên iPhone (cần máy thật, iOS 16.4 trở lên)

1. Mở web bằng Safari, đăng nhập, bấm Chia sẻ, chọn Thêm vào màn hình chính.
2. Mở web từ biểu tượng mới, đăng nhập lại nếu được hỏi. Web phải mở không có thanh địa chỉ.
3. Vào Trang cá nhân, mục Nhắc học, chọn mốc giờ gần nhất sắp tới, bấm Bật nhắc học, bấm Cho phép.
4. Khóa màn hình và chờ tới giờ. Hôm đó phải chưa làm xong nhiệm vụ. Thông báo tới trong khoảng một phút.
5. Bấm thông báo: mở đúng nhiệm vụ hôm nay.
6. Bấm Đăng xuất, hôm sau không còn thông báo.
