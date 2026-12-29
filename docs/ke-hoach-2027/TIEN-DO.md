# Tiến độ

Trạng thái: `chưa làm`, `đang làm`, `chờ cập nhật` (đã kiểm thử, đợi thầy xác nhận Supabase), `chờ thầy` (phần còn lại phụ thuộc vào thầy), `xong` (đã lên web thật và kiểm tra lại). Giai đoạn tiếp theo là dòng `đang làm`; nếu không có thì là dòng `chưa làm` đầu tiên mà mọi giai đoạn cần trước đã `xong`, `chờ cập nhật`, hoặc `chờ thầy` với phần mã đã đủ dùng.

| Số | Tệp | Cần trước | Trạng thái | Nhánh, PR |
|---|---|---|---|---|
| 00 | Đợt "5 phần" và đợt xử lý đáp án nghi sai: xem `docs/upgrade/13-STATUS.md` và `main` |  | xong | PR 33 đến 38 đã gộp |
| 01 | `giai-doan/01-go-nut-that.md` | 00 | xong | PR 39 |
| 02 | `giai-doan/02-nhan-xet-nang-luc.md` | 01 | xong | PR 40 |
| 03 | `giai-doan/03-kiem-tra-dau-vao.md` | 02 | xong | PR 42 |
| 04 | `giai-doan/04-menu-hoc-sinh.md` | 03 | xong | PR 44 |
| 05 | `giai-doan/05-phong-luyen-de.md` | 04 | xong | PR 45 |
| 06 | `giai-doan/06-goi-hoc-va-cong-dong.md` | 03 | xong | PR 46 |
| 07 | `giai-doan/07-phan-loai-chuyen-de.md` | 00 | chờ cập nhật | PR 47 |
| 08 | `giai-doan/08-trang-chu-tin-tuc.md` | 03, 04 | chưa làm | |
| 09 | `giai-doan/09-nhiem-vu-va-cau-sai.md` | 02, 06, 07 | chưa làm | |
| 10 | `giai-doan/10-cham-hoc-va-streak.md` | 09 | chưa làm | |
| 11 | `giai-doan/11-thach-dau.md` | 06 | chưa làm | |
| 12 | `giai-doan/12-quan-tri-giao-vien-so-lieu.md` | 08, 10, 11 | chưa làm | |

## Điểm dừng

Ghi khi phiên có thể bị ngắt, tối đa 10 dòng, xóa khi giai đoạn xong: việc đã xong, việc đang dở, tệp đang sửa, lệnh cần chạy tiếp.

## Hàng chờ database

| Thứ tự | Giai đoạn | Migration, dữ liệu | PR | Cách hoàn tác |
|---|---|---|---|---|
| 1 | 07 | `20261229200000_topic_batches.sql`, rồi 7 tệp nhãn (Lịch sử, Địa lý, Tin học, Hóa học, Công nghệ, Sinh học, GDKTPL) | 47 | `private.undo_batch('chuyen-de-2027-<mã môn>')`, rồi tệp cùng tên trong `docs/upgrade/hoan-tac` |

## Việc chờ thầy

| Giai đoạn | Cần thầy làm gì | Phần nào đang ẩn hoặc chưa mở |
|---|---|---|

## Chỗ mã khác với kế hoạch

## Việc còn nợ
