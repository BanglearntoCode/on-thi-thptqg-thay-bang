# 02. Nhận xét năng lực sau mỗi bài, không dùng AI

**Kết quả cần có.** Nộp bài xong, học sinh thấy ngay một nhận xét như thầy viết: làm được gì, mất điểm ở đâu, làm gì tiếp. Máy tự chọn từ 1.000 kịch bản viết sẵn.

## Dữ liệu và thuật toán đã có sẵn, không viết lại

Thư mục `docs/ke-hoach-2027/du-lieu/`:

| Tệp | Dùng để | Đọc không |
|---|---|---|
| `chon-nhan-xet.mjs` | Thuật toán, hàm thuần | Đọc hết |
| `cau-goc.mjs` | Câu gốc, các mức, các kiểu mất điểm | Chỉ đọc phần đầu tới hết `BOI_CANH_TRON_DIEM` |
| `nhan-xet/M1.json` … `M8.json` | 1.000 kịch bản, chia theo 8 mức | **Không mở**, chỉ chép |
| `hoc-sinh-gia.json` | 1.000 bài làm giả để kiểm thử | **Không mở**, 2,5 MB |
| `1000-nhan-xet.csv` | Bản Excel cho thầy | Không |
| `khoi-thi.json` | Dùng ở giai đoạn 03 | Không |
| `tao-du-lieu.mjs`, `kiem-thu.test.mjs` | Sinh lại dữ liệu, kiểm thử | Khi cần |

## Cách chọn đã chốt: xét thẳng bài làm

Thầy đã chốt cách này ngày 29/12/2026. Nộp bài xong, `chonKichBan` đi qua bốn bước, chỉ dùng số liệu của chính em đó:

1. **Mức điểm:** 1 trong 8 mức theo phần trăm điểm.
2. **Kiểu mất điểm:** kiểu đầu tiên khớp theo thứ tự ưu tiên (hết giờ, bỏ trống, làm quá nhanh, sai câu dễ, yếu câu đúng sai, yếu trả lời ngắn, yếu vận dụng, dồn vào một phần, rải đều, cân bằng).
3. **Bối cảnh:** bài ngắn, đề đầu tiên, tăng, giảm hoặc giữ mức; trọn điểm nhiều bài liên tiếp có câu riêng.
4. **Cách viết:** 1 trong 4 cách, tránh cách em vừa gặp.

Ba bước đầu cộng cách viết ra mã kịch bản. Sau đó `nhanXet` điền **tên môn, số câu, phần làm tốt và phần cần ôn từ bài của em** vào chỗ trống. Hai em cùng điểm, cùng kiểu mất điểm nhưng yếu hai phần khác nhau sẽ thấy hai tên phần khác nhau.

**Không làm:** so bài với 1.000 học sinh giả để tìm em giống nhất rồi gửi nhận xét của em đó. Đã thử trên 1.000 bài mới, 27,9% nhận xét có ít nhất một ý sai. 1.000 học sinh giả chỉ dùng để kiểm thử, không có mặt khi website chạy.

## A. Đưa vào website

1. Chép thuật toán vào `services/`, phần hằng số cần khi chạy vào một tệp nhỏ. Chép 8 tệp JSON vào `public/assets/data/nhan-xet/`; mỗi lần chỉ tải đúng một tệp theo mức. Không đưa `hoc-sinh-gia.json` vào `public/` hay database thật. Chuyển kiểm thử vào `tests/unit/`, sinh học sinh giả lúc chạy thay vì commit tệp 2,5 MB.
2. Viết hai hàm đổi dữ liệu, một cho mỗi kho câu, sang đúng đầu vào ghi ở đầu `chon-nhan-xet.mjs`. Máy chủ hiện chưa trả đủ độ khó, chuyên đề hoặc điểm từng câu ở một số trang: bổ sung, và **chỉ trả khi đáp án đã được mở**.
3. Thiếu độ khó hoặc chuyên đề thì để `null`. Thuật toán tự bỏ qua kiểu cần dữ liệu đó và dùng câu thay thế.
4. Lịch sử là phần trăm điểm của tối đa 3 bài gần nhất, cùng môn và cùng loại, do máy chủ trả. Mã nhận xét gần đây lưu trên máy, tối đa 3 mã mỗi môn.
5. Dùng ở: bài kiểm tra đầu vào, trang kết quả hai kho câu, nhiệm vụ. Giáo viên xem bài học sinh cũng thấy nhận xét này. Bài chờ điểm hoặc chưa mở đáp án thì chưa hiện.

## B. Giao diện

```
Khá vững
Em đúng 19/28 câu Vật lý, và …một câu so với lần trước.

Làm tốt        Khí lý tưởng
Mất điểm ở     Câu đúng sai: chỉ lệch một ý là điểm cả câu giảm mạnh.
Làm ngay       Luyện 4 câu đúng sai, xét từng ý riêng.

[ Sửa 9 câu sai ]          Xem từng phần
```

1. Một component dùng chung, đặt cạnh điểm. Ba dòng là danh sách nhãn và nội dung (`dl`), không phải bảng nhiều cột.
2. Không có điểm mạnh thì ẩn dòng "Làm tốt". Trọn điểm thì ẩn dòng "Mất điểm ở".
3. **Thay** danh sách mọi chuyên đề "đúng 0/1 câu" ở `pages/trial.js`. Danh sách đầy đủ chuyển vào "Xem từng phần", đóng sẵn.
4. **Gỡ ghi chú phòng hờ** ở trang kết quả: "12 câu chưa đủ để kết luận năng lực…", "không dùng để dự đoán điểm thi", "Kết quả không được lưu lại". Khách thì có nút "Đăng nhập để lưu kết quả".
5. Khối nhận xét xưng "em". Chữ ở các nút và phần khác giữ "bạn" theo Q77.
6. Tên khối là "Nhận xét", không ghi "Thầy Bằng đã chấm" vì không có người chấm từng bài.
7. Vẽ bằng `el()`, chữ thuần.

## Nghiệm thu

- [ ] 1.000 học sinh giả rơi đúng 1.000 kịch bản sau khi chuyển mã vào website.
- [ ] Hai bài cùng điểm, cùng kiểu mất điểm, yếu hai chuyên đề khác nhau: mỗi bài hiện đúng tên phần yếu của mình.
- [ ] Kết quả thật ở cả hai kho câu cho nhận xét khớp với bài: thử tay 5 bài (thấp, trung bình, cao, trọn điểm, hết giờ).
- [ ] Bài chưa mở đáp án không lộ gì qua nhận xét hoặc phản hồi mạng.
- [ ] Tải nhận xét lỗi thì trang kết quả vẫn dùng được.
- [ ] Màn 360px: thấy đủ nhận xét và nút chính mà không phải cuộn quá một màn.
