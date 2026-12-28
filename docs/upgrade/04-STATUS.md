# 04 Quản trị học liệu, 15 lượt và mở khóa

SHA nền `07f3dbc`. Phạm vi: máy chủ và giao diện quản trị cho hai luồng, cùng ba chỗ phía học sinh phải đổi theo máy chủ. **Chưa ghi gì lên Supabase thật.**

## Kết quả

| Mục | Trạng thái |
|---|---|
| Trang Quản lý học liệu: môn, loại, tìm, bốn trạng thái có số đếm, phân trang, tám nhãn, bấm nhãn tới câu lỗi đầu tiên | Xong |
| Chọn nhiều mục để phát hành, đóng, lưu trữ, khôi phục; xem trước kèm lý do bỏ qua; nội dung đổi thì phải xem lại | Xong |
| Sửa câu Toán cạnh ảnh gốc, xem trước, bản cũ, khôi phục | Xong |
| Thay câu Vật lý trong đề nháp ngay trên trang, trả lại câu cũ | Xong |
| 15 lượt cho mỗi học sinh, mỗi chuyên đề hoặc đề, ở cả năm đường tạo lượt | Xong |
| Lộ trình bắt buộc có phiên bản, chỉ áp dụng khi quản trị bật | Xong, chưa bật môn nào |
| Cấp quyền riêng từng chuyên đề, thu hồi được | Xong |
| Tab Lượt làm: phát hiện trùng, hết lượt mà chưa hoàn thành, sửa bộ đếm có lý do | Xong |

## Quy tắc máy chủ

- `private.check_new_attempt` chạy trong trigger của hai bảng lượt làm, nên đường tạo lượt nào cũng phải qua. Có khóa theo học sinh và tài nguyên.
- `study_access` trả hợp đồng dùng cho 05, 07, 08, 09. Danh sách, trang chi tiết và lúc tạo lượt lấy cùng một lý do.
- Bộ luyện phải thuộc một chuyên đề. Luyện câu sai có nhiều chuyên đề thì học sinh chọn một.
- Sửa bộ đếm chỉ loại được lượt trống bị trùng trong 5 phút, không xóa lượt, không cho thêm lượt thật.
- Quản trị sửa câu thì đáp án luôn về lại chờ duyệt, kể cả đáp án nhập sẵn ở trạng thái đã duyệt.

## Kiểm tra đã chạy

- `npm run check` đạt. `npm test` đạt 225/225. Sau đó chỉ sửa giao diện quản trị và thêm một kiểm thử giao diện.
- Kiểm thử giao diện: 35/35 đạt. Bộ `learning.test.mjs` **chưa chạy**, vì cần Supabase chạy trên máy.
- Đồng thời thật trên PostgreSQL 16 cục bộ: 5 vòng, mỗi vòng còn 1 lượt và 8 kết nối tạo cùng lúc. Vòng nào cũng chỉ ghi 1 lượt, tổng đúng 15.
- Trang Quản lý học liệu với gói thật trên database tạm: Vật lý 26 đề mất 3,6 giây, Toán 49 đề dưới 2 giây.
- Đọc hệ thống thật (chỉ đọc): 7 lượt bộ `thpt_*` và 5 lượt làm thử của quản trị. Lượt luyện không gắn được chuyên đề sẽ hiện ở tab Lượt làm sau khi áp dụng migration, không bị xóa.

## Còn thiếu

| Việc | Cần gì |
|---|---|
| Bật lộ trình | Toán còn 7 chuyên đề nháp, thầy duyệt và phát hành trước |
| Hiển thị lượt còn lại, lý do khóa cho học sinh | Nhiệm vụ 05 |

## Đưa lên hệ thống thật

**Đã áp dụng ngày 28/12/2026**, mã băm của 277 hàm và 584 cột khớp với kho mã; 5 và 7 lượt làm cũ đều nhận ra chuyên đề hoặc đề. Quy trình đã theo: **áp dụng migration trước, gộp PR sau**, vì website tự cập nhật từ `main` và trang mới gọi các hàm mới. Giao diện cũ vẫn chạy với database mới.

1. `20261228140000_exam_readiness.sql`, `20261228150000_study_access.sql`, `20261228160000_admin_library.sql`, theo thứ tự.
2. So mã băm nội dung hàm với kho mã, đếm lại lượt làm và quyền học.

Nghiệm thu: mở Quản trị, chọn môn Vật lý, Đề luyện; bấm một nhãn đỏ; quay lại chọn một đề rồi bấm Lưu trữ để xem hộp xem trước, sau đó bấm Quay lại.

Hoàn tác: đảo ngược commit cho giao diện. Database: cột và bảng thêm mới không đổi dữ liệu cũ; tạo lại các hàm từ migration trước đó. Muốn dừng riêng quy tắc khóa đề thì tắt lộ trình trên trang quản trị.

Bước kế: nhiệm vụ 05.
