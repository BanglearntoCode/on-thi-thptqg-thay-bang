/** Cách viết số, giờ, tên và câu trả lời trên giao diện. Không gọi mạng, không vẽ DOM. */
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const dateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

export const formatNumber = (value) => number.format(Number(value));
export const formatDateTime = (value) => (value ? dateTime.format(new Date(value)) : '');
export const formatMinutes = (seconds) => (seconds ? `${number.format(seconds / 60)} phút` : 'Không giới hạn giờ');
export const formatScore = (score, max) => `${formatNumber(score)}/${formatNumber(max)}`;

export function formatClock(totalSeconds) {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const pad = (value) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return `${hours > 0 ? `${hours}:` : ''}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

/** Tên chuyên đề trong tài liệu nguồn in hoa toàn bộ, khó đọc trong danh sách dài. */
export function tidyTitle(title) {
  if (title !== title.toUpperCase()) return title;
  const lower = title.toLowerCase().replace(/\bthpt\b/g, 'THPT');
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export const DIFFICULTY_LABELS = { 1: 'Mức 1, cơ bản', 2: 'Mức 2', 3: 'Mức 3', 4: 'Mức 4, nâng cao' };

/** Danh sách chuyên đề cho ô chọn, xếp theo cây, mục con lùi vào. */
export function topicOptions(topics, parent = null, depth = 0) {
  return topics.filter((topic) => topic.parent === parent).flatMap((topic) => [[topic.code, `${'\u2003'.repeat(depth)}${topic.title}`], ...topicOptions(topics, topic.code, depth + 1)]);
}

/** Đã trả lời mấy phần: câu đúng sai tính theo ý, câu có ô trống tính theo ô, câu khác là 0 hoặc 1. */
export function answeredParts(item, answer = item.answer) {
  if (item.type === 'true_false_group') return { done: Object.values(answer.statements ?? {}).filter((value) => value !== null).length, total: item.parts.length };
  if (item.type === 'fill_blank' || item.type === 'drag_drop') {
    const blanks = item.parts.filter((part) => part.kind === 'blank');
    return { done: blanks.filter(({ key }) => answer.blanks?.[key]?.trim()).length, total: blanks.length };
  }
  const filled = item.type === 'single_choice' ? answer.option : item.type === 'multiple_choice' ? answer.options?.length > 0 : answer.text?.trim();
  return { done: filled ? 1 : 0, total: 1 };
}

/** Câu trả lời hoặc đáp án dưới dạng chữ. */
export function describeAnswer(type, value) {
  if (!value || Object.keys(value).length === 0) return 'Bỏ trống';
  if (type === 'single_choice') return value.option ?? 'Bỏ trống';
  if (type === 'true_false_group') {
    return Object.entries(value.statements ?? {}).sort().map(([key, item]) => `${key}) ${item === true ? 'Đúng' : item === false ? 'Sai' : 'trống'}`).join(', ');
  }
  if (type === 'multiple_choice') return [...(value.options ?? [])].sort().join(', ') || 'Bỏ trống';
  if (type === 'fill_blank' || type === 'drag_drop') {
    const blanks = Object.entries(value.blanks ?? {}).sort(([a], [b]) => a.localeCompare(b, 'vi', { numeric: true }));
    return blanks.map(([key, item]) => `(${key}) ${(Array.isArray(item) ? item.join(' hoặc ') : item) || 'trống'}`).join('; ') || 'Bỏ trống';
  }
  return (value.accepted ? value.accepted.join(' hoặc ') : value.text) || 'Bỏ trống';
}

/** Phần chấm theo thang đúng sai từng ý. Kỳ thi riêng chấm theo cả câu nên không có thang này. */
export const hasScale = ({ type, scoring }) => type === 'true_false_group' && !scoring.all_or_nothing;

/** Số câu đúng ở trang kết quả. Câu được một phần điểm phải nói rõ, nếu không điểm sẽ không khớp số câu đúng. */
export const correctText = (correct, total, partial = 0) => `Đúng ${correct}/${total} câu${partial > 0 ? `, ${partial} câu đúng một phần` : ''}`;
