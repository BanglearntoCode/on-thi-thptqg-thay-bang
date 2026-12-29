/** Dải "Học tiếp": một việc, một nút. Dùng ở trang chủ website và trang chủ của học sinh. */
import { el } from '../components/dom.js';
import { linkButton } from '../components/ui.js';
import { getStudyStats } from '../repositories/learning-repository.js';
import { adviceStep, newStep, urgentStep, waitingTasks } from '../services/next-step.js';
import { examCountdown } from '../services/news-service.js';

export const countdownLine = () => { const next = examCountdown(); return next ? el('p', { class: 'countdown' }, next.text) : null; };

/**
 * Bài dở và bài được giao hiện ngay. Gợi ý ôn phải hỏi thống kê từng môn, nên chỉ tải khi không có hai việc trên và không giữ cả trang chờ.
 * tasksShown: bài được giao đã nằm ngay trên dải thì không nhắc lần nữa, trả về null.
 */
export function nextStep({ data, tasks, home, offers, names, tasksShown = true }) {
  const urgent = urgentStep({ attempts: data.attempts, tasks });
  if (tasksShown && (urgent?.task || (urgent && waitingTasks(tasks).some((task) => [task.mine.attempt_id, task.access.resume_attempt_id].includes(urgent.id))))) return null;
  const host = el('section', { class: 'panel next-step', 'aria-label': 'Học tiếp', 'aria-live': 'polite' });
  const show = (step) => host.replaceChildren(el('div', { class: 'next-step__row' }, step ? [el('div', { class: 'next-step__body' }, el('p', { class: 'next-step__label' }, `Học tiếp: ${step.label.charAt(0).toLowerCase()}${step.label.slice(1)}`), el('h2', {}, step.title), el('p', {}, step.reason)), linkButton(step.path, step.action)]
    : el('p', {}, 'Bạn chưa có bài nào để làm tiếp. Nhập mã học để mở thêm bài.')));
  if (urgent) { show(urgent.task ? { ...urgent, action: 'Xem bài được giao', path: 'hoc-tap.html#bai-duoc-giao' } : urgent); return host; }
  host.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tìm bài phù hợp…'));
  const studied = [...new Set(data.attempts.map((attempt) => attempt.subject).filter(Boolean))];
  Promise.all(studied.map((subject) => getStudyStats({ subject }).then((stats) => [subject, stats], () => [subject, {}])))
    .then((stats) => show(adviceStep(stats, names) ?? newStep({ attempts: data.attempts, home, offers, names })));
  return host;
}
