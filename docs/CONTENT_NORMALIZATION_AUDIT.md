# Hiện trạng học liệu trước khi chuẩn hóa

Khảo sát ngày 28/12/2026, đọc trực tiếp database `xjiaogrnzhjfssmfkdhj` (chỉ đọc) và các gói nguồn. Phạm vi chuẩn hóa thầy chốt: **chỉ Vật lý**. Toán làm ở luồng riêng, Tiếng Anh không đổi.

## Vật lý trong database

| Mục | Số liệu |
|---|---:|
| Đề cố định | 56, tất cả ở trạng thái nháp |
| Đề tự tạo | 1, nháp |
| Câu | 1.569, trong đó 1 câu bị chặn |
| Đáp án đã duyệt | 0 |
| Câu thầy đã sửa tay | 0 |
| Lượt làm | 2, đều là làm thử của quản trị |

Vì chưa có câu nào được duyệt hay sửa tay, thay nội dung lúc này không làm mất công của ai.

## Vấn đề của bản cũ

| Vấn đề | Ảnh hưởng |
|---|---|
| Chữ tách thẳng từ PDF, công thức mất số mũ, chỉ số, phân số | Đề đọc sai nghĩa, phải mở ảnh gốc để hiểu |
| Lời giải là ảnh chụp trang, có dấu của trang chia sẻ | Nhòe, không đọc được trên điện thoại, không tìm kiếm được |
| Bảng số liệu bị dàn thành chữ hoặc nằm trong ảnh | Không đọc được trên điện thoại |
| Hình cắt tự động, lẫn dấu bản quyền và chữ của đề | Hiện thừa, thiếu, hoặc nhầm hình |
| Hằng số đầu đề mất số mũ (10 mũ 23 thành 1023) | Sai dữ kiện ở 17 đề |
| 393 câu dồn vào một dạng bài | Không luyện theo dạng được |

## Điểm mạnh giữ lại

Mã câu ổn định; phiên bản câu và đáp án bất biến theo lượt làm; đáp án chỉ mở khi quản trị duyệt; ảnh trong kho riêng tư; mỗi câu có ảnh đề, ảnh lời giải và số trang để đối chiếu. Bản chuẩn hóa dùng lại toàn bộ cấu trúc này, không tạo database song song.

## Lỗi giao diện tìm thấy khi kiểm tra

- Mũi tên của `\vec` không hiện ở mọi môn, do giới hạn `max-width` chung và CSP. Đã sửa.
- Câu có bảng không sửa được ở trang quản trị. Đã sửa.
- Hình nhỏ bị phóng rộng trên điện thoại, phải vuốt ngang. Đã sửa.
