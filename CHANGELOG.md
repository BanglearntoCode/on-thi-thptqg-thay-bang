# Nhật ký thay đổi

## 02/01/2027: Mua khóa bằng quét mã QR chuyển khoản (đang tắt)

- Học sinh chọn gói, quét QR, tiền vào tài khoản của thầy thì web tự mở đúng khóa. Có link gửi bố mẹ trả giúp, "Đơn của tôi" ở Trang cá nhân, trang Điều khoản mua khóa. Chỗ báo "Cần mã học" dẫn tới đúng gói của môn.
- Quản trị có nhóm "Bán khóa": Đơn hàng (cần xem, cần liên hệ, mở tay, hoàn tiền, doanh thu, CSV) và Giá bán (giá, tài khoản nhận tiền, điều khoản, công tắc). Tổng quan nhắc đơn cần xem.
- Database: `20270102100000_shop.sql`. Edge Function `nhan-tien` nhận tín hiệu của SePay. Cách dùng, cách hoàn tác: `docs/BAN-KHOA.md`.
- Chức năng đang tắt: trang Gói học vẫn là nút liên hệ. Không đổi quyền của học sinh nào. Trang Quyền riêng tư thêm phần mua khóa.

## 02/01/2027: Sửa 4 kiểm thử lỗi trên máy Windows và vào cuối tuần

- Kiểm thử trang tìm kiếm đọc đúng đường dẫn trên Windows, kể cả khi tên thư mục có dấu cách.
- Kiểm thử lộ trình không còn phụ thuộc hôm chạy là thứ mấy. Thêm kiểm thử học sinh bắt đầu ở từng ngày trong tuần.
- Chỉ sửa kiểm thử. Không đổi website, không đổi database.

## 01/01/2027: Đề miễn phí tách khỏi khóa học

- Sửa lỗi: bài 12 câu môn Toán hiện câu theo thứ tự 1, 6, 2, 4, 5, 3. Nay mọi bài thử, bài đầu vào, bài thách đấu, trang kết quả và bảng số câu đều tăng dần. Mã câu và cách chấm không đổi.
- Trang chủ có hai nút lớn "Làm đề thi thử THPTQG" (chọn môn rồi vào đề) và "Thi thử TSA", nhãn "Miễn phí" chỉ hiện khi máy chủ xác nhận có đề. Kiểm tra đầu vào thành nút phụ. Trang chủ không còn tự bật hộp thoại chọn khối.
- Trang môn chia hai khu "Miễn phí" và "Khóa đầy đủ". Trang TSA để đề miễn phí lên đầu.
- Nhãn "Miễn phí", "Trong khóa" ở danh sách đề, trang giới thiệu đề, phòng thi. Nộp đề miễn phí xong thì có lời mời xem khóa.
- Database: thêm hai hàm đọc `program_free`, `practice_topic_count` (`20270101100000_free_offers.sql`). Không mở thêm đề.

## 01/01/2027: Chuyển sang tên miền thaytranbang.com

- Địa chỉ chính thức của website là `https://thaytranbang.com`: sitemap, robots, địa chỉ chính thức và ảnh gửi link của mọi trang, địa chỉ liên hệ của dịch vụ nhắc học.
- Địa chỉ `pages.dev` cũ vẫn chạy, chưa chuyển hướng. Không đổi database.

## 30/12/2026: Kết quả đề trọn bộ TSA theo bố cục phiếu điểm

- Đầu trang có thẻ điểm ước tính kèm số câu đúng từng phần, nút "Xem từng câu" và cột thông tin bài thi. Bảng từng phần chuyển thành mục thu gọn.
- Lượt dừng giữa chừng cũng có điểm, phần chưa làm tính 0 câu; không vào biểu đồ so các lần.
- Chỉnh công thức ước tính theo một bài thi thật: `middle` từ 50 thành 53, điểm ở khoảng giữa thấp hơn trước chừng 2 điểm. Xem Q180. Không đổi database.

## 30/12/2026: Điểm TSA ước tính

- Kết quả đề trọn bộ TSA có "Điểm TSA ước tính" cạnh số câu đúng; bảng so các lần trước ghi điểm của từng lượt. Lượt thiếu phần hoặc dừng giữa chừng không có điểm. Cách tính và cách chỉnh: Q180. Không đổi database.

## 30/12/2026: Mở lối luyện chuyên đề cho bảy môn

- Hóa, Sinh, Sử, Địa, GDKTPL, Tin, Công nghệ: ô "Chuyên đề" mở trang luyện, ghi "Luyện N chuyên đề" thay cho "Đang chuẩn bị". Chưa có quyền thì ghi "Cần mã học".
- Danh sách "Chuyên đề ôn thi" ở trang môn: Toán đủ 13 chuyên đề, Vật lý đúng 5 chuyên đề đang mở, Địa lý bỏ "Kĩ năng địa lý" vì chưa có câu nào.
- Không đổi database.

## 30/12/2026: Tách menu TSA và HSA, trang chủ không còn trống khi mạng chậm

- Menu đầu trang, Góc học tập trên máy tính và hai ô trên điện thoại: mỗi kỳ thi một mục, mở thẳng trang của kỳ thi đó. Nhãn "Sắp có", "Đang ẩn". Khách xem trang giới thiệu trước khi đăng nhập. Menu thu vào nút khi màn hẹp hơn 1024px.
- Trang chủ của học sinh: trước đây lưới môn chờ bốn yêu cầu cùng xong nên một yêu cầu treo là trang trống. Nay lưới môn hiện ngay, phần cá nhân tải sau.
- Không đổi database.

## 30/12/2026: Khóa TSA, nhập 15 đề

- 1.500 câu, 130 bài đọc, 415 hình vào hệ thống thật. 45 đề từng phần đã phát hành, Đề 1 miễn phí, đề trọn bộ còn nháp. TSA và HSA vẫn ẩn.

## 30/12/2026: Khóa TSA, giao diện của phần 5, 6, 7

- Trang `luyen-thi.html` (hai thẻ TSA, HSA và trang từng kỳ thi), `phong-thi.html` (hướng dẫn, chuyển phần, phòng thi trọn bộ), `ket-qua-ky-thi.html` (kết quả chi tiết). Mục TSA, HSA ở quản trị để ẩn, hiện, mở đề và đặt đề miễn phí; cấp gói đủ ba phần ở tab Lớp và quyền học.
- Phòng thi: ngữ liệu và câu hỏi cuộn riêng, ô điền, kéo thả bằng chuột, ngón tay và bàn phím, tô sáng, báo khi còn 5 phút và 1 phút. Luyện từng phần xem được lời giải sau mỗi câu.
- Kỳ thi vẫn đang ẩn nên học sinh chưa thấy gì khác.

## 30/12/2026: Khóa TSA, phần máy chủ của phần 5, 6, 7

- Trang của kỳ thi, cấp quyền cả gói, luyện từng phần có lời giải từng câu, số liệu chấm chi tiết. Migration `20261230180000_program_home`, `20261230190000_program_practice`, `20261230200000_program_results`. Giao diện chưa có.
- Sửa lỗi luyện từ sổ câu sai do cột `topics.kind`: `20261230210000_notebook_topic_name`.
- Tám migration của khóa TSA đã chạy trên hệ thống thật; TSA và HSA vẫn ẩn.

## 30/12/2026: Khóa TSA, phần 3 và 4

- Danh mục chuyên đề, kỹ năng của ba phần thi TSA (`tools/program-topics.mjs`). Kỹ năng chỉ gắn thêm vào câu, không nằm trong bản đồ chuyên đề. Migration `20261230160000_program_topics`.
- Lệnh `npm run import:program` nhập gói `thay-bang-ky-thi-1`: từ chối gói lỗi, dò câu trùng, hoàn tác theo đợt. Đề trùng quá 20% với đề khác không phát hành được. Migration `20261230170000_program_import`.

## 30/12/2026: Khóa TSA, phần 2

- Thêm dạng câu nhiều đáp án, kéo thả; câu điền ô chấm được. Phần thi của kỳ thi riêng tính điểm theo cả câu, đề tốt nghiệp giữ nguyên cách chấm.
- Migration `20261230150000_question_formats`. Chưa có thay đổi nào học sinh nhìn thấy.

## 30/12/2026: Khóa TSA, phần 1

- Database cho kỳ thi riêng (TSA, HSA), đề trọn bộ nhiều phần nối tiếp và lượt làm trọn bộ. Học sinh chưa thấy gì khác: cả hai kỳ thi đang ẩn, mười môn hiện tại giữ nguyên.
- Migration `20261230140000_programs`.

## 30/12/2026: Cài web như ứng dụng và nhắc học

- Cài web lên màn hình chính; trang "Đang mất mạng"; lời mời cài sau khi xong nhiệm vụ.
- Trang cá nhân có mục Nhắc học: chọn giờ, ngày, tắt được. Buổi thi thử có nút nhắc trước 30 phút.
- Database: migration `20261230130000_study_push`. Edge Function `nhac-hoc`. Hướng dẫn: `docs/NHAC-HOC.md`.

## 30/12/2026: Thi thử chung

- Quản trị, mục Thi thử: tạo, sửa, hủy buổi thi, xem báo cáo, khôi phục bài. Trang mới `thi-thu.html`: phòng chờ, vào thi, kết quả và thứ hạng. Trang chủ có một dòng "Buổi thi tới".
- Database: migration `20261230120000_mock_exams`.

## 30/12/2026: Trang kết quả và nhận xét

- Bỏ dòng ghi tên người biên soạn ở mọi trang học sinh và khách. Trường `credit` trong database và trang quản trị giữ nguyên.
- Trang kết quả ghi rõ câu đúng một phần, ví dụ "Đúng 0/10 câu, 1 câu đúng một phần".
- Phần kết quả và nhận xét gọi học sinh thống nhất là "em".
- Làm quá nhanh so với số câu thì nhận xét khuyên làm lại chậm hơn, không kết luận về sức học. Không đổi database.

## 30/12/2026: Sao lưu mỗi đêm, trang riêng từng môn, lộ trình từng tuần

- Quản trị, mục Sao lưu: tạo khóa, lấy mã để dán vào Google Apps Script, xem các bản đã chép. Khôi phục bằng `npm run restore:drive`.
- Mỗi môn có trang riêng ở `mon/`, có mô tả cho Google và ảnh riêng khi gửi link; thêm `sitemap.xml`, `robots.txt`; tải trước tệp mã để trang mở nhanh hơn trên máy yếu.
- Trang chủ của học sinh có "Tuần này" với thanh tiến độ; trang mới `lo-trinh.html` xem cả lộ trình và dời chuyên đề. Quản trị sửa ngày thi ở mục Tin.
- Database: migration `20261230100000_drive_backup`, `20261230110000_study_plan`. Edge Function `sao-luu`.

## 30/12/2026: Trang chủ, menu và trang tin

- Trang chủ: khối đầu trang có số ngày tới kỳ thi và một nút chính, lưới môn học chiếm phần chính, một dòng tin ở dưới. Bỏ cột môn bên trái ở trang chủ và Góc học tập.
- Trang mới `tin.html`: tin dẫn đầu, danh sách có hình minh họa, đọc tiếp tại chỗ, lọc theo loại, chia sẻ, tin cũ, khung "Mốc sắp tới".
- Menu: "Tin tuyển sinh" thay "Cấu trúc đề thi"; trang cấu trúc đề còn liên kết ở chân trang và trang môn.
- Quản trị xem trước tin ở cả dạng dẫn đầu và dạng dòng. Không đổi database.

## Học liệu 29/12/2026: mở bảy môn

- Mở thêm 159 đề của Hóa, Sinh, Sử, Địa, GDKTPL, Tin, Công nghệ cho học sinh có quyền; giữ 14 đề cho thi thử chung. Thay 3 câu và sửa 2 lời dẫn trước khi mở. Chỉ đổi dữ liệu.

## Chưa phát hành: Logo và tên mới

- Đổi tên hiển thị thành "Ôn thi THPTQG cùng thầy Trần Bằng", khai báo một chỗ ở `config/site.js`; `npm run brand` ghi vào các trang HTML, `npm run check` báo khi lệch.
- Logo gọn ở đầu trang (32px, 40px từ 900px) và chân trang nền tối; biểu tượng tab, màn hình chính iPhone và Android; ảnh xem trước khi gửi link.

## Chưa phát hành: Kế hoạch 2027

- Quản trị: thêm mục Kho công khai và Số liệu; việc cần xử lý có thêm báo lỗi quá 48 giờ, quyền sắp hết hạn, câu công khai bị thu hồi, tin cần xem lại, dung lượng sắp đầy; danh sách câu cần soát trước. Giáo viên: thêm lý do lâu chưa học, điểm giảm và phần Cả lớp hay sai có nút giao bài. Migration `20261230000000_owner_metrics.sql`.
- Link thách đấu 5 câu (`thach-dau.html`): học sinh làm trước rồi gửi link, bạn bè làm ngay không cần đăng nhập, so điểm và vào bảng bằng biệt danh. Link mở 7 ngày, tối đa 50 người, tự xóa sau 30 ngày. Quản trị xem và khóa link ở mục Thách đấu. Lọc kho câu công khai nhanh hơn khoảng 8 lần. Migration `20261229240000_challenges.sql`.
- Mục Chăm học: lịch ngày học, streak buổi tối, huy hiệu, so sánh bốn tuần, chúc mừng một lần khi đạt. Máy chủ tự đo thời gian học. Trang Quyền riêng tư ghi rõ việc này. Migration `20261229230000_study_time.sql`.
- Nhiệm vụ mỗi ngày một môn (10 câu khi có mã học, 5 câu khi học miễn phí), lịch ôn câu sai sau 1, 3, 7, 14 ngày, ghi lý do sai, bản đồ chuyên đề ở trang môn học. Không trừ lượt. Migration `20261229220000_missions.sql`.
- Trang chủ mới: môn học luôn trong tầm mắt (cột trái hoặc hàng ngang dính), dải "Học tiếp", số ngày tới kỳ thi, tin thi và tuyển sinh có lọc, tin cũ. Quản trị có mục Tin tuyển sinh. Cấu trúc đề thi có trang riêng `cau-truc-de.html`. Migration `20261229210000_news.sql`.
- Cây chuyên đề và dạng bài cho Hóa, Sử, Địa, Tin, Công nghệ; công cụ `npm run import:topics` nhập theo đợt từng môn, hoàn tác được. Chuyên đề dưới 10 câu đã mở hiện "đang bổ sung". Migration `20261229200000_topic_batches.sql`.
- Trang gói học, kho câu công khai trong trang quản trị, đếm lượt bài đầu vào theo ngày và môn, khối nhóm Zalo (ẩn tới khi có liên kết). Migration `20261229190000_public_pool.sql`.
- Phòng thi mới cho mọi môn: vào toàn màn hình, đồng hồ ẩn được và tự hiện lại khi còn 5 phút, bảng câu phân biệt chưa xem, chưa làm, còn ý trống, đã làm, cần xem lại, ba cỡ chữ, phím tắt, hộp nộp bài bấm số câu để quay lại câu trống.
- Menu học sinh 5 mục: Trang chủ, Môn học, Luyện đề, Câu sai, Chăm học. Trang cá nhân mở từ ảnh đại diện: khối và môn thi, mục tiêu, mã học, báo lỗi, đăng xuất. Môn học và Luyện đề hiện theo môn đã chọn, bài được giao đứng đầu Trang chủ và có số đếm trên menu.
- Kiểm tra đầu vào (`dau-vao.html`): chọn khối trong 69 khối, làm Toán và hai môn đã chọn, tổng kết môn nên bắt đầu, đăng nhập thì kết quả vào tài khoản. Bài 12 câu cho đủ mười môn, quản trị xem và đổi từng câu. Công cụ `npm run import:entry`. Migration `20261229180000_entry_test.sql`, `20261229180100_entry_free_picks.sql`.
- Trang kết quả và bài làm thử có nhận xét theo đúng bài làm: làm tốt phần nào, mất điểm ở đâu, làm gì ngay. Bỏ các ghi chú phòng hờ ở kết quả làm thử. Migration `20261229170000_remark_inputs.sql`.
- Luyện câu sai không trừ lượt, tối đa 20 bộ mỗi ngày. Trang kết quả của mọi môn có phần "Cần xem lại" và một nút chính: sửa đúng các câu sai của bài, làm bài tiếp theo hoặc nhập mã học. Migration `20261229160000_review_practice.sql`.

## Chưa phát hành: Bài thử, đề miễn phí và khung ba khu

- Khách làm thử 12 câu Toán, Vật lý, Tiếng Anh không cần đăng nhập; mỗi môn một đề miễn phí cho người đã đăng nhập; quản trị đổi hoặc tắt đề miễn phí. Trang chủ ghi rõ Làm thử, Miễn phí, Cần mã học. Hướng dẫn mở bằng Chrome hoặc Safari khi vào từ Zalo, Facebook, Messenger. Trang Quyền riêng tư viết lại theo cách hoạt động mới. Migration `20261229140000_free_trial.sql`, `20261229140100_free_trial_picks.sql`.
- Khung chung cho Quản trị, Giáo viên, Góc học tập: nhãn vai trò kèm icon, menu bên, menu trượt và thanh dưới trên điện thoại, chuyển khu tại chỗ, bỏ chân trang lớn. Địa chỉ `#hash` cũ giữ nguyên, trang quản trị mở vào Tổng quan. Icon thêm từ Tabler Icons 3.63.0 (`docs/THIRD_PARTY.md`).
- Quản trị: Tổng quan mở đầu bằng việc cần xử lý, mỗi môn một dòng; Tài khoản gọn mỗi người một dòng, thao tác trong khung chi tiết, thẻ trên điện thoại; Lớp chia năm phần Học sinh, Quyền học, Giáo viên, Mã học, Lịch sử lớp.
- Góc học tập: đầu trang là một việc nên làm tiếp, rồi bài được giao, môn đang học, tiến độ, sổ câu sai. Chưa vào lớp thì ô nhập mã và đề miễn phí nằm trên cùng.
- Giáo viên: đầu trang có sĩ số, số em đã làm, bài sắp hết hạn, số em chưa làm; danh sách cần quan tâm ghi rõ lý do; bảng điểm học sinh x bài có màu, cột tên đứng yên. Giữ cách xem cũ và tải CSV.

## Chưa phát hành: Bảy môn mới

- Nhập Hóa, Sinh, Sử, Địa, GDKTPL, Tin, Công nghệ lên Supabase thật ngày 29/12/2026: 238 đề, 6.222 câu, đều là bản nháp. Công cụ `npm run import:canonical`.
- Thêm ba môn GDKTPL, Tin học, Công nghệ. Đề Tin học hai định hướng tách thành hai đề.
- Khối mã nguồn trong câu hỏi, giữ thụt đầu dòng. Migration `20261229100000_code_blocks.sql`.
- Quản trị lọc được câu AI soạn thay, câu đã biên tập, câu có đáp án khác hoặc thiếu ở nguồn. Migration `20261229110000_question_notes_filter.sql`.
- Mở 61 đề của bảy môn trên hệ thống thật ngày 29/12/2026, 177 đề còn nháp. Duyệt cả loạt theo quyết định của thầy, hoàn tác được.
- Trạng thái "Chỉ quản trị viên" cho đề, chặn ở database; quản trị mở cho học sinh theo từng đề hoặc cả môn. Áp dụng cho 175 đề của bảy môn ngày 29/12/2026, cất đề Tin học 20. Migration `20261229130000_admin_only_exams.sql`.
- Giải lại tự động 249 câu nghi ngờ ở 18 đề: 230 đã rõ, 11 chưa chắc, 8 hỏng, lưu thành cờ mới và lọc được ở Quản trị. Cất GDKTPL 25, 26. Gắn ghi chú "Chưa có nguồn đối chiếu" cho 11 đề. Migration `20261229150000_answer_check_batches.sql`.
- Học sinh không thấy chuyên đề tạm "Chưa phân chuyên đề". Migration `20261229120000_unsorted_topic.sql`.

## Chưa phát hành: Gói nâng cấp 12 prompt

- Toán: công cụ dựng gói từ tệp lời giải (`tools/build-math-package.mjs`), cắt hình (`tools/crop_figures.py`), bảng độ phủ và sổ đối chiếu nội dung (`tools/check-coverage.mjs`). Bài lý thuyết có thể là chữ.
- `npm run import:math` tự chụp nội dung cũ trước khi ghi, `--restore-snapshot` để quay lại. Migration `20261228120000_thpt_import_snapshot.sql`. Gói 13 chuyên đề đã nhập lên Supabase thật ngày 28/12/2026.
- Vật lý theo chuyên đề: công cụ dựng gói (`tools/physics-topics.mjs`), bảng độ phủ (`tools/physics-coverage.mjs`), nhập và quay lại bằng `npm run import:release`. Câu lấy từ đề tổng hợp mang theo hằng số, dữ kiện chung và hình của đề gốc. Migration `20261228130000_physics_topics.sql`. Đã nhập lên Supabase thật ngày 28/12/2026 ở dạng nháp.
- Đánh giá đủ điều kiện từng đề theo mã câu cho cả hai luồng, thay câu lỗi và hoàn tác (`npm run replace:questions`), bài đã làm giữ nguyên nội dung khi câu bị sửa. Migration `20261228140000_exam_readiness.sql`.
- Quản trị: trang Quản lý học liệu (bốn trạng thái, nhãn dẫn tới câu lỗi, phát hành nhiều đề có xem trước), sửa câu Toán cạnh ảnh gốc và khôi phục, thay câu Vật lý, tab Lượt làm, tab Lộ trình, cấp quyền từng chuyên đề.
- Giới hạn 15 lượt cho mỗi chuyên đề và mỗi đề, lộ trình mở khóa đề. Học sinh chọn chuyên đề khi luyện hoặc luyện lại câu sai. Migration `20261228150000_study_access.sql`, `20261228160000_admin_library.sql`.
- Giao diện học sinh: trang chủ hiện ngay các môn với hai lối vào, trạng thái kèm việc cần làm, số lượt còn lại trên 15, danh sách chuyên đề còn thiếu, bài dở, bộ lọc giữ trên địa chỉ, hết phiên không mất bài. Migration `20261228170000_student_home.sql`.
- Thống kê học tập một cách tính cho mọi môn: tổng quan, lần đầu và lần gần nhất, tiến độ chuyên đề, gợi ý ôn, lịch sử có bộ lọc (`docs/STATISTICS.md`). Migration `20261228180000_study_stats.sql`.
- Nghiệm thu lần A: bảng 36 ca có bằng chứng (`node tools/acceptance.mjs --run A`), quét quyền mọi hàm công khai, đối chiếu điểm với cách tính độc lập, chạy được kiểm thử trên Supabase Local.
- Mở Toán (49 đề, 12 chuyên đề, 2.294 câu) và Vật lý (25 đề, 1 đề tự tạo, 4 bài kiểm tra, 42 bài lý thuyết) trên hệ thống thật ngày 28/12/2026. Duyệt theo đợt có lưu lý do và hoàn tác được. Thay 51 câu Vật lý lỗi, 9 câu Toán trùng. Migration `20261228190000_owner_batches.sql`.
- Sổ câu sai chung cho mọi môn: chưa khắc phục, đã khắc phục, ghim, lọc, mọi lần gặp câu, tạo bộ luyện theo chuyên đề. Migration `20261228200000_notebook.sql`.
- Lớp học: nhập danh sách CSV có xem trước, danh sách chờ, chuyển lớp, cấp cả môn, tách quyền riêng và quyền qua lớp, lịch sử. Giao bài có hạn nộp. Báo cáo lớp cho cả ba môn. Migration `20261228210000_classes.sql`.
- Bản đồ hệ thống, quy tắc dùng chung và chỉ mục tiến độ trong `docs/upgrade/`. Sửa ba chỗ tài liệu lệch với mã.
- Báo lỗi câu hỏi: nút ở từng câu, hàng chờ quản trị theo đúng nội dung, chặn phát hành đề có lỗi đã xác nhận, danh sách bài bị ảnh hưởng. Migration `20261228230000_error_reports.sql`.
- Vận hành: sổ câu sai, thống kê và kho học liệu nhanh hơn (số đo ở `docs/upgrade/10-STATUS.md`), mục dung lượng hệ thống, giữ tệp tĩnh theo phiên bản, công cụ sao lưu và khôi phục có mã hóa (`docs/BACKUP.md`), đo tải trên máy (`npm run load`). Migration `20261228220000_performance.sql`.
- Bài lý thuyết Toán: 41 bài ảnh thành chữ, công thức, bảng và hình riêng; thêm bài Giới hạn của hàm số, Hàm số liên tục; 20 câu cho chuyên đề 05 (đã mở), 6 câu cho chuyên đề 13. Công cụ `npm run import:lessons`, hoàn tác được. Migration `20261228240000_lesson_text.sql`.
- Quản trị: khung tổng quan và lịch sử học liệu từng môn, ghi rõ câu duyệt cả loạt. Migration `20261228250000_library_report.sql`.
- Nghiệm thu lần B: 59 ca, có phép thử cập nhật từ bản cũ so với cài mới (`docs/upgrade/06-STATUS-B.md`).

## Chưa phát hành: Toán dạng chữ và công thức

- Câu Toán hiện bằng chữ, công thức LaTeX, bảng thật; hình và đồ thị là ảnh riêng phóng to được. Câu dạng ảnh cũ vẫn hiện được.
- Lời giải Toán vẽ công thức, phần "Phân tích thêm" thu gọn.
- Quản trị: nút xem ảnh gốc để đối chiếu, duyệt cả đề, mục "Đang ẩn", duyệt theo từng đề khi có trên 200 đáp án chờ.
- `npm run import:math` thêm `--replace-set`, `--restore-set`, `--unhide`; tải lại ảnh đã đổi nội dung. Migration `20261228100000_thpt_replace_set.sql`.

## Chưa phát hành: Vật lý chuẩn hóa

- Gói V3: 25 đề, 700 câu đã thành chữ, công thức, bảng và 220 hình tách riêng; 699 lời giải từng bước. Đã thay nội dung cũ trên Supabase thật ngày 28/12/2026, ở dạng nháp; đề 27 đến 57 được cất.
- `npm run import:release`: thay học liệu, chạy thử, đếm lại, quay lại bản cũ.
- Quản trị: duyệt cả đề một lần với câu không có cờ; sửa được câu có bảng.
- Hình minh họa thu vừa màn hình điện thoại, có chú thích; lời giải xuống dòng đúng chỗ.
- Sửa mũi tên vectơ không hiện trong công thức, áp dụng cho mọi môn.

## Chưa phát hành: Lời giải Toán và Vật lý

- Định dạng, prompt và danh mục dạng bài để soạn lời giải chi tiết bằng công cụ ngoài (`docs/loi-giai/`). Vật lý thêm dữ kiện dùng chung và kết quả so với lời giải nguồn.
- `npm run check:solutions` kiểm tra tệp trả về và đối chiếu với lần giải độc lập. Chưa có bước nhập và chưa hiện lên website.

## Chưa phát hành: Vật lý

- Công cụ nhập 56 đề Vật lý (`npm run import:physics`), kèm ảnh đề và ảnh lời giải gốc để đối chiếu. Đã nhập lên Supabase thật ở dạng nháp.
- Trang duyệt câu hai cột: ảnh gốc cạnh nội dung, sửa có xem trước công thức, đánh dấu từng ý, phím tắt, lịch sử và lấy lại bản cũ.
- Dữ kiện dùng chung cho nhiều câu, phần "Cho biết" ở đầu đề.
- Luyện chuyên đề theo dạng, độ khó, câu từng sai; tỉ lệ đúng theo dạng kèm số câu đã làm; luyện lại đúng bộ câu.
- Đề tự tạo theo cấu trúc và ma trận chuyên đề, không lấy hai câu trùng nhau.
- Sửa công thức có dấu % bị mất phần sau, áp dụng cho mọi môn.

## 0.5.0 (27/12/2026): Toán bản mới

- 124 đề Toán đúng cấu trúc 12, 4, 6 câu và 13 chuyên đề (41 bài lý thuyết, 1.186 câu), thay hai khóa Toán cũ.
- Câu hỏi dạng ảnh cắt theo cụm chữ: tự xuống dòng trên điện thoại, đổi được cỡ chữ, phóng to hình, có nút tải lại khi ảnh lỗi.
- Phòng thi thêm câu đúng sai và trả lời ngắn; kết quả có điểm từng phần, đúng một phần, và trạng thái chờ đáp án.
- Trang chuyên đề: đọc lý thuyết, bộ luyện 20 câu, luyện ngẫu nhiên. Lịch sử, câu sai, thống kê tách theo môn.
- Quản trị: nhập nhanh đáp án bằng bàn phím hoặc dán cả bảng, duyệt đáp án đề xuất, bài đang chờ tự được chấm.
- Quyền học của bộ `thpt_*` xét theo từng khóa; vá hai lỗ hổng quyền trong migration gốc của gói.
- `npm run import:math`.

## 0.4.0 (27/12/2026): Luyện đề Tiếng Anh

- 45 đề thi thử, 1.800 câu có đáp án và lời giải; tìm theo tên trường, lọc theo tỉnh và tiến độ.
- Phòng thi hai cột (bài đọc, câu hỏi), một cột trên điện thoại; ô trống bấm được, phím tắt, tự lưu, đồng hồ máy chủ.
- Trang kết quả theo dạng câu, lời giải từng câu, bản dịch bài đọc.
- Luyện theo 17 dạng, bài đã làm, sổ câu sai, điểm mạnh điểm yếu.
- Quản trị xem toàn bộ đề, sửa đáp án, mở và đóng đề, có nhắc câu xuất hiện ở nhiều đề.
- `npm run import:english`; kiểm thử phòng thi không cần Supabase.

## 0.3.0 (27/12/2026): Hai khóa Toán

- Khóa luyện theo chuyên đề (13 chuyên đề, 41 bài lý thuyết, 36 bài luyện) và khóa luyện đề (75 đề trường, 49 đề chuẩn).
- Trang khóa học, chuyên đề, lý thuyết, làm bài, kết quả, góc học tập, đăng nhập Google; dùng chung cho mọi môn.
- Làm bài: đồng hồ máy chủ, tự lưu, làm tiếp khi mất mạng, đánh dấu, ba dạng câu, phóng to ảnh, sổ tay câu sai.
- Quản trị: tổng quan, duyệt câu và đáp án, nhập đáp án từ Excel, mở bài, lớp, mã kích hoạt, quyền học, tài khoản. Bắt buộc xác thực hai lớp.
- Giáo viên xem kết quả lớp được phân công.
- Công cụ nhập gói học liệu (`npm run import`) và gắn Supabase vào website (`npm run configure`).
- Tài liệu định dạng gói cho môn tiếp theo.
- Trang quyền riêng tư, có đường dẫn ở chân trang và trang đăng nhập.
- Đưa website lên Cloudflare Pages; `public/_headers` cấm trang khác nhúng website; trang 404 giữ giao diện ở địa chỉ nhiều cấp.
- Bật đăng nhập Google trên website thật, tắt đăng ký bằng mật khẩu, cấp quản trị viên đầu tiên.

## 0.2.0 (27/12/2026): Database

- Migration cho tài khoản, lớp, danh mục, ngân hàng câu hỏi, đề, bài làm, theo dõi, nhật ký; RLS cho mọi bảng; hai bucket riêng tư.
- Danh mục môn trong database sinh từ `subjects.js` (`npm run seed:build`).
- Kiểm thử cấu trúc và quyền trên PostgreSQL 17 chạy trong Node (`npm run test:db`, nằm trong `npm test`).
- Chưa áp dụng lên Supabase vì chưa có project.

## 0.1.0 (27/12/2026): Khởi tạo dự án

- Trang chủ, template môn học dùng chung, trang 404, trang chờ cho quản trị và giáo viên.
- Danh mục bảy môn từ một tệp cấu hình, tất cả ở trạng thái `coming_soon`.
- Giao diện responsive, phông Be Vietnam Pro đặt sẵn trong dự án, chính sách CSP chặt.
- Schema cho câu hỏi, nhóm câu, đáp án, lời giải, media, tài liệu nguồn.
- Máy chủ local chỉ phục vụ `public/`; `npm run check`, `npm test`, `npm run test:ui`.
- Khung thư mục Supabase và học liệu.
- Tài liệu kiến trúc và CLAUDE.md.
