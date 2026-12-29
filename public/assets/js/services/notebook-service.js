/** Chữ và quy tắc hiển thị của sổ câu sai. Trạng thái do máy chủ tính, không vẽ DOM ở đây. */
import { formatDay } from './stats-service.js';
import { readingResultPath, resultPath } from './navigation.js';

export const STATES = {
  wrong: { label: 'Sai', word: 'sai', kind: 'locked' }, partial: { label: 'Đúng một phần', word: 'đúng một phần', kind: 'doing' }, blank: { label: 'Bỏ trống', word: 'bỏ trống', kind: '' },
  fixed: { label: 'Đã khắc phục', word: 'đúng', kind: 'active' }, correct: { label: 'Đúng', word: 'đúng', kind: 'active' }, right: { label: 'Đúng', word: 'đúng', kind: 'active' },
};
export const STATE_FILTERS = [['open', 'Chưa khắc phục'], ['wrong', 'Sai'], ['partial', 'Đúng một phần'], ['blank', 'Bỏ trống'], ['fixed', 'Đã khắc phục'], ['pinned', 'Đã ghim'], ['due', 'Đến hạn hôm nay'], ['soon', 'Sắp tới'], ['solid', 'Đã vững'], ['all', 'Tất cả']];
/** Ba nhóm của lịch ôn 1, 3, 7, 14 ngày, theo thứ tự hiện trên trang. */
export const PLAN_GROUPS = [['due', 'Đến hạn hôm nay'], ['soon', 'Sắp tới'], ['solid', 'Đã vững']];
export const REASONS = [['method', 'Không biết cách làm'], ['slip', 'Tính sai'], ['misread', 'Đọc nhầm đề'], ['time', 'Hết giờ']];

/** Lý do hay gặp, nhiều trước. counts: { slip: 5 }. */
export function reasonSummary(counts) {
  const list = REASONS.filter(([key]) => counts[key] > 0).toSorted((a, b) => counts[b[0]] - counts[a[0]]);
  return list.length > 0 ? `Lý do hay gặp: ${list.map(([key, label]) => `${label.toLowerCase()} ${counts[key]} câu`).join(', ')}.` : null;
}

/** Lời dưới ba nhóm khi hôm nay không có câu đến hạn. */
export const planText = (schedule) => (schedule.next_day ? `Hôm nay không có câu nào đến hạn. Lần ôn tiếp theo là ngày ${formatDay(schedule.next_day)}.` : schedule.solid > 0 ? 'Các câu sai đều đã vững.' : null);
/** Ngày một câu quay lại. */
export const dueText = (item, today) => (item.step === 5 ? 'đã vững' : item.due ? (item.due <= today ? 'đến hạn ôn' : `ôn lại ngày ${formatDay(item.due)}`) : null);

/** Trang kết quả mở đúng câu của một lần gặp. */
export const encounterPath = (entry) => (entry.engine === 'reading' ? readingResultPath(entry.attempt_id, entry.question_id) : resultPath(entry.attempt_id, entry.position));

/** Số câu thật của bộ sắp tạo. Không đủ thì nói trước, không lặp câu cho đủ. */
export function practicePlan(topic, wanted, withFixed) {
  const ready = withFixed ? topic.ready_all : topic.ready;
  const size = Math.min(ready, wanted);
  const text = size === 0 ? 'Không còn câu chưa khắc phục. Bạn chọn ôn cả câu đã khắc phục để luyện tiếp.'
    : ready < wanted ? `Chuyên đề này chỉ có ${ready} câu phù hợp, nên bộ luyện sẽ có ${size} câu.` : `Bộ luyện có ${size} câu, ưu tiên câu chưa khắc phục và dạng bạn còn yếu.`;
  // Đoạn điền ô trống phải làm trọn cả đoạn.
  return { size, text: size > 0 && topic.resource_id.startsWith('reading:topic:cloze_') ? `${text} Dạng điền ô trống lấy trọn đoạn nên số câu có thể nhiều hơn.` : text };
}
