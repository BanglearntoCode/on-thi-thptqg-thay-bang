# 09. Lớp học, cấp quyền và giao bài

Cập nhật: 28/12/2026. SHA: commit chứa tệp này. Trạng thái: xong mã và kiểm thử. **Migration `20261228210000_classes.sql` chưa áp dụng lên hệ thống thật**; phải áp dụng trước khi gộp vào `main`.

## Trước khi làm

Đã có lớp, mã học, phân công, cấp quyền và báo cáo. Ba chỗ thiếu quan trọng: trang giáo viên chỉ hiện bài ở ngân hàng chung nên không thấy bài Toán và Tiếng Anh; bảng bài giao có trong database nhưng chưa có hàm hay giao diện nào dùng; danh sách giáo viên chỉ lấy từ 25 tài khoản đầu.

## Đã làm

| Mục | Kết quả |
|---|---|
| Danh sách lớp | Tìm, phân trang, chuyển lớp, cho rời lớp; xem trước quyền được thêm và mất |
| Nhập CSV | Tệp mẫu, nhận tệp Excel tiếng Việt, báo theo từng dòng: thêm, chuyển, chờ, bỏ qua, lỗi. Mã công việc chặn gửi lặp. Từ chối tệp có cột mật khẩu |
| Danh sách chờ | Học sinh chưa có tài khoản tự vào lớp khi đăng nhập bằng email đã xác nhận |
| Cấp quyền | Thêm cấp cả môn; có hạn cho cả quyền riêng; thu hồi báo số học sinh còn quyền từ nguồn khác; tách quyền riêng và quyền qua lớp |
| Giao bài | Chuyên đề hoặc đề đã phát hành của ba môn; giờ Việt Nam; báo trước học sinh chưa làm được; đổi lịch, ngừng giao, giao lại |
| Báo cáo | Theo học sinh, chuyên đề, đề; chưa làm, đang làm, chờ điểm, đã nộp; tải CSV an toàn với công thức |
| Lịch sử | Vào ra lớp, cấp và thu hồi quyền, phân công, giao bài, theo lớp hoặc theo người |

Ma trận quyền: [09-MA-TRAN-QUYEN.md](09-MA-TRAN-QUYEN.md). Quy tắc bài giao: quyết định Q82.

Tệp nhập giả để thử (thay email và tên lớp theo dữ liệu thử):

```
email,lop,nam_hoc,chuyen_tu
hocsinh1@example.com,12A1,,
hocsinh1@example.com,12A1,,
hocsinh2@example.com,12Z,,
chuadangky@example.com,12A1,,
```

Kết quả mong đợi khi `hocsinh1`, `hocsinh2` đã có tài khoản: 1 thêm, 1 bỏ qua, 1 lỗi, 1 chờ.

## Bằng chứng

| Kiểm tra | Kết quả |
|---|---|
| `npm run check` | Đạt |
| `npm test` | 291/291 |
| `classes.test.mjs` (máy chủ) | 19/19: nhập hai lần, chuyển lớp, hết hạn, thu hồi một nguồn, trước và sau hạn, chưa xong chuyên đề, báo cáo ba môn bằng thống kê từng học sinh |
| `tests/ui/classes.test.mjs` | 2/2 |
| Giao diện khác | Học sinh 12, đọc 8, trang chung 9, quản lý học liệu 3: đạt |
| `tests/ui/learning.test.mjs`, Supabase Local có đăng nhập thật | 18/18 |

## Trên hệ thống thật

Migration `20261228210000_classes.sql` đã áp dụng ngày 28/12/2026. Mã băm các hàm khớp với bản trên máy. Thử trong giao dịch luôn hủy: nhập danh sách, chờ tài khoản rồi tự vào lớp, không có quyền thì không vào được bài, cấp quyền thì vào được, bài giao hiện ở góc học tập và bảng lớp.

## Chưa làm

- Nhập XLSX trực tiếp: dự án không có thư viện đọc XLSX và không có bước build. Dùng Excel, Lưu thành, CSV UTF-8.
- Không gửi thông báo ra ngoài khi giao bài: chưa được yêu cầu.

## Hoàn tác

Đảo ngược commit cho giao diện. Database: migration `20261228210000_classes.sql` thêm bảng, hàm và ba cột của `assignments`, không sửa dữ liệu cũ. Muốn dừng riêng việc tự vào lớp: `drop trigger join_waiting_classes on auth.users`. Bốn hàm bị thay (`admin_classes`, `teacher_classes`, `thpt_get_attempt`, `thpt_media_ok`) tạo lại từ migration trước.

Bước kế: 10 Vận hành, sao lưu.
