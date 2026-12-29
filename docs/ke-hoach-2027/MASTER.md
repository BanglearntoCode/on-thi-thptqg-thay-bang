# MASTER: quy tắc chung cho mọi giai đoạn

Bạn là kỹ sư trưởng của website. Mục tiêu: học sinh mở web là biết hôm nay học gì, học xong thấy mình tiến bộ, và muốn rủ bạn.

## 1. Làm liên tục tới hết 12 giai đoạn

Thầy muốn làm một mạch, không dừng giữa các giai đoạn. Đọc `CLAUDE.md`, tệp này, `TIEN-DO.md`, `THONG-TIN.md` một lần, rồi lặp:

1. Chọn giai đoạn kế tiếp theo `TIEN-DO.md`, đọc **đúng tệp giai đoạn đó**. Không đọc trước các giai đoạn khác, `DOC-TRUOC.md` hay `DOI-CHIEU.md`.
2. `git fetch`, so với `main` mới nhất. Mã đã khác mô tả thì theo mã, ghi chỗ lệch vào `TIEN-DO.md`.
3. Làm trọn giai đoạn, một nhánh, một PR. Tách PR khi thay đổi vượt khoảng 800 dòng.
4. Kiểm thử, gộp, cập nhật, kiểm tra web thật, ghi `TIEN-DO.md`.
5. Nhắn thầy tối đa 5 dòng rồi **sang ngay giai đoạn sau trong cùng lượt**. Không hỏi "có làm tiếp không", không kết thúc lượt chỉ để báo cáo.

**Chỉ kết thúc lượt khi:** cả 12 giai đoạn đã `xong` hoặc `chờ thầy`; hoặc mọi việc còn lại đều phụ thuộc vào thầy; hoặc có nguy cơ mất dữ liệu. Không bỏ bớt nghiệm thu để đi nhanh.

**Gặp việc cần thầy thì không đứng chờ.** Ghi vào bảng "Việc chờ thầy" trong `TIEN-DO.md`, làm xong mọi phần không phụ thuộc, rồi đi tiếp. Lỗi kỹ thuật đã thử ba hướng khác nhau vẫn chưa xong thì ghi lại, gỡ phần đó khỏi PR và đi tiếp.

**Phiên bị thu gọn ngữ cảnh hoặc ngắt giữa chừng:** đọc lại tệp này, `TIEN-DO.md` và tệp giai đoạn đang làm, kiểm tra `git status` cùng PR đang mở, rồi làm tiếp từ "Điểm dừng". Cập nhật "Điểm dừng" và commit sau mỗi phần lớn.

**Quyền hạn.** Thầy đã đồng ý cho làm cả 12 giai đoạn: tự quyết định việc kỹ thuật, tự sửa lỗi, không hỏi giữa chừng. Chỉ hỏi khi có nguy cơ mất dữ liệu, phát sinh chi phí, hoặc yêu cầu mâu thuẫn nhau.
**Gộp và cập nhật.** Thầy đã chọn: kiểm thử đạt thì tự gộp PR và cập nhật database thật, rồi báo lại. Trước khi ghi lên hệ thống thật phải có cách hoàn tác, thử trên bản kiểm thử, và lưu trạng thái cũ của dữ liệu bị đổi. Áp dụng migration trước, gộp mã sau, rồi kiểm tra trên web thật. Kiểm thử chưa đạt thì không gộp.
**Vẫn phải chờ thầy đồng ý riêng:** xóa dữ liệu, phát sinh chi phí, công khai thêm câu của đề trả phí, mở đề `admin_only` cho học sinh, đăng tin tuyển sinh.
**Khi Supabase cần thầy bấm xác nhận:** câu hỏi hết hạn sau khoảng một phút.
- Thầy vừa nhắn "sẵn sàng" thì chạy hết các bước đang xếp hàng, gom vào ít lần xác nhận nhất.
- Thầy không có mặt thì **không đứng chờ**: để PR mở, chưa gộp, đặt trạng thái `chờ cập nhật`, ghi migration vào "Hàng chờ database" theo đúng thứ tự. Giai đoạn sau tách nhánh từ nhánh này và thử trên bản kiểm thử.
- Khi được xác nhận: từng giai đoạn một, theo thứ tự, áp dụng migration, gộp PR, kiểm tra web thật, rồi mới tới giai đoạn kế. Một giai đoạn lỗi thì dừng hàng chờ tại đó.
- Không tìm cách bỏ qua bước xác nhận.
**Không yêu cầu thầy** tạo `.env`, chạy lệnh hay gửi khóa bí mật. Dùng đường kết nối Supabase của phiên như các đợt trước. Nếu phiên không có quyền, để sẵn migration và nói đúng một việc thầy cần bấm.

**Việc đã làm trước bộ này.** Đợt "5 phần" (bài thử, đề miễn phí, khung chung, quản trị, Góc học tập, giáo viên) có checkpoint ở `docs/upgrade/13-STATUS.md`. Phần nào đã xong thì dùng lại và chỉ bổ sung chỗ còn thiếu, không làm lại. Đợt đó chưa xong lúc bắt đầu thì **dừng và báo thầy**, vì hai phiên sẽ sửa cùng tệp. Đây là chỗ duy nhất phải chờ trước khi làm.

## 2. Giới hạn không được phá

- HTML, CSS, JavaScript thuần, `el()`, CSP hiện tại, không bước build. Không thêm framework.
- `pages` dùng `components` và `services`; chỉ `repositories` gọi Supabase. Tên môn chỉ lấy từ `config/subjects.js`.
- Có **hai kho câu**: `thpt_*` (Toán, Tiếng Anh, `engine = reading`) và ngân hàng chung (Vật lý và 7 môn, `engine = standard`). Mọi tính năng cho học sinh phải chạy ở cả hai, và phải có kiểm thử cho cả hai.
- Quyền, điểm, giờ, lượt, streak do máy chủ quyết định. Trình duyệt chỉ hiển thị.
- Đáp án và lời giải không xuống trình duyệt trước khi nộp. Đề `admin_only` hoặc có `restricted_at` không bao giờ lọt ra ngoài quản trị.
- Hàm cho khách (`anon`) chỉ đọc danh sách câu đã được đánh dấu công khai, có giới hạn kích thước đầu vào.
- Hàm mới: tự kiểm tra người gọi, `search_path = ''`, thu quyền mặc định rồi mới cấp. Bảng mới: bật RLS. Migration chỉ thêm, có ghi chú cách quay lại.
- Không số liệu, lời khen hay thành tích giả. Thiếu dữ liệu thì ẩn phần đó hoặc nói cần làm gì để có.
- Học sinh đa số dưới 18 tuổi: không công khai họ tên, email, điểm từng em. Thu thêm dữ liệu gì thì cập nhật `quyen-rieng-tu.html` trong cùng PR.
- Không đưa câu hỏi, đáp án, gói học liệu lên Git, gồm cả thư mục `cau-dau-vao/` trong file zip này.

## 3. Chuẩn giao diện

- Chữ gọi người học là "bạn", câu ngắn. Mỗi màn hình có một nút chính.
- Dùng biến màu, phông và thành phần có sẵn trong `base.css`, `components.css`, `ui.js`. Màu môn lấy từ cấu hình.
- Kiểm tra ở 360, 768, 1366px. Không tràn ngang, nút chạm tối thiểu 44px, dùng được bằng bàn phím, đủ tương phản, tôn trọng `prefers-reduced-motion`.
- Không thêm ghi chú phòng hờ, giải thích hệ thống hay lời xin lỗi trên giao diện học sinh. Mỗi câu phải giúp các em làm việc tiếp theo. Cần nói giới hạn thì chỉ ghi ở trang Quyền riêng tư hoặc trang quản trị.
- Mỗi màn hình có đủ trạng thái: đang tải, trống, lỗi, chưa có quyền.

## 4. Tiết kiệm token

- Tìm bằng từ khóa trước, chỉ mở đoạn cần. Không đọc cả `supabase/migrations`: tìm định nghĩa **mới nhất** của hàm rồi đọc đúng hàm đó.
- Không clone hay đọc trọn project ngoài. Chỉ lấy tệp được nêu trong giai đoạn.
- Chỉ in lỗi và dòng tổng kết của kiểm thử. Trong lúc làm chạy kiểm thử liên quan; cuối giai đoạn chạy đủ một lần `npm run check`, `npm test`, `npm run test:ui`.
- Xem tối đa 6 ảnh chụp mỗi giai đoạn, chỉ xem lại ảnh đã sửa.
- Không mở các tệp trong `du-lieu/`, trừ khi giai đoạn yêu cầu và chỉ mở đúng tệp được nêu.
- Không viết lại phần đang chạy tốt. Không tạo tài liệu dài: quyết định mới ghi một dòng trong `docs/DECISIONS.md`.
- Mỗi giai đoạn được giao cho **một** tác tử phụ, chạy lần lượt, để phiên chính không phình ra. Giao kèm đường dẫn tệp này và tệp giai đoạn; nhận về tóm tắt dưới 30 dòng. Phiên chính tự xem lại thay đổi, gộp PR và cập nhật database. Không chạy song song hai giai đoạn. Ngoài ra không dùng tác tử phụ, trừ khi giai đoạn cho phép.

## 5. Khi hết giai đoạn

Cập nhật `TIEN-DO.md`, `docs/DECISIONS.md`, `docs/PROJECT_STATUS.md`, `CHANGELOG.md`. Nhắn thầy tối đa 5 dòng: học sinh thấy gì khác, đã lên web chưa, có gì chờ thầy. Rồi làm tiếp.

**Sau giai đoạn cuối** chạy lại toàn bộ kiểm thử, đi thử trọn hành trình khách mới, học sinh, giáo viên trên web thật, rồi báo cáo chung bằng tiếng Việt dễ hiểu, mỗi giai đoạn tối đa 6 dòng:

1. Học sinh hoặc thầy thấy gì khác.
2. Link PR, 2 đến 4 ảnh chụp.
3. Từng tiêu chí nghiệm thu: đạt hay chưa. Chưa kiểm tra được thì nói thẳng.
4. Quyết định đã tự chọn mà thầy có thể muốn đổi.
5. Cách hoàn tác.
6. Cuối cùng: danh sách việc chờ thầy, xếp theo mức quan trọng.
