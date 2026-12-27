# Nhiệm vụ: soạn lời giải chi tiết {{SO_CAU}} câu {{MON}}, làm lần lượt {{SO_DOT}} đợt

Thư mục này đã chia sẵn thành {{SO_DOT}} đợt trong `dot/`. Bạn đọc ảnh, giải, và lưu kết quả vào `ket-qua/`. Không sửa gì trong `dot/` và `cong-cu/`.

| Đường dẫn | Nội dung |
|---|---|
| `dot/<số>-<mã đợt>/1-giai.md` | Yêu cầu, định dạng và ví dụ của đợt |
| `dot/<số>-<mã đợt>/2-kiem-tra.md` | Yêu cầu cho lần giải thứ hai |
| `dot/<số>-<mã đợt>/de-….png` | Đề bài |
| `dot/<số>-<mã đợt>/nguon-….png` | Lời giải của tài liệu nguồn |
| `cong-cu/` | Công cụ kiểm tra tệp kết quả, chạy bằng Node.js |

## Mỗi đợt làm đúng thứ tự

1. Đọc `1-giai.md` của đợt.
2. Xem hết ảnh `de-….png`, tự giải và ghi đáp án vào `ket-qua/<mã đợt>.kiem-tra.json` theo định dạng ở `2-kiem-tra.md`. **Chưa mở ảnh `nguon-…` ở bước này.** Ghi xong thì không sửa tệp này nữa, vì nó dùng để đối chiếu.
3. Mở ảnh `nguon-….png`, so đáp án, rồi viết lời giải đầy đủ vào `ket-qua/<mã đợt>.json`.
4. Chạy công cụ kiểm tra:

   ```bash
   node cong-cu/tools/check-solutions.mjs --known cong-cu/danh-sach-cau.json --file ket-qua/<mã đợt>.json --file ket-qua/<mã đợt>.kiem-tra.json
   ```

   Sửa hết dòng `lỗi`. Dòng `lệch` và `khác đáp án đang có` thì giải lại câu đó. Vẫn khác thì giữ kết quả của bạn, đặt `confidence` là `can_xem` và nói rõ lý do. **Không đổi đáp án chỉ để hết cảnh báo.**
5. Ghi một dòng vào `ket-qua/TIEN-DO.md`: mã đợt, số câu, số câu lệch nguồn, số câu cần xem. Rồi sang đợt kế tiếp.

## Quy tắc

- Không mở `cong-cu/danh-sach-cau.json`: tệp này có đáp án của nguồn, chỉ công cụ dùng.
- Đợt đầu tiên là đợt thử. Làm xong thì **dừng, tóm tắt kết quả và chờ tôi đồng ý** rồi mới làm tiếp.
- Bắt đầu phiên mới thì đọc `ket-qua/TIEN-DO.md` và làm tiếp từ đợt chưa có.
- Chất lượng quan trọng hơn số lượng. Sắp hết dung lượng thì dừng ở cuối một đợt, không làm vội.
- Không gửi ảnh, đề hay kết quả lên dịch vụ nào khác.
- Mọi kết quả là bản nháp, giáo viên duyệt sau.
