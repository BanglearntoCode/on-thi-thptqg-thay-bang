# Đợt 2: năm tính năng sau kế hoạch 12 giai đoạn

Chạy sau khi `docs/ke-hoach-2027/TIEN-DO.md` không còn giai đoạn `chưa làm` hoặc `đang làm`. Nếu còn, làm nốt chúng trước rồi mới tới đợt này.

**Bắt đầu:** chép tệp này vào `docs/ke-hoach-2027/dot-2.md`, thêm năm dòng 13 đến 17 vào `TIEN-DO.md`, rồi làm liên tục theo đúng quy tắc trong `MASTER.md`: tự gộp khi kiểm thử đạt, tự sang phần sau, việc cần thầy thì ghi vào "Việc chờ thầy" và làm tiếp. Mỗi lúc chỉ đọc một mục dưới đây.

| Số | Việc | Cần trước |
|---|---|---|
| 13 | Sao lưu mỗi đêm lên Google Drive | 12 |
| 14 | Dễ tìm trên Google, đẹp khi gửi link | 12 |
| 15 | Lộ trình đếm ngược tới ngày thi | 07, 09 |
| 16 | Thi thử chung cuối tuần, khóa mềm | 05, 12 |
| 17 | Cài web như ứng dụng, nhắc học | 10 |

**Thầy đã đồng ý sẵn:** cả năm mục dưới đây. Không làm báo cáo phụ huynh. Chuyển khoản QR có prompt riêng, không làm ở đợt này.

---

## 13. Sao lưu mỗi đêm lên Google Drive

**Kết quả cần có.** Mỗi đêm có một bản sao đã mã hóa nằm trong Drive của thầy. Thầy thiết lập một lần khoảng 10 phút, không cài phần mềm, không dán khóa vào chat.

**Cách làm đã chọn.** Google Apps Script chạy trong tài khoản Google của thầy, mỗi đêm gọi một Edge Function để lấy bản sao rồi ghi vào Drive. Không dùng GitHub Actions ở kho này, vì kho công khai. `tools/backup.mjs`, `tools/restore.mjs` đang có vẫn giữ để sao lưu bằng máy tính.

1. **Khóa mã hóa.** Trang Quản trị có mục "Sao lưu". Bấm "Tạo khóa": trình duyệt sinh cặp khóa bằng Web Crypto, thầy tải về **tệp khóa mở** (khóa riêng), máy chủ chỉ nhận khóa công khai. Dữ liệu mã hóa AES-256-GCM, khóa AES bọc bằng khóa công khai. Lộ đường dẫn hay mã truy cập thì cũng không đọc được dữ liệu.
2. **Mã truy cập** sinh cùng lúc, hiện một lần **trong trang Quản trị**, máy chủ chỉ lưu mã băm. Tạo lại thì mã cũ hết hiệu lực. Chỉ quản trị viên đã xác thực hai lớp làm được. Có ghi nhật ký.
3. **Edge Function `sao-luu`** chỉ đọc, kiểm tra mã truy cập, trả từng phần đã nén và mã hóa. Gọi sai mã nhiều lần thì chặn tạm.
   - Mỗi đêm: tài khoản, bài làm, quyền học, tiến độ và các bảng học sinh. Mỗi tuần: trọn `public` và `private`.
   - Ảnh đặt tên theo nội dung nên chỉ chép ảnh mới, mỗi đêm một số lượng vừa phải cho tới khi đủ.
   - Không gồm phiên đăng nhập, khóa bí mật, các schema `backup_*`.
   - Các phần của một bản phải thuộc cùng một thời điểm dữ liệu, hoặc dùng cách đọc bảo đảm không lệch khóa ngoại giữa các bảng. Tệp mục lục ghi số dòng và mã băm từng phần.
4. **Giới hạn phải đo trước khi chốt:** Apps Script nhận tối đa 50 MB mỗi lần gọi, có giới hạn thời gian mỗi lần chạy; Edge Function có giới hạn CPU và bộ nhớ; Supabase gói miễn phí có hạn mức băng thông. Xem hạn mức hiện hành ở tài liệu gốc, ước tính lượng dùng một tháng và ghi vào báo cáo. Vượt 30% hạn mức băng thông thì giảm phần chép mỗi đêm.
5. **Apps Script.** Trang Sao lưu có nút "Chép mã" để dán vào script.google.com. Mã truy cập nhập vào Script Properties, không nằm trong phần mã. Chạy khoảng 2 giờ sáng giờ Việt Nam, chạy tiếp được khi hết thời gian. Kiểm tra mã băm sau khi ghi. Xin quyền Drive hẹp nhất có thể, chỉ thư mục do nó tạo.
   - Giữ 7 bản ngày, 4 bản tuần, 6 bản tháng. Chỉ dọn bản do chính nó tạo, và chỉ sau khi bản mới đã kiểm tra đạt.
   - Lỗi thì gửi email cho chính thầy.
6. **Trang Sao lưu** hiện: bản gần nhất lúc nào, dung lượng, đạt hay lỗi. Quá 36 giờ không có bản mới thì hiện ở "Việc cần xử lý".
7. **Khôi phục.** Công cụ đọc bản tải từ Drive cùng tệp khóa mở, chỉ ghi vào nơi trống, theo cách `restore.mjs` đang làm. Viết các bước vào `docs/BACKUP.md`.

**Hướng dẫn cho thầy** đặt ngay trên trang Sao lưu, có ảnh từng bước:
tạo khóa và cất tệp khóa mở ở USB hoặc nơi khác Drive → chép mã sang script.google.com → nhập mã truy cập → bấm cho phép → chạy thử một lần.

**Nghiệm thu**
- [ ] Khôi phục một bản thật vào database kiểm thử trống: số dòng khớp, mở được bài đã chấm và bài đang làm dở.
- [ ] Sai mã, mã cũ, khách, học sinh, giáo viên: không lấy được gì.
- [ ] Tải một phần rồi mở bằng trình soạn thảo: không thấy tên, email hay nội dung nào.
- [ ] Hỏng một phần giữa chừng thì báo lỗi, không ghi là thành công, không dọn bản cũ.
- [ ] Không có khóa hay mã nào trong Git, nhật ký, địa chỉ URL hoặc báo cáo.

---

## 14. Dễ tìm trên Google, đẹp khi gửi link

1. `robots.txt` và `sitemap.xml` sinh bằng công cụ trong `tools/`, chỉ gồm trang công khai: trang chủ, từng môn, bài đầu vào, gói học, tin tuyển sinh đã đăng. `npm run check` báo khi sitemap lệch với trang thật.
2. Trang riêng tư (làm bài, kết quả, góc học tập, quản trị, giáo viên) có `noindex`. Không chặn chúng trong `robots.txt`, vì khi đó Google không đọc được `noindex`.
3. Mỗi trang công khai có tiêu đề, mô tả, `canonical` và thẻ Open Graph riêng. Các thẻ phải nằm **sẵn trong HTML**: Zalo và Facebook thường không chạy JavaScript.
4. **Mỗi môn cần một địa chỉ công khai có nội dung thật trong HTML**: cấu trúc đề, danh sách chuyên đề, nút làm bài đầu vào. Sinh bằng công cụ từ cấu hình môn, không viết tay 10 tệp, không thêm bước build khi đưa lên web. Không đưa câu hỏi hay đáp án vào đây.
5. Ảnh xem trước 1200 x 630: một ảnh chung, mỗi môn một ảnh, một ảnh cho link thách đấu. Thiết kế từ màu và phông của web, chữ to, đọc được khi thu nhỏ. Không ghi số học viên hay cam kết điểm. Mỗi ảnh dưới 300 KB.
6. Dữ liệu có cấu trúc chỉ dùng loại đúng với nội dung thật. Không thêm đánh giá sao hay câu hỏi thường gặp không có trên trang.
7. Kiểm tra trên điện thoại giả lập mạng chậm; sửa các lỗi lớn làm trang chủ và trang môn hiện chậm.
8. Chuẩn bị sẵn xác minh Google Search Console bằng tệp HTML. Việc bấm xác minh và gửi sitemap ghi vào "Việc chờ thầy", kèm hướng dẫn ngắn.

**Nghiệm thu**
- [ ] Tải HTML không chạy JavaScript: thấy đúng tiêu đề, mô tả, ảnh, và nội dung riêng của từng môn.
- [ ] Mọi link trong sitemap trả về 200, không chuyển hướng, không `noindex`.
- [ ] Trang làm bài, kết quả, quản trị không có trong sitemap và có `noindex`.
- [ ] CSP không nới thêm nguồn nào.

---

## 15. Lộ trình đếm ngược tới ngày thi

**Kết quả cần có.** Học sinh mở web thấy còn bao nhiêu ngày, tuần này học gì ở từng môn, và tuần sau là gì.

1. **Ngày thi:** dự kiến 11 và 12/6/2027 theo khung kế hoạch năm học của Bộ (Quyết định 2308/QĐ-BGDĐT ngày 06/8/2026). Lưu một chỗ, quản trị sửa được, có trường "dự kiến" hoặc "chính thức" và link nguồn. Giao diện ghi "Dự kiến" cho tới khi quản trị đổi.
2. **Dữ liệu vào:** môn đã chọn, điểm mục tiêu, số phút mỗi ngày, kết quả đầu vào, trạng thái từng chuyên đề (giai đoạn 09), thứ tự và trọng số chuyên đề theo môn.
3. **Ba chặng** theo số tuần còn lại: học và vá chuyên đề; luyện trộn; luyện đề và ôn câu sai. Còn dưới 8 tuần thì rút ngắn chặng đầu, dưới 3 tuần thì chỉ còn chặng cuối. Các mốc để ở cấu hình.
4. **Xếp tuần:** chuyên đề "Cần ôn" và có trọng số cao đi trước, giữ thứ tự kiến thức cần học trước. Chia theo số phút thật của em. Không đủ thời gian cho mọi phần thì bỏ phần trọng số thấp và nói rõ phần nào để sau.
5. **Lỡ tuần:** đầu tuần mới tự chia lại phần chưa xong vào các tuần còn lại, không cộng dồn hết vào tuần này. Lời báo ngắn, không trách móc.
6. **Nhiệm vụ hôm nay** (giai đoạn 09) lấy chuyên đề của tuần hiện tại. Câu sai đến hạn vẫn được ưu tiên.
7. Thuật toán là hàm thuần, máy chủ tính, cùng đầu vào ra cùng kết quả, không dùng AI. Đổi môn, mục tiêu hoặc số phút thì tính lại, giữ phần đã học.
8. **Giao diện:** dải ở Trang chủ gồm số ngày còn lại, việc của tuần, thanh tiến độ. Trang riêng hiện các tuần dạng danh sách dọc, tuần này mở sẵn. Học sinh dời được một chuyên đề sang tuần khác.
9. Không ghi "học theo sẽ đạt X điểm". Chưa có bài đầu vào thì dùng lộ trình chuẩn của môn và mời làm bài đầu vào.

**Nghiệm thu**
- [ ] Giả lập còn 23, 10, 5, 2 tuần và 3 ngày: lộ trình hợp lý, không tuần nào vượt số phút của em quá 15%.
- [ ] Giả lập bỏ học 3 tuần: phần còn thiếu được chia lại, không dồn một tuần.
- [ ] Đổi ngày thi ở quản trị thì mọi lộ trình tính lại đúng. Qua ngày thi thì dải đếm ngược tự ẩn.
- [ ] Môn chưa có chuyên đề không vỡ trang.

---

## 16. Thi thử chung cuối tuần, khóa mềm

**Kết quả cần có.** Mỗi cuối tuần có một buổi thi cùng giờ, cùng đề. Thi xong các em biết mình đứng ở đâu.

### Tổ chức

1. Quản trị tạo buổi thi: môn, đề, giờ mở, hạn vào phòng, thời lượng, ai được thi (mọi tài khoản hoặc người có gói). Mặc định: tối thứ Bảy 20:00, được vào muộn tối đa 15 phút, vào muộn không được bù giờ.
2. Việc thầy chọn đề cho một buổi chính là đồng ý dùng đề đó cho buổi thi. Đề `admin_only` chỉ mở **trong buổi thi cho người dự thi**, không tự thành đề luyện. Hệ thống gợi ý đề chưa ai làm và không còn câu có cờ.
3. Trước giờ mở, không API nào trả nội dung đề, kể cả tên các câu. Mỗi em một lượt, không trừ vào 15 lượt. Giờ do máy chủ giữ.
4. Đáp án và lời giải chỉ mở **sau khi buổi thi đóng với tất cả**, để người thi trước không gửi cho người thi sau. Trước lúc đó chỉ báo "Đã nộp bài" và giờ có kết quả.

### Khóa mềm: chỉ áp dụng cho thi thử chung

1. Vào phòng bằng nút, bật toàn màn hình. Nói rõ quy tắc trước khi bắt đầu, học sinh bấm đồng ý.
2. Thoát toàn màn hình hoặc chuyển tab thì **đề bị che** cho tới khi bấm "Quay lại làm bài". Đồng hồ vẫn chạy, hết giờ tự nộp.
3. Dùng `fullscreenchange` và `visibilitychange`. **Không dùng `blur`**, vì bộ gõ tiếng Việt và thông báo của máy cũng gây ra nó. Hai sự kiện sát nhau chỉ tính một lần rời. Rời dưới 3 giây thì không tính.
4. Thiết bị không có toàn màn hình (iPhone) thì chỉ tính chuyển tab, vẫn vào bảng xếp hạng.
5. Hiện số lần đã rời. **Quá 3 lần thì bài vẫn được chấm và có điểm bình thường, chỉ không vào bảng xếp hạng.** Quản trị gỡ được khi học sinh báo lý do hợp lý.
6. Mất mạng, tải lại trang, hết pin rồi vào lại: làm tiếp đúng bài, không tính là rời màn hình nếu máy chủ thấy là mất kết nối.
7. Số lần rời do trình duyệt báo nên có thể bị sửa. Chỉ dùng cho bảng xếp hạng, không dùng để phạt hay kết luận gian lận.
8. Đề luyện thường **không** bị khóa.

### Kết quả

1. Điểm, thứ hạng, tỷ lệ đúng từng câu, nhận xét của giai đoạn 02.
2. Bảng phân bố điểm khi có từ 20 bài hợp lệ. Dưới 20 thì hiện hạng trong số người dự thi, không vẽ phân bố.
3. Bảng xếp hạng dùng **biệt danh**, hiện 10 hạng đầu và vị trí của chính em. Có lựa chọn không xuất hiện trên bảng. Không gửi tên thật hay email của người khác xuống trình duyệt.
4. Sau buổi thi, thống kê câu nhiều em sai nhất cho thầy để chữa.
5. Trang chủ có dải "Buổi thi tới": môn, giờ, nút nhắc tôi. Chưa có buổi nào thì ẩn.

**Nghiệm thu**
- [ ] 60 tài khoản giả vào cùng một phút, lưu bài và nộp cùng lúc: không mất bài, có số đo thời gian phản hồi.
- [ ] Gọi thẳng API trước giờ mở và trước giờ đóng: không lấy được đề hoặc đáp án.
- [ ] Gõ tiếng Việt, nhận thông báo, xoay điện thoại không bị tính là rời màn hình.
- [ ] Rời 3 lần vẫn có hạng, lần thứ 4 thì không, điểm không đổi.
- [ ] Đổi giờ máy của học sinh không thêm được thời gian.

---

## 17. Cài web như ứng dụng và nhắc học

Đây là web cài lên màn hình chính, **không đưa lên App Store hay CH Play**.

1. `manifest.webmanifest`, bộ biểu tượng (có loại maskable và biểu tượng cho iPhone), màu theo web.
2. **Service worker tối giản:** nhận thông báo và hiện trang "Đang mất mạng". **Không lưu đệm** HTML, API, đề thi, bài làm hay kết quả, để tránh học sinh thấy bản cũ hoặc dữ liệu của người dùng trước trên máy chung. Có cách gỡ service worker từ xa khi hỏng.
3. **Mời cài đặt:** hiện sau khi hoàn thành nhiệm vụ đầu tiên, không hiện khi vừa vào web hay đang làm bài. Android dùng nút cài của trình duyệt. iPhone hiện hai bước có hình: Chia sẻ, Thêm vào màn hình chính. Bấm "Để sau" thì 30 ngày sau mới hiện lại.
4. **Nhắc học** bằng Web Push:
   - Chỉ xin quyền khi học sinh bấm "Bật nhắc học". iPhone cần iOS 16.4 trở lên và đã thêm web vào màn hình chính; chưa đủ thì hướng dẫn, không hiện nút hỏng.
   - Mặc định 19:00 giờ Việt Nam, chọn được giờ khác từ 6:00 đến 21:30 và chọn ngày trong tuần.
   - Tối đa **một** thông báo mỗi ngày. Hôm nay đã học đủ thì không gửi. Bỏ qua 7 lần liên tiếp thì tự giảm còn một lần mỗi tuần.
   - Thêm nhắc buổi thi thử trước 30 phút cho em đã bấm "Nhắc tôi". Loại này không tính vào giới hạn trên.
   - Câu chữ ngắn, tích cực: "Hôm nay có 10 câu Toán, khoảng 10 phút." Không gây áp lực kiểu "sắp mất chuỗi". Không ghi điểm hay tên thật, vì hiện trên màn hình khóa.
   - Bấm vào thì mở đúng nhiệm vụ.
5. Gửi bằng lịch của Supabase gọi Edge Function. Khóa VAPID sinh và cất ở máy chủ, không qua chat, không vào Git. Địa chỉ nhận hỏng hoặc hết hạn thì xóa. Đăng xuất thì gỡ thông báo của tài khoản trên máy đó.
6. Trang Cá nhân có chỗ tắt. Cập nhật trang Quyền riêng tư: lưu gì để nhắc học, xóa thế nào.

**Nghiệm thu**
- [ ] Cài được trên Chrome Android và Edge; mở ra đúng Trang chủ, không có thanh địa chỉ.
- [ ] Đưa bản mới lên web thì máy đã cài thấy bản mới ngay lần mở sau.
- [ ] Hai tài khoản dùng chung máy: không lẫn thông báo hay dữ liệu.
- [ ] Chạy lịch gửi hai lần trong cùng phút: mỗi em chỉ nhận một thông báo.
- [ ] Phần iPhone chưa thử được trên máy thật thì ghi vào "Việc chờ thầy", kèm các bước thử.

---

## Khi xong cả năm mục

Báo cáo chung theo `MASTER.md`, và danh sách việc thầy cần làm theo thứ tự: thiết lập sao lưu, xác minh Search Console, tạo buổi thi thử đầu tiên, thử nhắc học trên iPhone.
