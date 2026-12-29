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
| 11 | `giai-doan/11-thach-dau.md` | 06 | xong | PR 53 |
| 12 | `giai-doan/12-quan-tri-giao-vien-so-lieu.md` | 08, 10, 11 | xong | PR 54 |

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
| 11 | Thêm ít nhất 1 câu Toán vào kho công khai (Quản trị, mục Kho công khai, Toán) | Toán chưa có trong mục Thách bạn bè vì mới có 29/30 câu công khai |

## Chỗ mã khác với kế hoạch

- Giai đoạn 12 làm một PR thay vì hai (Q139).

## Việc còn nợ

Xếp theo ảnh hưởng tới học sinh.

1. **Chưa có bản sao lưu thật.** Công cụ đã có và đã thử bằng dữ liệu giả. Cần chạy trên máy thầy theo `docs/BACKUP.md` vì cần mật khẩu database, không gửi qua chat.
2. **Đáp án duyệt theo đợt (Q80), chưa có người đọc lại từng câu.** Mục Duyệt câu hỏi, "Câu cần soát trước" sẽ chỉ ra câu nên đọc trước khi có đủ 20 em trả lời.
3. Toán chưa có trong Thách bạn bè, thiếu 1 câu công khai.
4. Câu có hình chưa vào kho công khai vì ảnh nằm trong kho riêng tư, nên bài đầu vào và thách đấu chỉ có câu chữ.
5. Nhãn chuyên đề của bảy môn do AI xếp, mới kiểm tra mẫu 5%.
6. Chưa thử trên website thật bằng tài khoản học sinh thật: nhiệm vụ, streak, thách đấu, giao bài. Mới thử bằng dữ liệu giả.
7. 14 đề giữ cho thi thử chung chưa có chức năng thi thử chung.
8. Ngày thi 11/6/2027 là dự kiến, sửa `EXAM_RULES.examDay` khi có lịch chính thức (Q123).
9. Trong khoảng một đến hai phút sau mỗi lần phát hành, Cloudflare trả lẫn tệp cũ và tệp mới, trang có thể trống tới khi tải lại. Không phát hành trong khung 19:00 đến 21:00. Cách sửa dứt điểm: gắn số phiên bản vào đường dẫn tệp JavaScript.
10. Tính "Câu cần soát trước" chậm dần theo số bài làm, xem lại khi vượt khoảng 500.000 câu trả lời (Q140).
