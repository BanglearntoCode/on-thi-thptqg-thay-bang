# 08. Trang chủ: đọc tin tuyển sinh, môn học luôn trong tầm mắt

**Kết quả cần có.** Trang chủ là nơi học sinh ghé mỗi ngày để biết thông báo thi và tuyển sinh, và luôn bấm được vào môn học khi đang cuộn.

## A. Bố cục

**Máy tính (từ 1000px):** hai cột.
- Trái, khoảng 260px, dính khi cuộn: chồng thẻ môn học xếp dọc. Đã đăng nhập thì là các môn đã chọn, mỗi thẻ có icon, màu môn và tiến độ. Bấm là vào môn.
- Phải: nội dung cuộn, gồm dải "Học tiếp" rồi tới dòng tin.

**Điện thoại và máy tính bảng:** thẻ môn thành hàng ngang dính dưới đầu trang, cuộn ngang được, cao tối đa 64px. Không để cột trái ép hẹp phần đọc.

**Dải "Học tiếp":** một dòng, một nút. Thứ tự: bài đang dở, bài được giao gần hạn, nhiệm vụ hôm nay (sau giai đoạn 09), đề chưa làm. Dưới dải là số ngày tới kỳ thi, ghi "dự kiến" khi lịch chưa chính thức.

**Khách:** thay dải "Học tiếp" bằng lời mời "Kiểm tra đầu vào", mở hộp chọn khối và môn của giai đoạn 03, và 2 đến 3 câu giới thiệu thầy nếu có trong `THONG-TIN.md`. Cột môn hiện các môn đã có học liệu.

Phần "Cấu trúc đề thi" chuyển thành trang riêng, có liên kết ở Trang chủ và trang môn. Liên kết cũ `index.html#thi-thu` vẫn tới đúng nơi.

## B. Một bản tin gồm

| Trường | Ghi chú |
|---|---|
| Tiêu đề | Viết lại, không chép tiêu đề báo |
| Tóm tắt | 2 đến 4 câu, lời của mình |
| Ảnh hưởng tới bạn | 1 câu: học sinh cần làm gì |
| Loại | Quy chế thi, Tuyển sinh đại học, Lịch và hạn, Đề và cấu trúc |
| Mức chắc chắn | Chính thức, Dự thảo, Báo đưa tin |
| Nguồn | Tên và link https; ưu tiên văn bản của Bộ hoặc trang của trường |
| Ngày công bố, ngày kiểm tra gần nhất, hạn hiển thị | Tin quá hạn tự vào mục "Tin cũ" |
| Trạng thái | Nháp, Đã đăng, Đã gỡ; có thể ghim tối đa 2 tin |

Nhãn "Dự thảo" phải nổi bật. Tin có nội dung thay thế thì dẫn sang tin mới. Dòng tin có bộ lọc theo loại, tải thêm theo trang, thẻ tin không cần ảnh.

## C. Quản trị tin

1. Tab "Tin tuyển sinh": soạn, xem trước, đăng, gỡ, ghim. Chỉ quản trị viên; khách đọc được tin đã đăng.
2. Chữ thuần, không nhận HTML. Link nguồn chỉ `https`, mở tab mới, có `rel="noopener noreferrer"`.
3. Nhắc khi 7 ngày chưa có tin mới, và khi tin ghim quá 30 ngày chưa kiểm tra lại.
4. **Không tự kéo RSS hay sao chép bài báo, ảnh báo.** RSS của VnExpress và Tuổi Trẻ ghi miễn phí cho cá nhân, tổ chức phi lợi nhuận, trong khi web sẽ có gói trả phí. Không dùng dịch vụ AI trả phí để tóm tắt.

## D. Tin ban đầu

Tìm và soạn 8 tin **ở trạng thái nháp**, ưu tiên: lịch thi dự kiến 2027, dự thảo quy chế thi 2027, quy chế tuyển sinh đại học 2027, thi trên máy tính, đề án của 2 đến 3 trường lớn. Mỗi tin mở nguồn để đối chiếu ngày, số văn bản và mức chắc chắn. Không chắc thì bỏ. Tối đa 20 lần tra cứu. Thầy duyệt từng tin rồi mới đăng.

## Nghiệm thu

- [ ] Cuộn tới cuối dòng tin ở 1366px và 360px, môn học vẫn thấy và bấm được, không che chữ.
- [ ] Chưa có tin nào đăng: trang chủ vẫn đẹp và dùng được, không hiện khung trống.
- [ ] Tin nháp không lộ qua API. Dán thẻ HTML hay link `javascript:` vào ô soạn không chạy được.
- [ ] Máy chủ lỗi phần tin thì cột môn và "Học tiếp" vẫn hoạt động.
- [ ] Tin đầu tiên hiện nhanh: chỉ tải 10 tin mỗi lần, không ảnh nặng.
