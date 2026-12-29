/** Lịch học và streak: mức màu, ô của từng tháng, câu chữ. Số phút, quy tắc và chuỗi do máy chủ tính. Không vẽ DOM. */
export const MILESTONES = Object.freeze([3, 7, 14, 30, 60, 100]);
/** [từ số phút, chữ trong chú thích] */
export const LEVELS = Object.freeze([[0, 'Chưa học'], [1, 'Dưới 15 phút'], [15, '15 đến 29 phút'], [30, '30 đến 59 phút'], [60, 'Từ 60 phút']]);
export const levelOf = (minutes) => LEVELS.findLastIndex(([from]) => minutes >= from);

const text = (year, month, day) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
export const monthOf = (day) => day.slice(0, 7);
export function shiftMonth(month, step) {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, number - 1 + step, 1));
  return text(date.getUTCFullYear(), date.getUTCMonth() + 1, 1).slice(0, 7);
}
export const monthTitle = (month) => `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`;

/** { lead, days }: số ô trống trước ngày 1 (tuần bắt đầu thứ Hai) và các ngày trong tháng. */
export function monthGrid(month) {
  const [year, number] = month.split('-').map(Number);
  const lead = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { lead, days: Array.from({ length: count }, (_, index) => text(year, number, index + 1)) };
}

export function tonightText({ state, minutes }, rule) {
  if (state === 'done') return `Tối nay bạn đã học đủ ${rule.minutes} phút.`;
  if (state === 'before') return `Streak tối nay tính từ ${rule.start}.`;
  if (state === 'open') return minutes > 0 ? `Học liền thêm ${rule.minutes - minutes} phút là được 1 streak.` : `Học liền ${rule.minutes} phút trước ${rule.end} để được 1 streak.`;
  if (state === 'late') return `Tối nay không còn đủ ${rule.minutes} phút trước ${rule.end}. Việc học vẫn được ghi vào lịch.`;
  return `Khung ${rule.start} đến ${rule.end} hôm nay đã hết.`;
}

export const ruleLines = (rule) => [
  `Học liền đủ ${rule.minutes} phút trong khung ${rule.start} đến ${rule.end} thì được 1 streak. Mỗi ngày tối đa 1.`,
  `Nghỉ quá ${rule.gap} phút thì đếm lại từ 0.`,
  rule.misses > 0 ? `Mỗi tuần, từ thứ Hai đến Chủ nhật, lỡ ${rule.misses} ngày vẫn giữ chuỗi.` : 'Lỡ một ngày thì chuỗi bắt đầu lại.',
  'Thời gian học gồm xem lý thuyết, làm bài, xem lời giải và ôn câu sai. Học ngoài khung giờ vẫn được ghi vào lịch.'];

export const cheerText = ({ count, rule }) => ({ title: `Chúc mừng, bạn đạt ${count} streak!`, text: `Bạn đã học liền đủ ${rule.minutes} phút trong khung ${rule.start} đến ${rule.end}.` });

export const badgesOf = (longest) => ({ won: MILESTONES.filter((days) => longest >= days), next: MILESTONES.find((days) => longest < days) ?? null });

export const weekLabel = (start) => {
  const end = new Date(Date.parse(start) + 6 * 86_400_000).toISOString().slice(0, 10);
  const short = (day) => day.slice(5).split('-').reverse().join('/');
  return `${short(start)} đến ${short(end)}`;
};
