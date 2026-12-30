/** Kỳ thi riêng (TSA, HSA) nhìn từ phía học sinh: kỳ thi nào được hiện, đợt thi kế tiếp, vì sao chưa vào được đề. Không vẽ DOM. */
import { EXAM_MILESTONES } from '../config/exam-milestones.js';
import { PROGRAMS } from '../config/programs.js';
import { listPrograms } from '../repositories/program-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { daysBetween, showDay, vietnamDay } from './news-service.js';

const KEY = 'on-thi-ky-thi';
const saved = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };

/** Danh sách kỳ thi được hiện, theo thứ tự ở config/programs.js. Máy chủ chưa có hàm này hoặc mất mạng thì coi như chưa có kỳ thi nào. */
export async function visiblePrograms() {
  const list = isConfigured ? await listPrograms().catch(() => null) : [];
  if (list) { try { sessionStorage.setItem(KEY, JSON.stringify(list)); } catch { /* bộ nhớ bị tắt */ } }
  return withConfig(list ?? []);
}
const withConfig = (list) => PROGRAMS.flatMap((program) => { const found = list.find((item) => item.code === program.code); return found ? [{ ...program, ...found }] : []; });

/** Gọi draw với danh sách nhớ từ trang trước để menu không nhảy, rồi gọi lại nếu máy chủ trả về khác. */
export async function watchPrograms(draw) {
  const before = saved();
  if (before?.length > 0) draw(withConfig(before));
  const now = await visiblePrograms();
  if (JSON.stringify(now) !== JSON.stringify(withConfig(before ?? []))) draw(now);
}

/** Đợt thi sắp tới của kỳ thi, null khi mọi đợt đã qua. */
export function nextRound(program, now = Date.now(), list = EXAM_MILESTONES) {
  const today = vietnamDay(now);
  const [round] = list.filter((item) => item.group === program.milestones && item.end >= today).toSorted((a, b) => a.start.localeCompare(b.start));
  if (!round) return null;
  const days = daysBetween(today, round.start);
  return { name: round.name, days: Math.max(days, 0), when: days > 0 ? `Còn ${days} ngày tới ${round.name.replace('Thi ', '')}` : `${round.name} đang diễn ra`, date: showDay(round.start), isOfficial: round.isOfficial, source: round.source };
}

export const programTotals = (program) => program.parts.reduce((sum, part) => ({ questions: sum.questions + part.questions, minutes: sum.minutes + part.minutes }), { questions: 0, minutes: 0 });

export const REFUSALS = { not_released: 'Chưa mở', no_access: 'Cần mã học', paused: 'Đang chỉnh sửa', no_attempts_left: 'Đã hết lượt' };
