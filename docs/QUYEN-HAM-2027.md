# Bảng quyền: hàm và bảng của kế hoạch 2027

Rà ngày 29/12/2026 trên PostgreSQL 16 sau khi chạy đủ migration: 57 hàm `public` tạo mới hoặc sửa từ `20261229160000` tới `20261230000000`. Mọi hàm chạy bằng quyền chủ (`security definer`), đặt `search_path = ''`. Mọi bảng mới nằm ở `private`, bật RLS, khách và người đăng nhập không đọc trực tiếp được.

## Khách gọi được

Kiểm thử trong `supabase/tests/database.test.mjs` và `acceptance.test.mjs` báo lỗi nếu có hàm ngoài danh sách này mở cho khách.

| Hàm | Trả về | Giới hạn |
|---|---|---|
| `trial_home` | Môn có bài đầu vào, đề miễn phí | Không có câu hỏi |
| `trial_content` | Câu hỏi của bài đầu vào, không kèm đáp án | Chỉ câu đang công khai |
| `trial_submit` | Kết quả và lời giải của bài vừa nộp | Đếm theo mã băm địa chỉ mạng; không lưu bài |
| `trial_count`, `entry_step` | Không trả về gì | Chỉ cộng số; bỏ qua quản trị viên, giáo viên (`entry_step`) |
| `program_free` | Tên, số câu, thời gian của đề miễn phí thuộc TSA | Không có câu hỏi; kỳ thi chưa mở thì không có dòng nào |
| `practice_topic_count` | Số chuyên đề đủ câu để luyện của một khóa | Chỉ một con số |
| `news_list` | Tin đã đăng | Không trả về tin nháp |
| `challenge_view` | Môn, biệt danh người tạo, trạng thái link | Không có điểm trước khi làm |
| `challenge_start` | 5 câu hỏi không đáp án, vé có chữ ký | Chỉ câu đang công khai |
| `challenge_submit` | Kết quả, lời giải, bảng điểm theo biệt danh | Cần vé; tối đa 50 người |
| `challenge_name` | Bảng điểm sau khi đặt biệt danh | Cần đúng vé của mình; lọc từ cấm |
| `challenge_report` | Không trả về gì | Báo biệt danh xấu |

## Phải đăng nhập, chỉ đọc và ghi dữ liệu của chính mình

| Hàm | Trả về |
|---|---|
| `entry_save`, `entry_state`, `save_study_choice`, `save_study_goals` | Kết quả đầu vào, khối, môn, mục tiêu của mình |
| `save_signup_source` | Không trả về gì; chỉ nhận loại `challenge`, một lần, trong ngày đầu của tài khoản |
| `result_review`, `start_result_practice`, `start_due_practice`, `start_notebook_practice`, `notebook`, `set_mistake_reason` | Câu sai và bộ ôn của mình; người khác nhận lỗi 404 |
| `mission_today`, `start_mission`, `switch_mission`, `topic_map` | Nhiệm vụ, bản đồ chuyên đề của mình; chỉ lấy câu mình có quyền làm |
| `study_beat`, `study_calendar`, `study_day`, `study_weeks`, `claim_streak` | Lịch học của mình; máy chủ tự lấy giờ |
| `challenge_home`, `challenge_create`, `challenge_table`, `challenge_remove` | Link mình tạo |

## Giáo viên phụ trách đúng môn của lớp, hoặc quản trị

| Hàm | Trả về |
|---|---|
| `class_board` | Bảng điểm của lớp |
| `class_focus` | Em lâu chưa học, em giảm điểm, dạng cả lớp hay sai |

Không hàm nào của giáo viên trả về điểm mục tiêu, lý do sai tự ghi hay link thách đấu. Lớp khác, môn khác: lỗi 403. Kiểm thử ở `supabase/tests/owner-metrics.test.mjs`.

## Chỉ quản trị (`app.require_admin`, gồm xác thực hai lớp như trước)

| Hàm | Trả về |
|---|---|
| `admin_attempts`, `admin_reports` | Lượt làm, báo lỗi |
| `admin_metrics`, `admin_entry_counts` | Số đếm tổng, không có tên |
| `admin_attention` | Quyền sắp hết hạn (tên lớp hoặc học sinh), mã câu công khai bị thu hồi |
| `admin_suspects` | Mã câu cần soát và số đếm, không có tên học sinh |
| `admin_free_exams`, `admin_set_free_exam`, `admin_trial_set`, `admin_set_trial`, `admin_public_pool`, `admin_set_public` | Đề miễn phí, bài đầu vào, kho công khai |
| `admin_news`, `admin_save_news`, `admin_set_news` | Tin tuyển sinh |
| `admin_challenges`, `admin_lock_challenge` | Link thách đấu; không có tên người tạo |

## Chỉ khóa secret của công cụ nhập

`import_entry_sets`, `import_topics`: trả về số dòng đã nhập.

## Bảng mới

| Bảng | Có dữ liệu cá nhân | Khi xóa tài khoản |
|---|---|---|
| `study_choices`, `entry_results`, `missions`, `mistake_reasons`, `study_days`, `study_sessions`, `signup_sources` | Có, theo tài khoản | Xóa theo |
| `challenges`, `challenge_results` | Biệt danh, điểm; tự xóa sau 30 ngày | Xóa theo với link của mình |
| `entry_counts`, `entry_steps` | Không, chỉ số đếm | Không liên quan |
| `entry_questions`, `public_choices`, `news`, `streak_rules` | Không | Không liên quan |

Sao lưu (`npm run backup`) lấy mọi bảng của `public` và `private` nên các bảng trên đều nằm trong bản sao.

## Mua khóa (02/01/2027)

| Hàm | Ai gọi được | Trả về |
|---|---|---|
| `shop_catalog` | Khách | Đang tắt: chỉ `is_on: false`. Đang bật: gói, giá, và hạn các môn của chính người gọi. Xem trước khi đang tắt chỉ dành cho quản trị |
| `shop_info` | Khách | Người bán, liên hệ, điều khoản, chính sách hoàn tiền |
| `order_share` | Khách có link 64 ký tự | Tên gói, số tiền, thông tin chuyển khoản, trạng thái; không có tên, email |
| `order_create`, `order_get`, `order_list`, `order_cancel` | Đăng nhập, chỉ đơn của mình | Đơn, thông tin chuyển khoản, quyền đơn đã mở |
| `admin_shop`, `admin_save_item`, `admin_save_receiver`, `admin_save_shop_info`, `admin_set_shop` | Quản trị, xác thực hai lớp | Giá, tài khoản nhận tiền, điều khoản, công tắc |
| `admin_orders`, `admin_attach_payment`, `admin_close_payment`, `admin_open_order`, `admin_refund_order`, `admin_contacted_order`, `admin_revenue`, `admin_shop_attention` | Quản trị, xác thực hai lớp | Đơn có tên và email người mua, giao dịch, doanh thu |
| `private.payment_receive` | Chỉ Edge Function `nhan-tien` | Kết quả xử lý một giao dịch |

| Bảng (`private`) | Có dữ liệu cá nhân | Khi xóa tài khoản |
|---|---|---|
| `orders`, `order_items`, `order_grants` | Có, theo tài khoản | Giữ đơn để đối chiếu, bỏ liên kết với người mua |
| `payments` | Mã giao dịch, số tiền, mã tham chiếu; không có tên hay số tài khoản người chuyển | Giữ để đối chiếu |
| `shop_settings`, `shop_events` | Tài khoản nhận tiền của thầy, nhật ký quản trị | Không liên quan |
| `shop_items`, `payment_pings` | Không | Không liên quan |

Đơn không trả và giao dịch không liên quan tự xóa sau 90 ngày.
