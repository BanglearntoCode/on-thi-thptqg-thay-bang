# 13. Bài thử, đề miễn phí, khung ba khu

Khi thầy nhắn "làm tiếp": đọc tệp này, làm phần đầu tiên chưa xong. Mỗi phần một nhánh, nhánh sau nối nhánh trước.

| Phần | Nhánh | Trạng thái |
|---|---|---|
| 1. Bài thử và đề miễn phí | `claude/project-thread-rb4or0` | Đã gộp, PR 33 |
| 2. Khung chung | `claude/project-thread-rb4or0-2` | Đã gộp, PR 34 |
| 3. Quản trị | `claude/project-thread-rb4or0-3` | Đã gộp, PR 35 |
| 4. Góc học tập | `claude/project-thread-rb4or0-4` | Đã gộp, PR 37 |
| 5. Giáo viên | `claude/project-thread-rb4or0-5` | Xong mã và kiểm thử |

Thầy đã đồng ý ngày 29/12/2026: áp dụng migration lên hệ thống thật rồi báo lại, gộp PR khi kiểm thử đạt. Thứ tự bắt buộc: migration trước, gộp PR sau.

## Hệ thống thật

- [x] `20261229140000_free_trial.sql` và `20261229140100_free_trial_picks.sql`: chạy ngày 29/12/2026 trong một lần (trên Supabase ghi chung tên `free_trial`).
- [x] Kiểm tra sau khi chạy: `trial_home()` với vai khách trả đủ 3 bài thử và 3 đề miễn phí; nội dung bài thử không có đáp án, lời giải, bản dịch; mã băm toàn bộ 365 hàm khớp kho mã.

## Phần 1

**Câu thử** (theo thứ tự hiện ra, đã soát lại đáp án từng câu, không có hình):

| Môn | Câu |
|---|---|
| Toán | TOAN-MH23-Q02, TOAN-MH45-Q08, TOAN-MH25-Q03, TOAN-MH45-Q04, TOAN-MH45-Q03, TOAN-MH23-Q11, TOAN-MH25-Q10, TOAN-MH23-Q13, TOAN-MH33-Q16, TOAN-MH26-Q19, TOAN-MH29-Q17, TOAN-MH33-Q18 |
| Vật lý | VL26-06-02, VL26-05-05, VL26-03-11, VL26-26-17, VL26-04-17, VL26-26-09, VL26-26-06, VL26-26-15, VL26-05-20, VL26-07-19, VL26-26-27, VL26-04-24 |
| Tiếng Anh | TA26-06-Q06 đến Q11, Q14, Q16, Q24, Q25, Q27, Q28 |

**Đề miễn phí:** TOAN-MH22, VL26-08, TA26-01. Đổi ở Quản trị, Quản lý học liệu, mục "Đề miễn phí và bài thử".

**Chưa làm:** chưa có màn hình đổi bộ câu thử, muốn đổi thì sửa `private.trial_sets`.

**Hoàn tác:** gộp ngược PR trước, rồi chạy `docs/upgrade/hoan-tac/20261229140000_free_trial.sql`. Bài học sinh đã làm ở đề miễn phí vẫn còn.

## Phần 2 đến 5

Không có migration, hoàn tác bằng cách revert từng PR, từ PR sau về PR trước.

| Phần | Tệp chính |
|---|---|
| Khung chung | `config/areas.js` (menu, vai trò), `components/app-shell.js`, `css/app-shell.css`, icon ở `docs/THIRD_PARTY.md` |
| Quản trị | `pages/admin-overview.js`, `admin-people.js`, `admin-classes.js`, `services/admin-todo.js` |
| Góc học tập | `pages/learning.js`, `services/next-step.js` |
| Giáo viên | `pages/teacher.js`, `services/class-overview.js` |

Ảnh giao diện bằng dữ liệu giả: `node tests/ui/shots.mjs <thư mục> [từ khóa]`. Ảnh trước và sau của đợt này ở `/mnt/project-files/anh-giao-dien-13/`.

**Chưa làm:** `tests/ui/learning.test.mjs` cần Supabase Local, đã sửa theo giao diện mới nhưng chưa chạy lại được.
