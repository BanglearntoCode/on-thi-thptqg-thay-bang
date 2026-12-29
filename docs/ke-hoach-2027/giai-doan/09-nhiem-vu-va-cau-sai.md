# 09. Nhiệm vụ hôm nay và ôn câu sai đúng lúc

**Kết quả cần có.** Mỗi ngày học sinh có một việc vừa sức, khoảng 10 phút, chọn đúng chỗ các em cần. Câu sai quay lại trước khi kịp quên.

## A. Lịch ôn câu sai

1. Câu sai quay lại sau **1, 3, 7, 14 ngày**. Làm đúng thì sang mốc sau, sai thì về mốc 1 ngày. Đúng ở mốc 14 ngày thì "đã vững".
2. Giữ nguyên tắc Q81: suy ra từ các lần làm đã nộp (`private.notebook_events`), không tạo bảng trạng thái có thể lệch lịch sử. Ngày tính theo giờ Việt Nam.
3. Trang Câu sai có 3 nhóm trên cùng: "Đến hạn hôm nay", "Sắp tới", "Đã vững". Nút chính "Ôn N câu đến hạn". Bộ lọc hiện có giữ bên dưới.
4. Mỗi câu ghi được một lý do, chọn nhanh: không biết cách làm, tính sai, đọc nhầm đề, hết giờ. Không bắt buộc. Trang Câu sai tổng hợp lý do hay gặp.

## B. Nhiệm vụ hôm nay

1. Mỗi ngày một nhiệm vụ, **một môn**, luân phiên các môn đã chọn; môn có nhiều câu đến hạn được ưu tiên. Học sinh đổi môn được một lần mỗi ngày.
2. Tỷ lệ: khoảng một nửa câu đến hạn, ba phần mười câu thuộc chuyên đề yếu, còn lại câu mới. Thiếu nhóm nào thì bù bằng nhóm khác. Ngưỡng "yếu" lấy theo `docs/STATISTICS.md`. Người mới thì dựa vào kết quả đầu vào của giai đoạn 03; chưa làm thì dùng câu mới độ khó 1 và 2.
3. Số câu theo `THONG-TIN.md`: có mã học 10 câu, miễn phí 5 câu. Tài khoản miễn phí chỉ nhận câu trong kho công khai của giai đoạn 06.
4. **Bẫy cần tránh:** hiện mỗi bài luyện phải thuộc đúng một chuyên đề và bị trừ lượt (trigger `count_attempt`). Nhiệm vụ trộn nhiều chuyên đề nên cần nguồn riêng, ví dụ `origin = 'mission'` theo cách của giai đoạn 01: không trừ lượt, không bị báo là lượt thiếu chuyên đề, vẫn vào thống kê và sổ câu sai theo chuyên đề của từng câu.
5. Máy chủ chọn và khóa bộ câu khi mở lần đầu trong ngày. Tải lại, đổi máy hay hai tab vẫn cùng một nhiệm vụ. Không lặp câu đã làm đúng trong 14 ngày.
6. Kết thúc: hiện nhận xét của giai đoạn 02, số câu sửa được, và nhiệm vụ ngày mai là môn nào. Muốn học thêm thì gợi ý một chuyên đề, không giao nhiệm vụ thứ hai.
7. Dải "Học tiếp" ở Trang chủ dùng nhiệm vụ này. Chưa đủ câu để giao thì hướng tới chuyên đề hoặc đề, không báo lỗi.

## C. Bản đồ chuyên đề ở trang Môn học

Mỗi chuyên đề có một trạng thái: Vững, Đang lên, Cần ôn, Chưa đủ dữ liệu. Định nghĩa bằng số cụ thể trong `docs/STATISTICS.md` và tính ở máy chủ. Bấm vào thấy vì sao và nút luyện. Không gọi học sinh là "yếu kém"; nói về chuyên đề, không phán xét người học.

## Nghiệm thu

- [ ] Giả lập 20 ngày bằng thời gian kiểm thử: câu quay lại đúng 1, 3, 7, 14 ngày; sai giữa chừng thì về 1 ngày.
- [ ] Nhiệm vụ không đổi khi tải lại và không trừ lượt ở cả hai kho câu.
- [ ] Tài khoản miễn phí không nhận câu ngoài kho công khai. Mất quyền học giữa ngày thì không mở được câu bị khóa.
- [ ] Câu bị thu hồi hoặc `admin_only` không xuất hiện.
- [ ] Học sinh mới, học sinh hết câu mới và môn chưa có chuyên đề đều có màn hình hợp lý.
- [ ] Truy vấn chọn câu dưới 300ms với dữ liệu của `npm run load`; nếu không chạy được phép đo thì nói rõ.
