# 10. Chăm học: lịch ngày học và streak

**Kết quả cần có.** Học sinh thấy mình đã học ngày nào, bao lâu, và được chúc mừng khi giữ thói quen học buổi tối.

## A. Quy tắc streak (giá trị lấy từ `THONG-TIN.md`)

- Được 1 streak khi có **một phiên học liên tục từ 60 phút trong khung 19:00 đến 21:00** giờ Việt Nam. Tối đa 1 mỗi ngày.
- "Liên tục": không có khoảng nghỉ nào quá 5 phút. Nghỉ lâu hơn thì phiên mới bắt đầu lại từ 0.
- Phút ngoài khung giờ không tính cho streak nhưng vẫn tính vào lịch học.
- Chuỗi tăng khi đạt ở ngày tiếp theo. Mỗi tuần, thứ Hai đến Chủ nhật, được lỡ 1 ngày mà không mất chuỗi; ngày lỡ không cộng thêm.
- Đặt mọi con số ở một cấu hình phía máy chủ. Đổi quy tắc chỉ áp dụng từ ngày đổi, không tính lại chuỗi cũ.

## B. Đo thời gian học

1. Chỉ tính trên trang học thật: lý thuyết, chuyên đề, làm bài, xem lời giải, sổ câu sai, nhiệm vụ. Không tính Trang chủ, tin tức, trang cá nhân.
2. Trình duyệt gửi nhịp mỗi 60 giây khi tab đang hiện và có thao tác trong 5 phút gần nhất. Đang làm bài có giờ thì cho phép 10 phút không thao tác, vì học sinh có thể tính nháp.
3. **Máy chủ dùng giờ của máy chủ**, không nhận số phút hay mốc giờ do trình duyệt gửi. Mỗi nhịp cộng thời gian thực từ nhịp trước, tối đa 90 giây. Nhiều tab, nhiều máy không cộng trùng.
4. Mất mạng ngắn thì nhịp sau nối tiếp trong giới hạn nghỉ 5 phút, không gửi bù thời gian cũ.
5. Lưu gọn: một dòng mỗi phiên (bắt đầu, nhịp cuối, số giây) và một dòng tổng mỗi ngày. Không lưu từng nhịp, không lưu nội dung thao tác. Gói miễn phí chỉ có 500MB dữ liệu.
6. Cập nhật trang Quyền riêng tư: web ghi thời gian học để làm lịch và streak. Trang đó đang ghi "không dùng công cụ theo dõi", nên phải viết lại cho đúng.

## C. Trang Chăm học

1. **Lịch học:** dạng tháng trên điện thoại, dạng nhiều tháng trên máy tính. Màu đậm dần theo số phút (0, dưới 15, 15 đến 29, 30 đến 59, từ 60). Ngày có streak thêm icon ngọn lửa. Có chú thích và chữ cho trình đọc màn hình; bấm một ngày thấy số phút, số câu, môn đã học.
2. **Ô streak:** chuỗi hiện tại, chuỗi dài nhất, ngày lỡ còn lại trong tuần, và tiến độ tối nay, ví dụ "35/60 phút". Trước 19:00 ghi giờ bắt đầu; sau 20:00 mà chưa học thì ghi nhẹ nhàng rằng tối nay không còn đủ thời gian, việc học vẫn được ghi vào lịch.
3. **Quy tắc streak** luôn xem được bằng nút "Cách tính", viết bằng 4 gạch đầu dòng dễ hiểu.
4. **Tiến bộ:** chuyển "Tiến độ học tập" và "Bài đã làm" vào đây; thêm so sánh 4 tuần gần nhất: số phút, số câu, tỷ lệ đúng, điểm trung bình đề.
5. **Chúc mừng:** khi đủ 60 phút, hiện thông báo một lần: "Chúc mừng, bạn đạt N streak!" kèm quy tắc rút gọn. Đang làm bài thì chờ nộp xong mới hiện, chỉ báo nhỏ không che đề. Hiệu ứng ngắn, tắt khi máy bật giảm chuyển động.
6. Mốc 3, 7, 14, 30, 60, 100 ngày có huy hiệu. Không xếp hạng công khai. Không dọa mất chuỗi, không thúc học quá 21:00.

## Nghiệm thu

- [ ] Kiểm thử bằng giờ giả: 18:30 đến 19:40 không đạt; 19:00 đến 20:00 đạt; 20:01 đến 21:00 không đạt; nghỉ 4 phút vẫn liên tục, nghỉ 6 phút thì tính lại.
- [ ] Mở 3 tab trong 60 phút chỉ được 60 phút. Gửi 100 nhịp liên tiếp không được thêm thời gian.
- [ ] Đổi giờ hoặc múi giờ trên máy học sinh không ảnh hưởng.
- [ ] Lỡ 1 ngày trong tuần giữ chuỗi, lỡ 2 ngày thì mất. Đúng ở ranh giới Chủ nhật và thứ Hai, và ở hai tuần liền nhau.
- [ ] Thông báo chỉ hiện một lần dù mở nhiều máy. Ước tính dung lượng cho 1.000 học sinh trong 6 tháng có trong báo cáo.
- [ ] Học sinh chỉ thấy lịch của mình.
