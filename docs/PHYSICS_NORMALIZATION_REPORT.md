# Kết quả chuẩn hóa Vật lý, đề 01 đến 26

Gói `VatLy_2026_V3` (bản phát hành `VL26-V3`), định dạng `vat-ly-v3`. Gói chứa đề và đáp án nên không nằm trong Git. Bộ gốc không có đề 15, nên có 25 đề.

| Mục | Số lượng |
|---|---:|
| Đề | 25 |
| Câu | 700 (450 nhiều lựa chọn, 100 đúng sai, 150 trả lời ngắn) |
| Câu đã thành chữ, công thức, bảng | 696, thêm 4 câu có hình cần xem lại |
| Nhóm dữ kiện chung | 24 |
| Câu hoặc nhóm có bảng số liệu | 14 |
| Lời giải viết lại từng bước | 699 (`VL26-13-28` thiếu hình nên không giải được) |
| Hình tách riêng | 220 của 218 câu, 2,0 MB |
| Ảnh gốc giữ để đối chiếu | 1.400, 62,1 MB |
| Dạng bài | 43 dạng trong 5 chuyên đề |
| Hằng số đầu đề viết lại bằng công thức | 18 đề |

## Trạng thái duyệt

| Nhóm | Số câu |
|---|---:|
| Đáp án trùng với tài liệu nguồn, không có cờ, dùng được nút duyệt cả đề | 625 |
| Có cờ, phải mở từng câu | 75 |
| trong đó đang bị chặn cho tới khi thầy chốt | 49 |
| Ghi chú tham khảo, không chặn | 24 |

Danh sách từng câu ở `reports/physics-needs-review.csv` trong gói giao. Số liệu ảnh ở `reports/media-normalization-summary.csv`.

## Nguyên tắc đã theo

- Lỗi in trong đề gốc giữ nguyên văn. Đề xuất sửa nằm riêng ở cờ kiểm tra. 26 chỗ từng được sửa khi soạn lời giải đã trả về đúng bản in.
- Chỉ sửa lỗi chính tả không đổi nghĩa; mọi thay đổi ghi trong bảng `change_log` của gói.
- Mã câu, mã đề, vị trí câu, số trang giữ nguyên. Dữ kiện chung có mã mới `VL26-V3-DK-…` vì nội dung nhóm cũ không sửa đè được.
- Mọi đáp án và lời giải là bản nháp cho tới khi thầy duyệt.

## Đề 27 đến 57

Không nằm trong bản này. Khi áp dụng, 31 đề này chuyển sang "đã cất" và các chuyên đề cũ rời khỏi khóa. Không xóa đề, câu hay ảnh. Muốn giữ lại thì thêm `--keep-others`, hoặc quay lại bản cũ bằng `--restore`.
