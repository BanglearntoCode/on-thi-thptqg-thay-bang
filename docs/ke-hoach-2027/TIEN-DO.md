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
| 07 | `giai-doan/07-phan-loai-chuyen-de.md` | 00 | xong | PR 47 |
| 08 | `giai-doan/08-trang-chu-tin-tuc.md` | 03, 04 | xong | PR 49 |
| 09 | `giai-doan/09-nhiem-vu-va-cau-sai.md` | 02, 06, 07 | xong | PR 51 |
| 10 | `giai-doan/10-cham-hoc-va-streak.md` | 09 | xong | PR 52 |
| 11 | `giai-doan/11-thach-dau.md` | 06 | đang làm | |
| 12 | `giai-doan/12-quan-tri-giao-vien-so-lieu.md` | 08, 10, 11 | chưa làm | |

## Điểm dừng

Ghi khi phiên có thể bị ngắt, tối đa 10 dòng, xóa khi giai đoạn xong: việc đã xong, việc đang dở, tệp đang sửa, lệnh cần chạy tiếp.

## Hàng chờ database

| Thứ tự | Giai đoạn | Migration, dữ liệu | PR | Cách hoàn tác |
|---|---|---|---|---|
| | | Không có việc đang chờ | | |

## Việc chờ thầy

| Giai đoạn | Cần thầy làm gì | Phần nào đang ẩn hoặc chưa mở |
|---|---|---|
| 06 | Gửi link nhóm Zalo, giá và thời hạn các gói, 2 đến 3 câu giới thiệu | Khối nhóm Zalo, bảng giá, lời giới thiệu |
| 07 | Đọc 20 câu mẫu mỗi môn (`chuyen-de-2027/cau-mau.md` trong thư mục dự án), báo mã câu xếp sai | Không có |
| 08 | Duyệt 8 tin nháp ở Quản trị, mục Tin tuyển sinh, bấm Đăng tin với tin đồng ý | Dòng tin ở trang chủ |
| 11 | Thêm ít nhất 1 câu Toán vào kho công khai (Quản trị, Quản lý học liệu, Đề miễn phí và bài thử, Kho câu công khai) | Toán chưa có trong mục Thách bạn bè vì mới có 29/30 câu công khai |

## Chỗ mã khác với kế hoạch

## Việc còn nợ
