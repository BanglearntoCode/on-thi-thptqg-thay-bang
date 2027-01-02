# Trạng thái dự án

Cập nhật: 02/01/2027. **Bảy môn Hóa, Sinh, Sử, Địa, GDKTPL, Tin, Công nghệ đã nhập (238 đề, 6.222 câu); 220 đề mở cho học sinh, 14 đề giữ cho thi thử chung, 4 đề đã cất ([SEVEN_SUBJECTS_2026_IMPORT.md](SEVEN_SUBJECTS_2026_IMPORT.md)).** **Toán, Vật lý và Tiếng Anh đã mở trên website. Học sinh vào học được khi thầy cấp quyền hoặc mã học. Đáp án Toán, Vật lý được duyệt theo đợt, chưa có người đọc lại từng câu ([upgrade/12-STATUS.md](upgrade/12-STATUS.md)).**

## Đang làm

Ngày 02/01/2027 làm xong mua khóa bằng quét mã QR (Q183 đến Q188), **đang tắt**. Chờ thầy: tạo webhook ở SePay, dán khóa, điền tài khoản nhận tiền, điều khoản, chính sách hoàn tiền, rồi tự bật ở Quản trị, mục Giá bán. Từng bước ở [BAN-KHOA.md](BAN-KHOA.md).

Ngày 01/01/2027 tách đề miễn phí khỏi khóa học ở trang chủ, trang môn, trang TSA và sửa thứ tự câu bài thử Toán (Q181, Q182). Đề trọn bộ TSA số 1 còn nháp nên phần miễn phí của TSA là ba đề từng phần.

Ngày 30/12/2026 mở lối luyện chuyên đề cho bảy môn chưa có khóa chuyên đề riêng (Q179). GDKTPL có 38 chuyên đề, 15 chuyên đề dưới 10 câu nên chưa luyện được; cách gộp đang chờ thầy chọn.

Khóa TSA (30/12/2026): 15 đề, 1.500 câu, 415 hình đã ở hệ thống thật, đợt nhập `tsa-2027-dot-1`, đợt duyệt `tsa-2027-duyet-1`, đợt mở `tsa-2027-mo-1`. 45 đề từng phần đã phát hành, ba phần của Đề 1 miễn phí. 15 đề trọn bộ còn nháp. Kỳ thi TSA, HSA vẫn ẩn; thầy bật ở Quản trị, mục TSA, HSA. Đáp án lấy theo gói, chưa giải lại độc lập trừ Toán và Đọc hiểu của Đề 1 (Q177). Hoàn tác: `private.undo_batch` cho hai đợt duyệt, mở; `npm run import:program -- --undo tsa-2027-dot-1` cho đợt nhập.

Ngày 30/12/2026 sửa trang kết quả: ghi câu đúng một phần, nhận xét dùng "em", làm quá nhanh thì khuyên làm lại chậm hơn; bỏ dòng ghi tên người biên soạn ở trang học sinh.

Đợt 2 (mục 13 đến 17: sao lưu Google Drive, tìm thấy trên Google, lộ trình từng tuần, thi thử chung, nhắc học): yêu cầu ở [ke-hoach-2027/dot-2.md](ke-hoach-2027/dot-2.md), tiến độ ở `TIEN-DO.md`.

Ngày 30/12/2026 làm lại trang chủ, menu và trang tin `tin.html` (Q144 đến Q148). Mốc thi ở `config/exam-milestones.js` cần sửa tay khi trường đổi lịch.

Kế hoạch 2027 gồm 12 giai đoạn: tiến độ, hàng chờ và việc chờ thầy ở [ke-hoach-2027/TIEN-DO.md](ke-hoach-2027/TIEN-DO.md). Đã lên web thật: quản trị, giáo viên và số liệu quyết định (12), link thách đấu (11), lịch học và streak (10), nhiệm vụ hôm nay, lịch ôn câu sai và bản đồ chuyên đề (09), trang chủ mới và tin tuyển sinh, 8 tin đã đăng (08), phân loại chuyên đề cho bảy môn, đã nạp nhãn ngày 29/12/2026 (07), menu học sinh 5 mục và trang cá nhân (04), phòng thi dùng chung toàn màn hình (05), gói học và kho câu công khai (06), nhận xét theo quy tắc sau mỗi bài (02), kiểm tra đầu vào cho cả 10 môn với 96 câu soạn riêng, đợt `dau-vao-2026-12-29` (03), menu học sinh 5 mục và trang cá nhân (04).

Bài thử, đề miễn phí và làm lại khung Quản trị, Giáo viên, Góc học tập: đã xong 5 phần, chi tiết ở [upgrade/13-STATUS.md](upgrade/13-STATUS.md).

Gói nâng cấp 12 prompt đã làm hết, nghiệm thu lần B đạt 59/59 ca ([upgrade/06-STATUS-B.md](upgrade/06-STATUS-B.md)). Tiến độ ở [upgrade/INDEX.md](upgrade/INDEX.md), quy tắc chung ở [upgrade/RULES.md](upgrade/RULES.md).

## Đã có

- Database, quyền, bộ chấm, lưu trữ ảnh riêng tư. Kết quả kiểm thử ở [TEST_REPORT_MATH.md](TEST_REPORT_MATH.md).
- Trang khóa học, chuyên đề, lý thuyết, làm bài, kết quả, góc học tập, quản trị, giáo viên.
- Luyện đề Toán và Tiếng Anh dùng chung: danh sách, phòng thi, kết quả, luyện tập, câu sai, quản trị. Toán có thêm trang chuyên đề và trang nhập, duyệt đáp án. Lỗi dữ liệu cần thầy xem ở [loi-du-lieu.md](loi-du-lieu.md).
- Vật lý chuẩn hóa: 25 đề (01 đến 26, không có đề 15), 700 vị trí câu, đã mở ngày 28/12/2026. Đề 27 đến 57 đã cất. Kết quả ở [PHYSICS_NORMALIZATION_REPORT.md](PHYSICS_NORMALIZATION_REPORT.md), việc còn lại ở [CONTENT_NORMALIZATION_CHECKPOINT.md](CONTENT_NORMALIZATION_CHECKPOINT.md).
- Toán dạng chữ và công thức (49 đề, 6 chuyên đề, 1.643 câu có đáp án đề xuất và lời giải): đã nằm trên Supabase thật, đã mở ngày 28/12/2026. 75 đề TT đang tạm ẩn. Xem [MATH_2026_IMPORT.md](MATH_2026_IMPORT.md).
- Sổ câu sai chung cho mọi môn: xong, migration đã áp dụng thật ngày 28/12/2026 ([upgrade/08-STATUS.md](upgrade/08-STATUS.md)).
- Chuyên đề Toán 07 đến 13: đã nhập lên Supabase thật ngày 28/12/2026. Đủ 13 chuyên đề đã mở, 1.242 câu và 49 bài lý thuyết dạng chữ ([upgrade/01-STATUS.md](upgrade/01-STATUS.md)).
- Vật lý theo chuyên đề: 42 bài lý thuyết, 51 câu soạn thêm, 4 bài kiểm tra đã mở ngày 28/12/2026 ([upgrade/02-STATUS.md](upgrade/02-STATUS.md)).
- Thay câu lỗi: 51 câu Vật lý và 8 câu Toán đã thay trên Supabase thật ([upgrade/03-STATUS.md](upgrade/03-STATUS.md)).
- Quản lý học liệu, 15 lượt, lộ trình mở khóa: đã chạy trên hệ thống thật ([upgrade/04-STATUS.md](upgrade/04-STATUS.md)).
- Giao diện học sinh (hai lối vào mỗi môn, trạng thái quyền rõ ràng, số lượt còn lại): xong, migration `20261228170000` đã áp dụng lên Supabase thật ([upgrade/05-STATUS.md](upgrade/05-STATUS.md)).
- Lớp học và giao bài: đã chạy trên hệ thống thật ([upgrade/09-STATUS.md](upgrade/09-STATUS.md)).
- Báo lỗi câu hỏi: đã chạy trên hệ thống thật ([upgrade/11-STATUS.md](upgrade/11-STATUS.md)).
- Vận hành: tăng tốc đã chạy thật, công cụ sao lưu đã thử bằng dữ liệu giả, chưa có bản sao lưu thật ([upgrade/10-STATUS.md](upgrade/10-STATUS.md), [BACKUP.md](BACKUP.md)).
- Công cụ nhập gói học liệu. Số liệu ở [MATH_2026_IMPORT.md](MATH_2026_IMPORT.md).

## Supabase

| Mục | Giá trị |
|---|---|
| Project ref | `xjiaogrnzhjfssmfkdhj` (Singapore, gói miễn phí) |
| Migration, danh mục môn | `20261228120000_thpt_import_snapshot`, `20261228130000_physics_topics`, `20261228140000` đến `160000` áp dụng ngày 28/12/2026, nội dung hàm khớp mã băm với kho mã; danh sách trên Supabase ghi mốc giờ lúc áp dụng (`20261228104948` cho tệp đầu) thay vì mốc trong tên tệp. `20261228030000_content_releases` và `20261228100000_thpt_replace_set` áp dụng ngày 28/12/2026. Trước đó đã áp dụng 13 migration đầu, hai migration Vật lý `20261227090000`, `20261227090100` và hai migration Toán `20261227100000`, `20261227100100` ngày 27/12/2026; mã hàm, bảng, ràng buộc đối chiếu khớp với bản kiểm thử |
| Mới nhất | `20270102100000_shop` áp dụng ngày 02/01/2027, 37 hàm khớp mã băm, 13 quyền học giữ nguyên, chức năng mua đang tắt; Edge Function `nhan-tien` đã đưa lên, chưa có khóa nên từ chối mọi yêu cầu. Trước đó: Mọi migration tới `20261230130000_study_push` đã áp dụng ngày 30/12/2026, nội dung hàm khớp mã băm; Edge Function `sao-luu`, `nhac-hoc` đã đưa lên cùng ngày (trên Supabase ghi mốc giờ lúc áp dụng) |
| Đề Tiếng Anh | 45 đề, 1.800 câu, 1.800 đáp án, đối chiếu từng bảng khớp gói. Khóa `anh-luyen-de-2026` thầy đã mở ngày 27/12/2026, chưa cấp quyền cho ai |
| Toán 2026 | Khóa `toan-de-thi-2026` (49 đề, 1.078 câu đang dùng) và `toan-theo-chuyen-de-2026` (13 chuyên đề đã mở, 49 bài lý thuyết dạng chữ, 1.242 câu đang dùng); 1.650 câu đề TT tạm ẩn. Hai khóa đang mở, chưa cấp quyền cho ai. Ảnh trong kho riêng tư `thpt-media`, tên và dung lượng khớp gói |
| Hai khóa Toán cũ | `toan-chuyen-de-2026`, `toan-luyen-de-2026`: đọc lại ngày 28/12/2026 thấy đang mở, mọi đề bên trong là nháp. Chờ thầy quyết định có cất lại không |
| Security Advisor | Chỉ còn cảnh báo có chủ ý: hàm `security definer` cho người đăng nhập gọi (mỗi hàm tự kiểm tra quyền), `course_catalog` cho khách, và bảng `private` không có policy (nghĩa là không ai đọc thẳng được) |
| Website | Đã gắn project này trong `runtime.js` và CSP |
| Hosting | Cloudflare Pages, https://thaytranbang.com (địa chỉ cũ https://on-thi-thptqg-thay-bang.pages.dev vẫn chạy, chưa chuyển hướng), tự cập nhật từ `main`, chỉ xuất bản thư mục `public`, không có lệnh build |
| Đăng nhập | Chỉ dùng Google (OAuth ở chế độ In production). Đăng ký bằng email và mật khẩu đã tắt |
| Quản trị | Đã cấp cho một tài khoản, đã bật xác thực hai lớp |
| Edge Function `nhap-lieu`, `nhap-toan`, `nhap-vat-ly` | Cổng nhập tạm, đã khóa. Xóa được trên trang Supabase |

Không dùng bất kỳ project nào khác. Gói miễn phí tạm dừng project sau một thời gian không ai dùng và không có sao lưu tự động: cần giữ gói học liệu gốc, và cân nhắc gói trả phí trước khi có học sinh thật.

## Chưa có

| Hạng mục | Cần gì |
|---|---|
| Đáp án Toán | Phần đang mở đã duyệt theo đợt, 25 câu có ghi chú nên xem lại. Phần đang ẩn chưa có đáp án, trừ 23 câu. Bài thi có câu thiếu đáp án sẽ chờ điểm |
| Quyền dùng tài liệu Toán | Thầy báo đã có đủ quyền dùng đề (27/12/2026). Hai khóa vẫn ở dạng nháp, thầy tự mở |
| Chuyển hướng địa chỉ cũ | Tên miền `thaytranbang.com` đã thay địa chỉ `pages.dev` trong mã ngày 01/01/2027. Còn bước 5 và 6 trong `docs/TEN-MIEN.md` |
| Kết quả Tiếng Anh trong báo cáo lớp của giáo viên | Chưa làm, báo cáo lớp mới có khóa Toán |
| Mở đề Vật lý | Xác nhận quyền dùng nguồn và hằng số từng đề; duyệt 625 câu bằng nút duyệt cả đề, 75 câu có cờ duyệt từng câu |
| Giao bài cho lớp | Chưa làm |
| Thi thử chung | Bảy môn mới có 14 đề đang giữ. Toán, Tiếng Anh, Vật lý chưa có đề để dành: Toán và Vật lý có đề đã cất, Tiếng Anh cần đề mới |

## Điểm cần lưu ý

- Gói học liệu, PDF và ảnh không lên GitHub, nên thầy cần giữ bản gốc.
- Học sinh đa số dưới 18 tuổi: đã có trang `quyen-rieng-tu.html`; việc xóa dữ liệu theo yêu cầu hiện làm bằng tay.
- Cấu trúc đề ở `subjects.js` theo Quyết định 764/QĐ-BGDĐT, chưa đối chiếu với văn bản gốc của Bộ.

## Bước tiếp theo

Thầy nhập hoặc duyệt đáp án ở trang quản trị Đáp án, mở khóa Toán, rồi thử làm bài bằng tài khoản học sinh trên website thật.
