# Đổi sang tên miền riêng

Ví dụ dưới đây dùng `ten-mien.vn`. Làm đúng thứ tự: tên miền chạy được, rồi đăng nhập, rồi đổi địa chỉ trong mã, cuối cùng mới chuyển hướng địa chỉ cũ. Trong suốt quá trình địa chỉ cũ vẫn dùng được.

Nên làm vào buổi sáng, tránh 19:00 đến 21:00 và tránh giờ có buổi thi thử chung.

| Bước | Ai làm | Mất khoảng |
|---|---|---|
| 1. Gắn tên miền vào Cloudflare | Thầy | 10 phút, chờ tới 24 giờ |
| 2. Cho Supabase nhận địa chỉ mới | Thầy | 2 phút |
| 3. Cho Google nhận địa chỉ mới | Thầy | 5 phút |
| 4. Đổi địa chỉ trong mã | Claude | Nhắn "Đã xong bước 1 đến 3, tên miền là ..." |
| 5. Chuyển hướng địa chỉ cũ | Thầy | 5 phút |
| 6. Google Search Console | Thầy | 5 phút |

## 1. Gắn tên miền vào Cloudflare

1. Vào Cloudflare, bấm **Add a domain** (Thêm tên miền), nhập `ten-mien.vn`, chọn gói **Free**.
2. Cloudflare đưa hai địa chỉ máy chủ tên miền (nameserver). Vào trang nơi thầy mua tên miền, thay nameserver cũ bằng hai địa chỉ đó. Chờ Cloudflare báo **Active**.
3. Vào **Workers & Pages**, chọn project `on-thi-thptqg-thay-bang`, mở **Custom domains**, bấm **Set up a custom domain**, nhập `ten-mien.vn`. Cloudflare tự tạo bản ghi DNS và chứng chỉ https. Không tự tạo bản ghi CNAME trước bước này, trang sẽ báo lỗi 522.
4. Mở `https://ten-mien.vn`: thấy trang chủ là được. Lúc này chưa đăng nhập được ở địa chỉ mới.

Nếu muốn dùng cả `www.ten-mien.vn`, làm lại mục 3 với tên đó, rồi tạo thêm một chuyển hướng như bước 5 từ `www.ten-mien.vn` về `ten-mien.vn`.

## 2. Supabase

Vào project của website luyện thi (mã `xjiaogrnzhjfssmfkdhj`, **không phải** project của website tiếng Anh), mở **Authentication**, **URL Configuration**:

1. **Redirect URLs**: bấm Add URL, thêm `https://ten-mien.vn/**`. Giữ nguyên dòng `pages.dev` cũ.
2. **Site URL**: đổi thành `https://ten-mien.vn`. Địa chỉ này chỉ dùng khi trang gửi lên một địa chỉ không có trong danh sách.

Thiếu mục 1 thì học sinh đăng nhập xong bị đưa về trang chủ của Site URL, không về đúng trang đang mở.

## 3. Google

Vào [Google Cloud Console](https://console.cloud.google.com/auth/clients), chọn đúng project đã tạo cho website này:

1. **Clients**, chọn client đang dùng. Ở **Authorized JavaScript origins** thêm `https://ten-mien.vn`.
2. **Authorized redirect URIs**: **không đổi**. Địa chỉ `https://xjiaogrnzhjfssmfkdhj.supabase.co/auth/v1/callback` vẫn đúng vì Google trả kết quả về Supabase, không trả về website.
3. **Branding**: thêm `ten-mien.vn` vào **Authorized domains**, đổi trang chủ thành `https://ten-mien.vn` và trang quyền riêng tư thành `https://ten-mien.vn/quyen-rieng-tu`. Google có thể xét lại vài ngày, trong lúc đó đăng nhập vẫn chạy.

Màn hình đăng nhập Google vẫn ghi `xjiaogrnzhjfssmfkdhj.supabase.co`. Muốn hiện tên miền của mình ở đó thì phải mua Custom Domain của Supabase, có phí hằng tháng, không bắt buộc.

**Thử ngay:** mở `https://ten-mien.vn` bằng cửa sổ ẩn danh, vào một môn, đăng nhập. Đăng nhập xong phải về đúng trang môn đó.

## 4. Đổi địa chỉ trong mã (Claude làm)

1. `public/assets/js/config/site.js`: đổi `SITE.url`, có dấu `/` ở cuối.
2. `npm run brand`: ghi lại sitemap, robots, địa chỉ chính thức và ảnh gửi link của mọi trang.
3. `npm run check`, `npm test`, `npm run test:ui`, rồi phát hành.
4. Kiểm tra trên web thật: `/robots.txt`, `/sitemap.xml`, mọi link trong sitemap trả về 200; đăng nhập; gửi thử một link môn qua Zalo.

Không phải sửa Supabase URL, CSP, mã sao lưu Google Drive hay file Apps Script: tất cả gọi thẳng `supabase.co`.

## 5. Chuyển hướng địa chỉ cũ

Chỉ làm khi bước 4 đã chạy tốt ít nhất một ngày. Trong Cloudflare mở **Bulk Redirects**:

1. Tạo danh sách, thêm một dòng: Source `on-thi-thptqg-thay-bang.pages.dev`, Target `https://ten-mien.vn`, Status `301`.
2. Bật đủ bốn ô: **Preserve query string**, **Subpath matching**, **Preserve path suffix**, **Include subdomains**.
3. Tạo Bulk Redirect Rule dùng danh sách đó.
4. Mở `https://on-thi-thptqg-thay-bang.pages.dev/mon/toan`: phải tới `https://ten-mien.vn/mon/toan`.

Sau bước này học sinh:

- phải đăng nhập lại một lần. Điểm, lượt và bài đã nộp còn nguyên vì nằm trên máy chủ;
- bài đang làm dở mở lại được ở địa chỉ mới. Câu vừa chọn mà chưa kịp gửi lên máy chủ sẽ mất, nên đừng chuyển vào giờ đông người;
- khách chưa đăng nhập sẽ mất bài làm thử lưu trên máy;
- ai đã bật nhắc học trên điện thoại phải bật lại ở địa chỉ mới.

## 6. Google Search Console

Nếu sắp đổi tên miền thì đổi xong hãy làm bước này, khỏi phải xác minh hai lần.

1. Mở [Search Console](https://search.google.com/search-console), bấm **Thêm sản phẩm**, chọn **Tiền tố URL**, nhập địa chỉ website.
2. Chọn cách **Tệp HTML**. Google cho tải một tệp tên dạng `google1234567890abcdef.html`. Gửi **tên tệp** cho Claude, không cần gửi tệp. Claude ghi vào `SITE.googleFile`, chạy `npm run brand` rồi phát hành. Tên tệp này không phải mật khẩu.
3. Quay lại Search Console bấm **Xác minh**.
4. Mở **Sơ đồ trang web**, nhập `sitemap.xml`, bấm **Gửi**.
5. Nếu trước đó đã xác minh địa chỉ `pages.dev`: vào **Cài đặt**, **Thay đổi địa chỉ** để báo Google địa chỉ mới.

Google thường cần vài ngày tới vài tuần mới hiện trang mới.

## Quay lại nếu có lỗi

Tắt Bulk Redirect Rule là địa chỉ `pages.dev` chạy lại ngay. Đổi `SITE.url` về địa chỉ cũ và chạy lại `npm run brand`. Các dòng đã thêm ở Supabase và Google cứ để nguyên.

Nguồn: [chuyển hướng pages.dev](https://developers.cloudflare.com/pages/how-to/redirect-to-custom-domain/), [tên miền trong Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/custom-domains/), [đăng nhập Google qua Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google).
