/** Một việc nên làm tiếp ở góc học tập. Thứ tự: bài đang làm dở, bài được giao gần hạn, dạng cần ôn, đề mới hoặc đề miễn phí. Chỉ dùng số liệu máy chủ trả về, không vẽ DOM. */
import { attemptUrl, entryView, freeView } from './access-service.js';
import { formatDateTime, tidyTitle } from './format.js';
import { adviceReason, advicePath } from './stats-service.js';

const isDone = (task) => ['graded', 'pending'].includes(task.mine.state);
export const waitingTasks = (tasks) => tasks.filter((task) => !isDone(task));
const canDo = (task) => !isDone(task) && (task.access.allowed_actions.includes('resume') || (task.can_start && task.access.allowed_actions.includes('start')));

/** Bài đang làm dở và bài được giao: biết ngay từ dữ liệu của trang. */
export function urgentStep({ attempts, tasks }) {
  const open = attempts.find((attempt) => attempt.status === 'in_progress');
  if (open) return { kind: 'resume', id: open.id, label: 'Bài đang làm dở', title: tidyTitle(open.title), reason: `Bắt đầu lúc ${formatDateTime(open.started_at)}. Câu đã làm vẫn còn.`, action: 'Làm tiếp', path: attemptUrl(open) };
  const task = tasks.filter(canDo).toSorted((a, b) => new Date(a.due_at) - new Date(b.due_at))[0];
  return task ? { kind: 'task', label: 'Bài được giao', title: tidyTitle(task.title), reason: `Hạn nộp ${formatDateTime(task.due_at)}.`, task } : null;
}

const share = (item) => Number(item.points) / Number(item.max_points);
/** stats: [[mã môn, study_stats]]. Lấy dạng đạt ít điểm nhất mà học sinh vào ôn được. Ngưỡng đủ dữ liệu do máy chủ áp dụng. */
export function adviceStep(stats, names) {
  const best = stats.flatMap(([subject, value]) => (value.advice ?? []).map((item) => ({ item, subject, ...advicePath(item, subject) }))).filter((entry) => entry.path).toSorted((a, b) => share(a.item) - share(b.item))[0];
  return best ? { kind: 'advice', label: `Dạng cần ôn, ${names.get(best.subject) ?? ''}`, title: tidyTitle(best.item.title), reason: adviceReason(best.item), action: best.text, path: best.path } : null;
}

/** Đề mới của môn học gần đây nhất, rồi tới đề miễn phí chưa làm, rồi tới chuyên đề đang mở. */
export function newStep({ attempts, home, offers, names }) {
  const recent = [...new Set(attempts.map((attempt) => attempt.subject))];
  const order = (entry) => { const place = recent.indexOf(entry.subject); return place < 0 ? recent.length : place; };
  const entryStep = (kind, label, action) => {
    const entry = home.filter((item) => item.kind === kind && item.state === 'open').toSorted((a, b) => order(a) - order(b))[0];
    if (!entry) return null;
    const view = entryView(entry, entry.subject);
    if (entry.style === 'practice') label = 'Luyện chuyên đề'; // không có lý thuyết để học
    return { kind: 'new', label, title: `${label} môn ${names.get(entry.subject) ?? ''}`, reason: `${view.text}.`, action, path: view.path };
  };
  const free = [...offers.entries()].find(([, offer]) => offer.free?.access && offer.free.access.consumed === 0 && offer.free.access.remaining > 0);
  return entryStep('exam', 'Luyện đề', 'Chọn đề')
    ?? (free ? { kind: 'free', label: 'Đề miễn phí', title: `${tidyTitle(free[1].free.title)}, môn ${names.get(free[0]) ?? ''}`, reason: `${free[1].free.questions} câu, ${free[1].free.minutes} phút, không cần mã học.`, action: 'Vào làm', path: freeView(free[1].free, free[0]).path } : null)
    ?? entryStep('topic', 'Học chuyên đề', 'Chọn chuyên đề');
}
