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
| 13 | `dot-2.md` mục 13: sao lưu mỗi đêm lên Google Drive | 12 | chờ thầy | PR 58, thầy còn bước thiết lập |
| 14 | `dot-2.md` mục 14: trang riêng từng môn, sitemap | 13 | xong | PR 58 |
| 15 | `dot-2.md` mục 15: lộ trình từng tuần | 14 | xong | PR 58 |
| 16 | `dot-2.md` mục 16: buổi thi thử chung | 15 | xong | PR 60 |
| 17 | `dot-2.md` mục 17: nhắc học | 16 | chờ thầy | PR 61, thầy còn bước thử trên iPhone |
| 18 | Khóa TSA, khung HSA. Phần 1: database kỳ thi, đề trọn bộ | 16, 17 | xong | PR 62 |
| 19 | TSA phần 2: dạng câu mới, cách chấm | 18 | xong | PR 62 |
| 20 | TSA phần 3: chuyên đề và kỹ năng | 19 | xong | PR 62 |
| 21 | TSA phần 4: định dạng gói, lệnh nhập | 20 | xong | PR 62 |
| 22 | TSA phần 5, 6, 7: giao diện, phòng thi, chấm chi tiết | 21 | xong | PR 62, PR 63 |
| 23 | TSA phần 8: nhập 15 đề | 22 | xong phần nhập; giải lại và sửa form để sau | PR 64 |

## Điểm dừng

Ghi khi phiên có thể bị ngắt, tối đa 10 dòng, xóa khi giai đoạn xong: việc đã xong, việc đang dở, tệp đang sửa, lệnh cần chạy tiếp.

Khóa TSA: phần 1 đến 7 đã lên web (PR 62, 63); phần 8 đã nhập, duyệt theo gói và mở đề từng phần. Yêu cầu, gói đã sửa và nhật ký `nhat-ky.md` ở `/mnt/project-files/tsa/`, không đưa vào Git. Việc để dành khi thầy có hạn mức: giải lại đáp án (câu nghi ngờ ghi trong nhật ký), đổi khoảng 10 đến 12 câu Toán mỗi đề cho đúng form, dồn Khoa học về 8 bài đọc 5 câu, gán lại mức độ, rồi mở đề trọn bộ. Không đổi được dạng của câu đã nhập: câu đổi dạng phải là câu mới.

## Hàng chờ database

Không còn bản nào chờ. Ngày 30/12/2026 đã chạy trên hệ thống thật, theo thứ tự, tám migration của khóa TSA (PR 62): `programs`, `question_formats`, `program_topics` rồi `supabase/seed/subjects_programs.sql`, `program_import`, `program_home`, `program_practice`, `program_results`, `notebook_topic_name`. Đối chiếu: mọi hàm trong `public`, `private`, `app` giống bản kiểm thử. Hoàn tác từng bản ở `docs/upgrade/hoan-tac/`, theo thứ tự ngược lại. Bản sao lưu trước khi chạy: schema `backup_20261230_tsa`.

Lỗi đã xảy ra: từ 15:03 đến 15:15 ngày 30/12/2026, nút luyện từ sổ câu sai báo lỗi vì cột mới `topics.kind` trùng tên một biến trong `start_notebook_practice`. Đã sửa bằng `notebook_topic_name`. Nguyên nhân: đưa migration lên hệ thống thật khi mới chạy một phần kiểm thử. Từ nay chạy trọn `npm test` trước mỗi lần áp dụng.

## Việc chờ thầy

| Giai đoạn | Cần thầy làm gì | Phần nào đang ẩn hoặc chưa mở |
|---|---|---|
| 19 | Nếu có dịp thi thử trên máy của Bách khoa: xem câu kéo thả, điền ô trả lời thế nào, có được quay lại phần trước không. Trang thi thử của họ không đọc được từ đây nên giao diện phòng thi dựng theo quy chế và mô tả công khai | Không có |
| 13 | Vào Quản trị, mục Sao lưu, làm theo các bước trên màn hình. Sáng hôm sau mở lại xem dấu "Đã sao lưu" | Lịch sao lưu mỗi đêm |
| 14 | Mua tên miền rồi làm theo `docs/TEN-MIEN.md`; xác minh Search Console | Địa chỉ trong sitemap đang là địa chỉ hiện tại |
| 15 | Đọc danh sách chuyên đề phải học trước (Q152), báo chỗ sai | Không có |
| 16 | Tạo buổi thi đầu tiên ở Quản trị, mục Thi thử. Toán, Vật lý chọn đề đã cất hoặc đề mới; Tiếng Anh cần đề mới | Dòng "Buổi thi tới" ở trang chủ chỉ hiện khi có buổi thi |
| 17 | Thử nhắc học trên iPhone theo mục cuối của `docs/NHAC-HOC.md` | Không ẩn gì; phần iPhone mới thử bằng trình duyệt giả lập |
| 06 | Gửi link nhóm Zalo, giá và thời hạn các gói, 2 đến 3 câu giới thiệu | Khối nhóm Zalo, bảng giá, lời giới thiệu |
| 07 | Đọc 20 câu mẫu mỗi môn (`chuyen-de-2027/cau-mau.md` trong thư mục dự án), báo mã câu xếp sai | Không có |
| 11 | Thêm ít nhất 1 câu Toán vào kho công khai (Quản trị, mục Kho công khai, Toán) | Toán chưa có trong mục Thách bạn bè vì mới có 29/30 câu công khai |

## Chỗ mã khác với kế hoạch

- Giai đoạn 12 làm một PR thay vì hai (Q139).

## Việc còn nợ

Xếp theo ảnh hưởng tới học sinh.

1. **Chưa có bản sao lưu thật** tới khi thầy thiết lập ở Quản trị, mục Sao lưu. Đã thử lấy và khôi phục bằng dữ liệu giả; chưa thử khôi phục từ một bản của hệ thống thật.
2. **Đáp án duyệt theo đợt (Q80), chưa có người đọc lại từng câu.** Mục Duyệt câu hỏi, "Câu cần soát trước" sẽ chỉ ra câu nên đọc trước khi có đủ 20 em trả lời.
3. Toán chưa có trong Thách bạn bè, thiếu 1 câu công khai.
4. Câu có hình chưa vào kho công khai vì ảnh nằm trong kho riêng tư, nên bài đầu vào và thách đấu chỉ có câu chữ.
5. Nhãn chuyên đề của bảy môn do AI xếp, mới kiểm tra mẫu 5%.
6. Chưa thử trên website thật bằng tài khoản học sinh thật: nhiệm vụ, streak, thách đấu, giao bài. Mới thử bằng dữ liệu giả.
7. Thi thử chung mới thử bằng 60 tài khoản giả trên máy thử (PostgreSQL 16, 10 kết nối): không mất câu nào, 95% lần lưu dưới 45 ms. Chưa đo trên website thật.
8. Ngày thi 11/6/2027 là dự kiến, quản trị sửa ở Quản trị, mục Tin, khung Ngày thi (Q151).
9. Trong khoảng một đến hai phút sau mỗi lần phát hành, Cloudflare trả lẫn tệp cũ và tệp mới, trang có thể trống tới khi tải lại. Không phát hành trong khung 19:00 đến 21:00. Cách sửa dứt điểm: gắn số phiên bản vào đường dẫn tệp JavaScript.
10. Tính "Câu cần soát trước" chậm dần theo số bài làm, xem lại khi vượt khoảng 500.000 câu trả lời (Q140).
