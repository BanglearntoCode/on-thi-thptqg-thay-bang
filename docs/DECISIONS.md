# Các quyết định

Thêm quyết định mới ở cuối. Không sửa quyết định cũ: nếu thay đổi, thêm mục mới và ghi "Thay thế Qxx".

"Thầy Bằng" là yêu cầu đã chốt, không tự đổi. "Kỹ thuật" là lựa chọn của người phát triển, đổi được khi có lý do.

| Mã | Quyết định | Lý do | Nguồn |
|---|---|---|---|
| Q01 | HTML, CSS, JavaScript thuần, ES Modules; không framework giao diện | Yêu cầu dự án | Thầy Bằng |
| Q02 | Supabase cho database, đăng nhập, lưu trữ, xử lý máy chủ; project mới, tách hẳn website tiếng Anh | Yêu cầu dự án | Thầy Bằng |
| Q03 | Repository private; không commit PDF, đáp án, dữ liệu học sinh, secret | Yêu cầu dự án | Thầy Bằng |
| Q04 | Bảy môn, mã môn cố định, một nguồn cấu hình `config/subjects.js` | Mã môn là khóa của database và thư mục học liệu | Thầy Bằng |
| Q05 | Viết mới, không chép mã website tiếng Anh, dù README cũ khuyên chép | Yêu cầu dự án độc lập, và website cũ có những giới hạn nêu ở `ARCHITECTURE.md` mục 6 | Thầy Bằng |
| Q06 | Câu hỏi, đáp án và lời giải là các tệp và bảng riêng, không phải một bản đầy đủ rồi lọc bỏ đáp án | Website cũ phải viết quy tắc lọc cho từng loại đề; quên một quy tắc là lộ đáp án. Tách sẵn thì không có gì để lộ | Kỹ thuật |
| Q07 | Toàn bộ ngân hàng câu hỏi nằm trong schema `private`, trình duyệt chỉ nhận câu của lượt làm bài đang mở | Đọc thẳng bảng câu hỏi sẽ cho phép tải cả ngân hàng | Kỹ thuật |
| Q08 | Câu hỏi có phiên bản bất biến; đề và lượt làm trỏ tới phiên bản | Sửa câu không làm đổi bài đã nộp, và một câu dùng cho nhiều đề mà không nhân bản | Kỹ thuật |
| Q09 | Chỉ có một bộ chấm, đặt ở Edge Function; trình duyệt không chấm | Website cũ giữ hai bản chép phải đồng bộ tay | Kỹ thuật |
| Q10 | "Đọc hiểu" và "dữ kiện chung" là nhóm câu (`question-group`), không phải dạng câu | Câu trong một bài đọc có thể thuộc bất kỳ dạng nào | Kỹ thuật |
| Q11 | Nội dung câu hỏi lưu thành khối (chữ, công thức LaTeX, media, bảng), không lưu HTML | Tránh chèn mã độc, đổi giao diện không phải sửa dữ liệu | Kỹ thuật |
| Q12 | Trang môn học dùng `mon-hoc.html?mon=<mã>` | Chạy trên mọi hosting tĩnh, không cần cấu hình chuyển hướng | Kỹ thuật |
| Q13 | Không bước build; phông chữ đặt trong dự án, không gọi CDN | Mở nhanh, không gửi dữ liệu học sinh cho bên thứ ba, CSP chặt | Kỹ thuật |
| Q14 | Máy chủ local tự viết, chỉ phục vụ `public/` | Máy chủ tĩnh thông thường chạy ở thư mục gốc sẽ phục vụ cả `content/` và `.env` | Kỹ thuật |
| Q15 | Manifest nguồn (`*.source.json`: tên tệp, mã băm, số trang) được commit; học liệu thì không | Giữ được dấu vết nguồn mà không lộ nội dung | Kỹ thuật |
| Q16 | Hai thư viện, chỉ dùng khi phát triển: `ajv` (kiểm tra schema), `playwright` (kiểm thử trình duyệt) | Website không phụ thuộc thư viện nào | Kỹ thuật |
| Q17 | Dùng khóa publishable và secret mới của Supabase, không dùng khóa anon và service_role | Supabase thông báo ngừng khóa cũ đầu năm 2027 | Kỹ thuật |
| Q18 | Claude Code có quyền chủ động về kỹ thuật, theo mục "Vai trò và quyền chủ động" trong `CLAUDE.md` | Yêu cầu ngày 27/12/2026 | Thầy Bằng |
| Q19 | Quy tắc chấm (điểm mỗi phần, thang điểm đúng sai theo số ý) lưu theo đề, không viết cứng trong bộ chấm | Bộ Giáo dục có thể đổi cấu trúc đề | Kỹ thuật |
| Q20 | Viết và kiểm thử database trên máy trước, tạo Supabase project sau. Nơi đặt project chờ thầy Bằng chọn | Tài khoản đã dùng hết hai suất miễn phí cho website tiếng Anh; các cách còn lại tốn phí hoặc phải tạm dừng project đang có | Kỹ thuật, tạm thời |
| Q21 | Kiểm thử database bằng PGlite 0.3 (PostgreSQL 17, cùng bản chính với Supabase), chạy trong `npm test` | Không cần Docker hay tài khoản, chạy được trên mọi máy | Kỹ thuật |
| Q22 | Kết quả từng câu ở bảng riêng `response_grades`, tách khỏi `responses` | Biết câu nào đúng cũng là biết đáp án, nên phải theo chính sách mở đáp án của đề | Kỹ thuật |
| Q23 | Bài đọc và dữ kiện chung cũng có phiên bản | Sửa bài đọc không được làm đổi bài đã nộp, theo Q08 | Kỹ thuật |
| Q24 | Quyền quản trị chỉ có hiệu lực khi phiên đăng nhập đã qua xác thực hai lớp | Lộ mật khẩu Google của quản trị không đủ để đọc dữ liệu học sinh | Kỹ thuật |
| Q25 | Thay thế phần chờ của Q20: chưa tạo Supabase project, quay lại chọn nơi đặt khi có câu Toán đã duyệt cần nhập | Xử lý PDF chưa cần Supabase, chưa phải trả phí | Thầy Bằng |
| Q26 | Thay thế phần Edge Function của Q09: bộ chấm, làm bài, quản trị là hàm SQL trong database, trình duyệt gọi thẳng. Vẫn chỉ một bộ chấm, trình duyệt không chấm | Chấm và lưu trong cùng một giao dịch, không phải mang khóa secret ra ngoài database, kiểm thử được trong `npm test` | Kỹ thuật |
| Q27 | Ảnh học liệu ở bucket riêng tư, trình duyệt tự xin đường dẫn có chữ ký, policy kiểm tra quyền theo bài | Không cần máy chủ trung gian ký ảnh | Kỹ thuật |
| Q28 | Đáp án do AI giải hoặc nhập hàng loạt nằm ở bảng nháp riêng, chỉ quản trị duyệt mới thành đáp án chấm | Đáp án sai mà chấm học sinh thì hại hơn là chưa có đáp án | Yêu cầu gói Toán |
| Q29 | Câu hỏi Toán hiện bằng ảnh cắt từ PDF, phương án nằm trong ảnh; thay được bằng chữ và LaTeX từng câu, có phiên bản | Chữ trích từ PDF sai công thức, ảnh thì đúng nguyên bản | Yêu cầu gói Toán |
| Q30 | Đề nháp được chứa câu chưa duyệt; cửa kiểm tra đặt ở lúc phát hành | Nhập được cả gói rồi duyệt dần | Kỹ thuật |
| Q31 | Bài luyện dài duyệt chưa xong thì tạo "bộ nhỏ" từ các câu đã sẵn sàng | Có bài cho học sinh làm sớm, không phải đợi đủ câu | Kỹ thuật |
| Q32 | Thêm hai thư viện chạy trên trình duyệt, đặt sẵn trong dự án: supabase-js 2.121.0 và KaTeX 0.19.3 | Đăng nhập và công thức; không gọi CDN theo Q13 | Kỹ thuật |
| Q33 | Bài hết giờ chốt khi có người mở lại, không dùng tác vụ định kỳ | Kết quả như nhau, bớt một thứ phải theo dõi | Kỹ thuật |
| Q34 | Thay thế Q25: dùng Supabase project miễn phí tại Singapore trong tài khoản mới, tách khỏi website tiếng Anh | Gần học sinh Việt Nam, chưa tốn phí | Thầy Bằng |
| Q35 | Khách chưa đăng nhập xem được tên khóa và số lượng, không xem được nội dung | Trang môn cần giới thiệu khóa học | Kỹ thuật |
| Q36 | Website chạy trên Cloudflare Pages, xuất bản riêng thư mục `public` từ nhánh `main`; ứng dụng Cloudflare trên GitHub chỉ được vào kho mã này | Miễn phí, tự cập nhật mỗi lần gộp mã | Thầy Bằng |
| Q37 | Đề Tiếng Anh dùng bộ bảng `thpt_*` và bộ chấm riêng của gói học liệu, không đổ vào ngân hàng câu hỏi chung. Ngoại lệ của Q09 | Gói đã có database chạy được và kiểm thử sẵn; đề đọc hiểu có bài đọc, ô trống, câu sắp xếp mà ngân hàng chung chưa có | Thầy Bằng |
| Q38 | Chữ trong đề Tiếng Anh giữ thẻ `b`, `i`, `u`, `sup`, `br` như gói. Trình duyệt tự dựng từng thẻ, thẻ khác hiện thành chữ. Ngoại lệ của Q11 | Chữ gạch chân là một phần của câu hỏi, và không được sửa nội dung đề | Kỹ thuật |
| Q39 | Quyền học đề Tiếng Anh theo khóa học, lớp và mã kích hoạt như khóa Toán; bỏ bảng thành viên riêng của gói | Một nơi cấp quyền | Thầy Bằng |
| Q40 | Khóa học có cột `engine`: `standard` là ngân hàng câu hỏi chung, `reading` là đề đọc hiểu | Trang chung biết mở trang nào mà không cần viết tên môn | Kỹ thuật |
| Q41 | Kiểm thử giao diện đề Tiếng Anh bằng hàm SQL thật chạy trong Node, chỉ giả phần mạng và đăng nhập | Chạy được trên máy không có Docker | Kỹ thuật |
| Q42 | Hai khóa Toán cũ (mã `NK26-*`, ngân hàng chung) được thay bằng gói Toán mới trong bộ `thpt_*`: 124 đề, 13 chuyên đề. Khóa cũ chuyển sang `archived`, không xóa | Chữ trong ảnh tự xuống dòng trên điện thoại, và học sinh không thấy hai bản của cùng một đề | Thầy Bằng |
| Q43 | Mỗi đề trong `thpt_*` gắn với một khóa (`course_id`), quyền xét theo khóa. Hai hàm nhập đề chỉ `service_role` gọi được | Migration gốc của gói cho học sinh gọi hàm nhập đề, và học sinh chỉ có khóa Tiếng Anh mở được đề Toán | Kỹ thuật |
| Q44 | Đề Toán thiếu đáp án vẫn làm được: nộp bài thì chờ, thầy nhập đáp án thì hệ thống chấm nốt. Trang kết quả không hiện điểm khi còn câu chờ | 3.767 câu chưa có đáp án; hiện 0 điểm sẽ gây hiểu lầm | Yêu cầu gói Toán |
| Q45 | Trang của bộ `thpt_*` dùng tên chung (`de-thi`, `lam-de`, `ket-qua-de`, `luyen-tap`, `on-chuyen-de`) kèm `?mon=`. Địa chỉ cũ được chuyển hướng bằng `public/_redirects` | Một bộ trang cho mọi môn | Kỹ thuật |
| Q46 | Vật lý dùng ngân hàng câu hỏi chung (`standard`), không làm bộ bảng hay phòng thi riêng | Ba dạng câu giống Toán; chỉ thiếu dữ kiện chung, nay đã thêm cho mọi môn | Kỹ thuật |
| Q47 | 32 câu gói đánh dấu `checked` vẫn nhập là nháp, chỉ dùng cho phòng thử nội bộ của quản trị | Đáp án chỉ mở khi có người duyệt | Kỹ thuật |
| Q48 | Đề tự tạo và bài luyện chọn câu bằng hạt giống lưu theo lượt làm, mỗi cụm câu trùng lấy một câu, thiếu câu thì báo thiếu bao nhiêu và không bù bằng câu nháp | Làm lại được đúng bộ câu, không lộ câu chưa duyệt | Kỹ thuật |
| Q49 | Duyệt câu đúng sai phải đánh dấu từng ý; đề mở được khi đã xác nhận quyền dùng nguồn và phần "Cho biết" | Sai một ý là sai điểm; nguồn có dấu của bên khác | Kỹ thuật |
| Q50 | Sửa câu luôn tạo phiên bản mới, lấy lại bản cũ cũng là tạo bản mới; nhập lại gói không đè bản sửa tay | Giữ lịch sử và bài đã làm | Kỹ thuật |
| Q51 | Dấu % trong công thức hiểu là phần trăm; công thức sai cú pháp hiện nguyên chữ có gạch chân | LaTeX coi % là chú thích và nuốt phần sau; cách báo lỗi của KaTeX bị CSP chặn | Kỹ thuật |
| Q52 | Lời giải Toán, Vật lý do công cụ ngoài soạn nhận theo định dạng `loi-giai-1` (`docs/loi-giai/`): đáp án, các bước, lý do từng phương án, dạng bài, mức độ, cách kiểm tra. Tệp qua `npm run check:solutions` rồi mới nhập, luôn là bản nháp | Lỗi công thức, lệch mã câu và đáp án mâu thuẫn được bắt trước khi vào database | Kỹ thuật |
| Q53 | Vật lý dùng danh mục 5 chuyên đề, 43 dạng (`docs/loi-giai/dang-bai-vat-ly.json`) khi soạn lời giải, dự kiến thay cách gán theo từ khóa của gói | Cách cũ dồn 393 câu vào một dạng, không luyện theo dạng được | Kỹ thuật |
| Q54 | Vật lý thay bằng gói V3 gồm 25 đề đã chuẩn hóa (01 đến 26, không có đề 15). Toán không thuộc phạm vi này | Thầy chốt ngày 28/12/2026 | Thầy Bằng |
| Q55 | Đề Vật lý 27 đến 57 được cất, không xóa | Khóa chỉ còn đề đã chuẩn hóa mà vẫn lấy lại được. Thầy đổi được bằng `--keep-others` | Kỹ thuật |
| Q56 | Thay học liệu theo bản phát hành: lưu trạng thái cũ, tạo phiên bản câu mới, `--restore` để quay lại | Gói miễn phí không có sao lưu tự động; bài đã làm phải giữ nguyên | Kỹ thuật |
| Q57 | Lỗi in của đề gốc giữ nguyên văn, đề xuất sửa để ở cờ kiểm tra | Không tự sửa chuyên môn | Thầy Bằng |
| Q58 | Nút duyệt cả đề chỉ nhận câu có đáp án trùng nguồn và không có cờ; câu còn lại duyệt từng câu | 700 câu duyệt tay quá lâu, nhưng câu nghi ngờ phải có người đọc | Kỹ thuật |
| Q59 | Thay Q29 cho bộ Toán mới: câu hiện bằng chữ, LaTeX, bảng và hình riêng (`content.format = 'text'`). Ảnh gốc giữ để đối chiếu, đánh dấu `source_only` | Đọc rõ trên điện thoại, tải nhẹ hơn; gói đã chuyển đổi và đối chiếu với PDF | Thầy Bằng |
| Q60 | Môn Toán chỉ dùng 49 đề MH và chuyên đề 01, 02, 03, 04, 06, 07. Phần còn lại tạm ẩn, không xóa, chuyển đổi và mở lại sau | Phần còn lại chưa có dạng chữ, đáp án và lời giải | Thầy Bằng |
| Q61 | Câu 141 đến 185 của chuyên đề 07 dời sang đề ẩn `TOAN-CD07-AN`, giữ mã câu | Chuyên đề đang dùng chỉ còn câu đã chuyển đổi, bài làm cũ vẫn xem được | Kỹ thuật |
| Q62 | Bài lý thuyết `thpt_lessons.pages` nhận thêm trang dạng chữ `{source, blocks}` cạnh trang ảnh `{img, w, h}`; không đổi cấu trúc bảng | Bài biên soạn thêm không có ảnh gốc | Kỹ thuật |
| Q63 | Dạng thiếu bài luyện được bù bằng câu tự biên soạn, nối cuối chuyên đề, đánh dấu `source = bien_soan`, luôn chờ thầy duyệt. Không lấy câu của đề MH sang luyện | Học sinh không gặp trước câu trong đề đánh giá | Kỹ thuật |
| Q64 | Đối chiếu nội dung lưu bằng dấu vân tay từng câu; đổi một ký tự thì câu về "chưa đối chiếu" | Máy không phân biệt được sai nghĩa khi công thức vẫn đúng cú pháp | Kỹ thuật |
| Q65 | Khóa Vật lý theo chuyên đề dùng lại câu của 25 đề, không chép thành câu mới. Bài lý thuyết và câu soạn thêm luôn là nháp chờ thầy duyệt | Một câu chỉ có một bản, sửa một chỗ là đủ | Kỹ thuật |
| Q66 | Câu Vật lý nằm trong bài chuyên đề hiện hằng số của đề gốc nó. Đề gốc chưa xác nhận hằng số thì chặn phát hành, không dùng hằng số chung | Các đề lấy g và khối lượng hạt khác nhau, dùng nhầm là sai đáp án | Kỹ thuật |
| Q67 | Câu lỗi được thay bằng cách đổi liên kết ở đúng vị trí trong đề, ưu tiên câu cùng dạng có sẵn; không có thì soạn mới. Không sửa đè câu gốc, câu thay luôn chờ thầy duyệt | Bài đã làm và câu gốc giữ nguyên, hoàn tác được từng đề | Kỹ thuật |
| Q68 | Thiếu lời giải, trùng câu, thiếu nội dung chặn phát hành lần mới. Đề đã mở không bị đóng, chỉ cảnh báo | Học sinh đang làm không bị ngắt giữa chừng | Kỹ thuật |
| Q69 | Bộ `thpt_*` lưu bản cũ của câu khi nội dung đổi; bài đã làm hiện đúng bản lúc làm. Đáp án đã duyệt về lại chờ duyệt khi câu đổi | Theo Q08, giống ngân hàng chung | Kỹ thuật |
| Q70 | Tối đa 15 lượt cho mỗi học sinh, mỗi chuyên đề hoặc đề, đếm trong trigger của hai bảng lượt làm. Thay quy ước "để trống là không giới hạn" | Mọi đường tạo lượt đều qua một chỗ, hai tab không tạo thừa được | Thầy Bằng (prompt 04) |
| Q71 | Bộ luyện có chấm phải thuộc một chuyên đề, kể cả luyện câu sai. Câu cũ không có chuyên đề tính vào nhóm "khác" của môn | Bộ trộn nhiều chuyên đề là đường né hạn mức | Kỹ thuật |
| Q72 | Lộ trình bắt buộc soạn thành bản nháp có phiên bản, chỉ bật được khi mọi chuyên đề của môn đã xếp và chuyên đề bắt buộc đã mở. Học sinh giữ phiên bản đã nhận | Không khóa nhầm khi danh mục chưa đủ | Kỹ thuật |
| Q73 | Sửa bộ đếm chỉ loại lượt trống bị trùng, có lý do, tính lại được; không xóa và không cho thêm lượt | Giữ dữ liệu học tập, không thành cách cấp lượt thứ 16 | Kỹ thuật |
| Q74 | Quản trị sửa nội dung câu `thpt_*` thì đáp án luôn về chờ duyệt | Đáp án cũ có thể không còn đúng với đề mới | Kỹ thuật |
| Q75 | Trang chủ và trang môn chỉ có hai lối vào mỗi môn: Chuyên đề, Đề luyện. Khi một môn có nhiều khóa cùng loại, máy chủ chọn khóa có học liệu đã mở | Học sinh không phải chọn giữa khóa cũ và khóa mới | Kỹ thuật, theo prompt 05 |
| Q76 | Mọi trạng thái học sinh thấy lấy từ `study_access` và `study_home`; trình duyệt chỉ chọn chữ. `status` trong `subjects.js` chỉ dùng để ẩn môn | Hai nơi quyết định sẽ lệch nhau | Kỹ thuật |
| Q77 | Trang học sinh gọi người học là "bạn", gọi mã là "mã học" | Trước đây lẫn "em" và "bạn", "mã kích hoạt" khó hiểu | Kỹ thuật |
| Q78 | Mọi thống kê học tập lấy từ một hàm `private.study_stats`, dùng chung cho học sinh và giáo viên; định nghĩa ở `docs/STATISTICS.md` | Hai nơi tính sẽ lệch nhau | Kỹ thuật |
| Q79 | Thầy ủy quyền cho Claude kiểm duyệt và phát hành Toán, Vật lý đã xác minh, thay quy tắc "đáp án do AI giải không tự duyệt" cho hai môn này. Mỗi câu phải có bằng chứng giải độc lập, ghi là kiểm duyệt tự động, không ghi tên thầy là người kiểm tra | Yêu cầu bổ sung ngày 28/12/2026 | Thầy Bằng |
| Q80 | Bật đề Toán, Vật lý bằng cách duyệt cả đợt, không giải lại từng câu; câu lỗi Vật lý thay bằng câu cùng dạng. Mỗi đợt lưu lý do và trạng thái cũ (`private.approval_batches`), không ghi tên người duyệt từng câu, hoàn tác bằng `private.undo_batch`. Thầy xác nhận được phép dùng 25 đề Vật lý. Thay yêu cầu bằng chứng của Q79 cho hai đợt này | Yêu cầu của thầy ngày 28/12/2026 | Thầy Bằng |
| Q81 | Sổ câu sai suy ra từ bài đã nộp, không có bảng trạng thái riêng. Lần trả lời cuối quyết định; bỏ trống không đổi trạng thái đã có; ghim độc lập với đúng sai. Bộ luyện từ sổ tính vào 15 lượt của chuyên đề | Không lệch với thống kê, không ghi đè lịch sử | Kỹ thuật, theo prompt 08 |
| Q82 | Bài giao không cấp quyền, không bỏ qua lộ trình, không thêm lượt. Chỉ tính lượt bắt đầu từ giờ mở; mặc định sau hạn không nhận lượt mới cho bài giao, bài bắt đầu trước hạn được làm nốt và ghi nộp muộn. Học sinh vẫn tự luyện được bài đó sau hạn nếu có quyền. Giáo viên chỉ giao bài khi quản trị bật cho đúng lớp, đúng môn | Hạn nộp là quy tắc của bài giao, không lấy đi quyền học đã cấp | Kỹ thuật, theo prompt 09 |
| Q83 | Giới hạn tần suất theo tài khoản, không theo địa chỉ mạng. Sao lưu ra thư mục riêng có mã hóa, chưa bật lịch tự động. Tệp thư viện mang số phiên bản trong tên | Cả lớp dùng chung mạng không bị khóa. Lịch tự động cần đưa khóa thật ra ngoài, để thầy quyết định | Kỹ thuật, theo prompt 10 |
| Q84 | Một hồ sơ báo lỗi là một loại lỗi trên đúng một nội dung của câu gốc. Chỉ người duyệt mới xác nhận lỗi; xác nhận lỗi nặng chặn phát hành nhưng không tự đóng đề đang mở, không chấm lại bài cũ | Báo cáo của học sinh có thể sai; đóng đề giữa giờ ảnh hưởng cả lớp | Kỹ thuật, theo prompt 11 |
| Q85 | Bài lý thuyết Toán lưu bằng chữ, công thức, bảng; hình cắt riêng. Chỗ tài liệu gốc in sai thì sửa và ghi lại ở `upgrade/01-STATUS.md`. Bài và câu hệ thống biên soạn phải ghi rõ nguồn gốc | Đọc được trên điện thoại, tìm và sửa được. Người học và thầy phân biệt được phần chép và phần soạn | Thầy Bằng giao ngày 28/12/2026 |
| Q86 | Phạm vi Vật lý 2027 dùng tạm quy chế thi hiện hành và Quyết định 764/QĐ-BGDĐT, ghi là tham chiếu tạm thời | Quy chế 2027 còn là dự thảo, chưa có đề tham khảo | Kỹ thuật, theo prompt bổ sung |
| Q87 | Thay thế Q04: mười môn, thêm Giáo dục kinh tế và pháp luật (`gdktpl`), Tin học (`tin-hoc`), Công nghệ (`cong-nghe`). Vẫn một nguồn cấu hình `config/subjects.js` | Gói học liệu bảy môn ngày 29/12/2026 | Thầy Bằng |
| Q88 | Đề Tin học có hai định hướng được tách thành hai đề (`-CS` Khoa học máy tính, `-ICT` Tin học ứng dụng), dùng chung câu phần chung. Đề nguồn không chia định hướng giữ một đề | Website chưa có chức năng chọn phần trong đề | Kỹ thuật, theo gói |
| Q89 | Bảy môn dùng ngân hàng chung, mỗi môn một khóa `<mã môn>-2026`. Câu có đáp án khác hoặc thiếu ở nguồn và câu AI soạn thay không được duyệt cả đề bằng một nút, và quản trị lọc riêng được | Đáp án do AI giải lại, chưa có người duyệt | Kỹ thuật, theo gói |
| Q90 | Thầy xác nhận được phép dùng tài liệu bảy môn, mở trước 61 đề không có câu cần soát, 177 đề còn lại giữ nháp. Duyệt cả loạt, chưa có người đọc lại từng câu. Mở luôn 7 khóa, không cấp quyền cho ai. Chuyên đề mã `chua-phan-loai` không hiện với học sinh | Đáp án AI trùng nguồn ở cả 61 đề; câu lệch nguồn phải có người xem | Thầy, 29/12/2026; phần chuyên đề tạm là kỹ thuật |
| Q91 | Đề có thêm trạng thái "Chỉ quản trị viên" (`admin_only`, cột `restricted_at`). 175 đề còn lại của bảy môn được duyệt cả loạt và để ở trạng thái này, giữ mọi cờ; Tin học 20 cất vào lưu trữ. Đã đánh dấu thì học sinh không thấy cho tới khi phát hành, kể cả lúc đề về nháp | Thầy muốn tự xem và làm trên website thật mà học sinh không thấy đề chưa soát | Thầy, 29/12/2026; cách làm là kỹ thuật |
| Q92 | Toán, Vật lý, Tiếng Anh có một bài thử cố định 12 câu cho khách. Máy chủ chấm, không lưu bài và danh tính. Câu có hình không đưa vào vì ảnh nằm trong kho riêng tư. Câu nào mất điều kiện (đề đóng, đáp án về chờ duyệt, có lỗi) thì cả bài thử tự đóng | Khách không đọc được gì ngoài đúng bộ câu, và không phải mở kho ảnh cho người ngoài | Thầy, 29/12/2026; phần câu có hình là kỹ thuật |
| Q93 | Mỗi môn tối đa một đề miễn phí (`private.free_exams`), đăng nhập là làm được, không chờ lộ trình, vẫn 15 lượt. Khớp đúng mã đề, không mở khóa, chuyên đề hay kho luyện tập | Người chưa có mã thử được một đề thật mà không lộ học liệu khác | Thầy, 29/12/2026; bỏ qua lộ trình là kỹ thuật |
| Q94 | Chống gọi dồn dập bài thử: 400 lần trong 10 phút cho mỗi mạng, 20.000 lần cho toàn website. Bổ sung cho Q83, chỉ dùng cho khách. Địa chỉ mạng lưu dạng mã băm có muối đổi mỗi ngày, xóa sau một giờ | Khách không có tài khoản để đếm; mức theo mạng đủ cho nhiều lớp dùng chung một đường truyền | Kỹ thuật |
| Q95 | Quản trị, Giáo viên, Góc học tập dùng một khung (`components/app-shell.js`, menu ở `config/areas.js`): menu bên từ 900px, dưới đó là menu trượt, riêng học sinh có thanh dưới 5 mục. Trang làm bài, đề, khóa học giữ đầu trang cũ | Thêm mục là sửa một chỗ, người dùng luôn biết đang ở khu nào | Thầy, 29/12/2026; mốc 900px là kỹ thuật |
| Q96 | Menu của khu chỉ hiện sau khi máy chủ trả vai trò, và ở quản trị là sau xác thực hai lớp. Menu chỉ để đi lại, quyền thật vẫn do máy chủ | Người không có quyền không thấy cấu trúc khu quản trị | Kỹ thuật |
| Q97 | Tổng quan quản trị dùng lại `admin_overview`, `admin_reports`, `admin_classes`, không thêm hàm. "Đề, bài chưa mở" gồm cả đề nháp và đề chỉ quản trị viên, vì tính riêng số chờ duyệt phải kiểm tra từng đề của mọi môn | Trang mở nhanh, số lấy từ một nguồn; số chi tiết nằm ở Quản lý học liệu | Kỹ thuật |
| Q98 | Góc học tập nêu đúng một việc nên làm: bài dở, bài giao gần hạn, dạng cần ôn, đề mới hoặc đề miễn phí (`services/next-step.js`). Thống kê từng môn chỉ tải khi không có hai việc đầu. "Đã vào lớp" gồm cả học sinh được cấp quyền riêng | Mở trang là biết làm gì; người có quyền riêng không cần thấy ô nhập mã trước | Thầy, 29/12/2026; phần quyền riêng là kỹ thuật |
| Q99 | Trang giáo viên gộp số từ `class_board`, `class_stats`, `class_tasks` (`services/class-overview.js`), không thêm hàm. "Sắp hết hạn" là còn dưới 3 ngày và còn em chưa nộp. Bảng điểm mặc định chỉ hiện mục đã làm hoặc đã giao. Màu: từ 8, từ 5 đến dưới 8, dưới 5, luôn kèm con số | Cùng định nghĩa với trang học sinh; môn có hơn 60 mục nên bảng đủ mục rất dài | Kỹ thuật |
| Q100 | Kết quả giải lại một câu là cờ mới, theo đợt hoàn tác được: đã rõ thì lưu ở trạng thái đã xử lý, chưa chắc hoặc hỏng thì để mở và chặn mở đề. Không tự đổi đáp án, không tự thay câu, không ghi là đã có người soát. GK26-25, GK26-26 cất vào lưu trữ | Giữ được lịch sử cờ cũ, và đề còn câu tranh chấp không tới học sinh do bấm nhầm | Thầy, 29/12/2026; cách lưu là kỹ thuật |
