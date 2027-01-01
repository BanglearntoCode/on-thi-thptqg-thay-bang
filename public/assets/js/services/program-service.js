/** Kỳ thi riêng (TSA, HSA) nhìn từ phía học sinh: kỳ thi nào được hiện, đợt thi kế tiếp, vì sao chưa vào được đề. Không vẽ DOM. */
import { EXAM_MILESTONES } from '../config/exam-milestones.js';
import { PROGRAMS } from '../config/programs.js';
import { listProgramFree, listPrograms } from '../repositories/program-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { daysBetween, showDay, vietnamDay } from './news-service.js';

const KEY = 'on-thi-ky-thi';
const saved = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };

/** Đăng xuất thì quên, để kỳ thi đang ẩn mà quản trị viên thấy không còn trong menu của người dùng sau. */
export const forgetPrograms = () => { try { sessionStorage.removeItem(KEY); } catch { /* bộ nhớ bị tắt */ } };

/** Nhãn cạnh tên kỳ thi trong menu. Kỳ thi đang ẩn chỉ có trong danh sách của quản trị viên. */
export const MENU_LABELS = Object.freeze({ coming_soon: 'Sắp có', hidden: 'Đang ẩn' });

/** Danh sách kỳ thi được hiện, theo thứ tự ở config/programs.js. Lỗi tải được báo ra ngoài. */
export async function loadPrograms() {
  const list = isConfigured ? await listPrograms() : [];
  try { sessionStorage.setItem(KEY, JSON.stringify(list)); } catch { /* bộ nhớ bị tắt */ }
  return withConfig(list);
}
/** Như trên, nhưng mất mạng thì coi như chưa có kỳ thi nào. */
export const visiblePrograms = () => loadPrograms().catch(() => []);
const withConfig = (list) => PROGRAMS.flatMap((program) => { const found = list.find((item) => item.code === program.code); return found ? [{ ...program, ...found }] : []; });

let free = null;
/** Đề miễn phí của các kỳ thi đang mở. Lỗi tải được báo ra ngoài; mỗi lần mở trang hỏi máy chủ một lần. */
const loadFree = () => (free ??= (isConfigured ? listProgramFree() : Promise.resolve([])).catch((error) => { free = null; throw error; }));
/** Đề miễn phí của một kỳ thi, chưa có hoặc chưa tải được thì là danh sách rỗng. */
export const programFree = (code) => loadFree().then((list) => list.filter((item) => item.program === code), () => []);
/** Mã của mọi đề miễn phí thuộc kỳ thi riêng, null khi chưa tải được. */
export const programFreeCodes = () => loadFree().then((list) => new Set(list.map((item) => item.free.code)), () => null);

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
