/** Chữ và quy tắc hiển thị của sổ câu sai. Trạng thái do máy chủ tính, không vẽ DOM ở đây. */
import { readingResultPath, resultPath } from './navigation.js';

export const STATES = {
  wrong: { label: 'Sai', word: 'sai', kind: 'locked' }, partial: { label: 'Đúng một phần', word: 'đúng một phần', kind: 'doing' }, blank: { label: 'Bỏ trống', word: 'bỏ trống', kind: '' },
  fixed: { label: 'Đã khắc phục', word: 'đúng', kind: 'active' }, correct: { label: 'Đúng', word: 'đúng', kind: 'active' }, right: { label: 'Đúng', word: 'đúng', kind: 'active' },
};
export const STATE_FILTERS = [['open', 'Chưa khắc phục'], ['wrong', 'Sai'], ['partial', 'Đúng một phần'], ['blank', 'Bỏ trống'], ['fixed', 'Đã khắc phục'], ['pinned', 'Đã ghim'], ['all', 'Tất cả']];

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
