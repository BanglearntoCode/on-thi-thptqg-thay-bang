# Quy tắc dùng chung cho đợt nâng cấp

Ký hiệu nguồn: **T** là yêu cầu của thầy Bằng (gói prompt ngày 28/12/2026), **K** là mặc định kỹ thuật, thầy đổi được.

## 1. Năm trạng thái tách riêng

| Trạng thái | Giá trị | Ai đổi | Lưu ở |
|---|---|---|---|
| Hoàn thiện nội dung | thiếu, đủ kỹ thuật | Công cụ nhập, hàm đánh giá | Tính từ dữ liệu, không lưu tay |
| Duyệt | chờ, đã duyệt đúng phiên bản, cần duyệt lại | Quản trị có hai lớp | `answer_keys`, `questions.review_status`; `thpt_answers.review_status` |
| Phát hành | `draft`, `published`, `archived` | Quản trị có hai lớp | `exams.status`, `thpt_exams.status`, `courses.status` |
| Quyền học | có, không, hết hạn | Quản trị; mã kích hoạt | `access_rules`, `class_students` |
| Tiến độ cá nhân | chưa làm, đang làm, chờ điểm, hoàn thành | Chỉ sinh từ bài làm | `attempts`, `thpt_attempts` |

`status` trong `subjects.js` chỉ quyết định môn có hiện hay không. Không dùng thay quyền của học sinh. Giáo viên không đổi được trạng thái duyệt, phát hành.

## 2. Mã tài nguyên logic

Không tạo ngân hàng thứ ba. Hai luồng gặp nhau ở một mã dạng chữ, không đổi theo phiên bản, bộ lọc hay địa chỉ trang:

```
reading:exam:<thpt_exams.id>        TOAN-MH01
reading:topic:<thpt_exams.id>       TOAN-CD07   (TOAN-CD07-AN quy về TOAN-CD07)
standard:exam:<exams.code gốc>      bộ nhỏ (parent_exam_id) quy về đề gốc
standard:topic:<topics.code>        chuyên đề cấp một trong course_topics; dạng con quy về cấp này

môn -> khóa -> tài nguyên -> câu (mã cố định) -> phiên bản câu
                  |-> lượt làm (đếm 15)          |-> đáp án, lời giải, hình, dữ kiện
```

- `private.attempt_resource`, `private.thpt_attempt_resource`, `private.exam_resource`, `private.thpt_resource` là nơi duy nhất đổi từ lượt làm hoặc đề sang mã này.
- Mã `NK26-…` và `TOAN-…` của cùng một câu là hai kho; lịch sử kho cũ giữ để xem, không cộng vào số lượt của kho mới. **K**

## 3. Bốn quy tắc xuyên suốt

| Mã | Yêu cầu | Nguồn | Thực thi ở máy chủ | Hiển thị | Kiểm thử | Trạng thái |
|---|---|---|---|---|---|---|
| COVER-1 | Mỗi mục bắt buộc có phần học, luyện, đánh giá và nguồn đối chiếu | T, 01, 02 | Công cụ lập ma trận, chạy ngoài Git | Báo cáo tổng hợp | 01, 02 | Chưa làm |
| COVER-2 | Mục có tên nhưng thiếu bài được báo riêng, không bỏ khỏi mẫu số | T | như trên | Trang quản trị | 01, 04 | Chưa làm |
| ACCESS-1 | Danh sách, trang chi tiết và lúc bắt đầu trả cùng một lý do | T | Một hàm quyết định quyền, mọi hàm tạo lượt gọi vào | Nút và nhãn lấy từ hàm này | 04, 05 | Xong ở máy chủ, giao diện ở 05 |
| ACCESS-2 | Đề luyện mở khi xong mọi chuyên đề bắt buộc của môn | T | như trên | Danh sách chuyên đề còn thiếu | 04 | Xong ở máy chủ, giao diện ở 05 |
| ACCESS-3 | Danh mục rỗng hoặc chưa đủ thì không mở và không khóa oan | T | Chỉ áp dụng khi lộ trình đã được quản trị bật | Cảnh báo cho quản trị | 04 | Xong |
| LIMIT-1 | Tối đa 15 lượt mỗi học sinh, mỗi tài nguyên logic | T | Đếm và khóa trong cùng giao dịch tạo lượt | "Còn n trên 15 lượt" | 04, 06 | Xong ở máy chủ, giao diện ở 05 |
| LIMIT-2 | Tải lại, gửi lại, tiếp tục, xem lại không trừ lượt | T | `client_id`, bài dở | | 04, 06 | Xong |
| RELEASE-1 | Duyệt gắn với phiên bản; sửa thì duyệt lại | T | Trigger `questions`, `thpt_answers` | Trang quản trị | 03, 04 | Xong ở máy chủ |
| RELEASE-2 | Sửa đề không đổi bài cũ | T, Q08 | `attempt_items`, `private.thpt_history` | Trang kết quả | 03, 06 | Xong |
| RELEASE-3 | Thiếu hình, đáp án, còn cờ chặn thì không phát hành được | T | `exam_findings`, `thpt_findings`, `resource_readiness` | Lý do theo mã câu | 03, 04 | Xong |

## 4. Quy tắc tính

- **Một lượt**: ghi khi tạo thành công. Giao dịch lỗi không tính. Bài làm thử của quản trị không tính. **K**
- **Hoàn thành chuyên đề**: có ít nhất một bài thuộc chuyên đề đã nộp, có ít nhất một câu trả lời, đã chấm xong. Không đặt điểm sàn. **K, do prompt 00 đề xuất**
- **Bài kiêm đánh giá**: mọi bài có chấm điểm của chuyên đề đều được tính là đánh giá, nên lượt thứ 15 vẫn hoàn thành được chuyên đề. **K**
- **Bài luyện hỗn hợp**: mỗi bài phải thuộc đúng một chuyên đề, và trừ lượt của chuyên đề đó. **K**
- **Lộ trình bắt buộc** có phiên bản, do quản trị bật cho từng môn. Chưa bật thì đề mở theo quyền như hiện nay. Học sinh đang học giữ phiên bản lộ trình đã nhận.
- **Học sinh cũ**: bài đã nộp trước khi có quy tắc được tính vào số lượt và hoàn thành chuyên đề. Đã vượt 15 thì không mất bài, chỉ không tạo thêm. **K**
- Câu dùng lại ở nhiều đề được phép; trùng trong cùng một đề thì không, kể cả qua `copied_from`. **T**
- Đáp án, lời giải không gửi về trình duyệt trước khi được phép. **T**

## 5. Chủ sở hữu logic

| Phần | Nơi duy nhất | Prompt |
|---|---|---|
| Ma trận độ phủ | `tools/coverage-*` và gói riêng tư | 01, 02 |
| Đánh giá đủ điều kiện, thay câu | Hàm đánh giá đề của mỗi luồng, cùng dạng kết quả | 03 |
| Quyền, 15 lượt, mở khóa, lộ trình | Hàm quyết định ở `private`, một migration | 04 |
| Nhãn, nút, điều hướng | `components/`, `services/navigation.js` | 05 |
| Chỉ số học tập | Hàm tổng hợp chung cho học sinh và giáo viên | 07 |
| Sổ câu sai | Hàm gộp hai luồng | 08 |
| Lớp, giao bài | `admin_*`, `assignments` | 09 |
| Báo lỗi | Bảng báo cáo riêng, tách khỏi `review_issues` | 11 |

## 6. Hợp đồng dữ liệu giữa các nhiệm vụ

- **01, 02 sang 03, 04**: `coverage.csv` (`curriculum_id, topic_id, skill_id, lesson_ids, practice_ids, assessment_ids, expected_items, normalized_items, source_ref, blockers`), `issues.csv`, `manifest.json`. `topic_id` dùng đúng mã ở mục 2.
- **03 sang 04, 11**: `{ resource_id, technical_ok, review_ok, release_ok, problems: [{ question_id, code, message, blocking }] }`.
- **04 sang 05, 07, 08, 09**: `{ resource_id, release_state, access_reason, allowed_actions, consumed, remaining, resume_attempt_id, missing_topics }`. Ghi chú duyệt và nguồn chỉ có trong bản của quản trị.
- **07 sang 08, 09**: lượt đã tạo, đã nộp, đã chấm, đang chờ đếm riêng; mẫu số 0 trả `null`.

## 7. Chưa chốt

| Việc | Đang dùng tạm | Ai chốt |
|---|---|---|
| Điểm sàn để hoàn thành chuyên đề | Không có | Thầy Bằng |
| Danh mục chuyên đề bắt buộc từng môn | Chưa bật môn nào. Toán gốc có 13 chuyên đề, không coi 6 là đủ | Thầy Bằng, sau 01 và 02 |
| Tiếng Anh chưa có chuyên đề | Không khóa đề | Thầy Bằng |
| Đề có câu thiếu đáp án (Q44 cho làm và chờ điểm; prompt 03, 04 chặn phát hành) | Theo prompt mới: chặn phát hành lần mới; đề đã mở giữ nguyên và hiện cảnh báo | Kỹ thuật, ghi vào `DECISIONS.md` ở 04 |

## 8. An toàn

Không ghi Supabase thật, không gộp `main`, không mở khóa thật. Migration mới chỉ chạy trên database tạm cho tới khi thầy đồng ý. Đề, đáp án, ma trận chi tiết để ngoài Git. Mỗi nhiệm vụ là phần hoàn tác được riêng.
