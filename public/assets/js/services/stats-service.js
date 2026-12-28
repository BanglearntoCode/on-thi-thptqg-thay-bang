/** Cách đọc số liệu học tập: tỉ lệ, bộ lọc ngày, lý do gợi ý ôn. Số do máy chủ tính (study_stats), định nghĩa ở docs/STATISTICS.md. Không vẽ DOM. */
import { accessStatus } from './access-service.js';
import { formatNumber } from './format.js';
import { readingPracticePath, topicPath, topicPracticePath } from './navigation.js';

/** Dưới số câu này thì chưa kết luận gì. Trùng với ngưỡng gợi ý ôn trong study_stats. */
export const ENOUGH_ANSWERS = 10;
export const NO_DATA = 'Chưa có dữ liệu';

export const percent = (part, total) => (Number(total) > 0 ? `${Math.round((Number(part) / Number(total)) * 100)}%` : NO_DATA);
export const isEnough = (answered) => answered >= ENOUGH_ANSWERS;

/** Các trạng thái của lượt, bỏ mục bằng 0 để dễ đọc. */
export function attemptCounts({ created, submitted, graded, pending }) {
  if (created === 0) return 'Chưa có lượt nào';
  return [`${created} lượt đã tạo`, `${submitted} đã nộp`, `${graded} đã chấm`, pending > 0 ? `${pending} chờ điểm` : null, created > submitted ? `${created - submitted} đang làm dở` : null].filter(Boolean).join(', ');
}
export const averageText = ({ average }) => (average === null ? NO_DATA : `${formatNumber(average)}/10`);

const vietnamDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
/** Khoảng ngày của bộ lọc, tính theo giờ Việt Nam. "7" là hôm nay và 6 ngày trước đó. */
export function dayRange(period, { from = null, to = null } = {}, now = new Date()) {
  if (period === 'custom') return { from: from || null, to: to || null };
  if (!period) return { from: null, to: null };
  return { from: vietnamDay.format(new Date(now.getTime() - (Number(period) - 1) * 86_400_000)), to: vietnamDay.format(now) };
}
export const formatDay = (day) => day.split('-').reverse().join('/');

export const adviceReason = (item) => `Đạt ${percent(item.points, item.max_points)} số điểm qua ${item.answered} lần trả lời; ${item.recent_wrong} trong ${item.recent} lần gần nhất chưa đúng trọn vẹn.`;

/** Nơi ôn một dạng: { path, text }. path null khi học sinh chưa được phép học phần đó. */
export function advicePath(item, subject) {
  const { allowed_actions: actions } = item.access;
  if (!['start', 'resume', 'study'].some((action) => actions.includes(action))) return { path: null, text: accessStatus(item.access).text };
  const [engine, , code] = item.topic.split(':');
  if (engine === 'standard') return { path: item.course ? topicPracticePath(item.course, item.skill) : null, text: item.course ? 'Ôn dạng này' : 'Đang chuẩn bị' };
  return { path: code === item.skill ? readingPracticePath(subject) : topicPath(code), text: 'Ôn phần này' };
}
