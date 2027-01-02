# Đọc trước (dành cho thầy Bằng)

Bộ này chia toàn bộ yêu cầu thành 12 giai đoạn. Claude Code làm liên tục từ giai đoạn 01 tới 12 trong một phiên, tự gộp và tự sang giai đoạn sau.

## Cách dùng

1. Trước khi gửi: đọc `96-cau-dau-vao.html`, và nếu đã có thì điền link nhóm Zalo, giá gói vào `THONG-TIN.md`. Chưa có thì để trống, phần đó tự ẩn trên web.
2. Mở phiên Claude Code mới ở kho `on-thi-thptqg-thay-bang`, đính kèm file zip và gửi:

   > Giải nén file zip vào thư mục trống ngoài kho mã và giữ lại thư mục đó. Chép `ke-hoach-2027` vào `docs/ke-hoach-2027`, trừ thư mục `cau-dau-vao` (có đáp án, không được lên GitHub) và `du-lieu/hoc-sinh-gia.json` (tạo lại bằng `node tao-du-lieu.mjs`). Đọc `docs/ke-hoach-2027/MASTER.md` rồi làm liên tục từ giai đoạn 01 đến 12. Xong giai đoạn nào thì tự sang giai đoạn sau, không hỏi tôi. Việc nào cần tôi thì ghi vào danh sách chờ và làm tiếp phần khác.

3. **Khi bạn rảnh vài phút**, mở phiên và nhắn "sẵn sàng" rồi ở lại bấm xác nhận Supabase. Claude Code sẽ đưa hết phần đang chờ lên web thật. Bạn vắng mặt thì nó vẫn viết và kiểm thử tiếp, chỉ chưa lên web.
4. **Phiên bị ngắt** (hết hạn mức, mất kết nối): khi dùng lại được thì nhắn vào phiên đó, hoặc phiên mới kèm lại file zip:

   > Đọc `docs/ke-hoach-2027/MASTER.md` và `TIEN-DO.md`, làm tiếp liên tục đến hết giai đoạn 12.

## Mười hai giai đoạn

| Số | Việc | Bạn nên xem lại lúc rảnh |
|---|---|---|
| 01 | Ôn câu sai không trừ lượt, trang kết quả có bước tiếp theo | Nộp thử một đề có câu sai |
| 02 | Nhận xét năng lực từ 1.000 kịch bản, bỏ ghi chú thừa | Đọc lướt `du-lieu/1000-nhan-xet.csv` bằng Excel |
| 03 | Hộp chọn khối và môn, 3 bài đầu vào 12 câu, đủ 10 môn | Câu nào sai thì sửa ở trang quản trị; làm thử bằng cửa sổ ẩn danh |
| 04 | Menu 5 mục, Trang cá nhân | Đổi môn rồi xem trang Môn học |
| 05 | Phòng luyện đề toàn màn hình | Làm thử trên máy tính và điện thoại |
| 06 | Gói học, kho câu công khai, nhóm Zalo | Xem giá gói, quét thử mã QR |
| 07 | Xếp chuyên đề cho 5 môn còn thiếu | Đọc danh sách chuyên đề và 20 câu mẫu mỗi môn |
| 08 | Trang chủ kiểu báo, môn học luôn trong tầm mắt | Duyệt từng tin trước khi đăng |
| 09 | Nhiệm vụ mỗi ngày, sổ câu sai ôn đúng lúc | Làm thử 2 ngày liền |
| 10 | Chăm học: lịch học và streak 19h-21h | Học thử một tối |
| 11 | Link thách đấu 5 câu | Gửi link cho một người chưa có tài khoản |
| 12 | Bổ sung quản trị, giáo viên, trang số liệu | Xem số liệu có khớp không |

**Chỉ gửi bộ này khi cả hai luồng đang chạy đã xong** (bài thử và giao diện mới; xử lý đáp án nghi sai). Bộ này dùng lại phần đã làm, không làm lại.

**Có thể mời học sinh sau giai đoạn 03.** Từ lúc đó người mới có hành trình trọn vẹn: chọn khối, làm bài, nhận nhận xét, đăng nhập, làm đề miễn phí.

## Chỗ mình đã điều chỉnh so với ý ban đầu

Muốn đổi thì sửa trong `THONG-TIN.md` hoặc nhắn Claude Code.

- **Bài đầu vào 3 môn:** Toán và hai môn tự chọn, 36 câu, khoảng 45 phút. Ngữ văn tạm chưa làm trên web. Vì 45 phút khá dài với người mới, mỗi môn nộp xong là thấy kết quả ngay và được dừng giữa chừng.
- **Đề miễn phí mở rộng ra 10 môn:** nếu chỉ có Toán, Lý, Anh thì em chọn Sử, Địa làm xong bài đầu vào sẽ không có gì để học tiếp.
- **Nhận xét xưng "em"**, tên khối là "Nhận xét", không ghi là thầy đã chấm từng bài.
- **Trang chủ báo:** có thêm một dải "Học tiếp" mỏng phía trên tin. Trên điện thoại, chồng môn học nằm thành hàng ngang dính ở đầu trang, vì cột trái sẽ chiếm mất chỗ đọc.
- **Tin tức:** không tự kéo bài từ báo về. RSS của VnExpress và Tuổi Trẻ chỉ ghi miễn phí cho cá nhân và tổ chức phi lợi nhuận, còn web của bạn sẽ bán khóa học. Tin do bạn duyệt, tóm tắt bằng lời riêng và dẫn link gốc.
- **Phòng luyện đề:** web đã có phòng thi chấm trên máy chủ, tự lưu bài, đánh dấu câu. Thay hẳn bằng project ngoài sẽ mất những thứ này và tốn token hơn, nên chỉ mượn bố cục của Quanta (mã nguồn ghi giấy phép MIT).
- **Streak:** cho nghỉ không quá 5 phút giữa giờ, và mỗi tuần được lỡ 1 ngày mà không mất chuỗi. Học giờ khác vẫn được ghi vào lịch, chỉ không tính streak.
- **Gói học:** có trang giới thiệu và nút liên hệ, mở gói bằng mã học. Từ 02/01/2027 có thêm mua bằng quét mã QR, đang tắt (`docs/BAN-KHOA.md`).
