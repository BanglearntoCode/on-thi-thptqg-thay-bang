/** Dải "Học tiếp": một việc, một nút. Dùng ở trang chủ website và trang chủ của học sinh. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, linkButton } from '../components/ui.js';
import { getMission, getStudyStats, startMission, switchMission } from '../repositories/learning-repository.js';
import { attemptUrl } from '../services/access-service.js';
import { doneText, missionStep } from '../services/mission-service.js';
import { adviceStep, newStep, urgentStep, waitingTasks } from '../services/next-step.js';
import { examCountdown } from '../services/news-service.js';
import { within } from '../services/within.js';

export const countdownLine = (examDay) => { const next = examCountdown(examDay); return next ? el('p', { class: 'countdown' }, next.text) : null; };

/** Số ngày cỡ lớn ở khối đầu trang chủ. Kỳ thi đã bắt đầu thì không còn gì để hiện. */
export const countdownNumber = (examDay) => { const next = examCountdown(examDay); return next ? [el('strong', {}, String(next.days)), el('span', {}, 'ngày tới kỳ thi tốt nghiệp', el('br'), next.when)] : null; };

const lower = (text) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
const DAY = 86_400_000;

/** Hộp đổi môn của nhiệm vụ. Trả về nhiệm vụ mới, hoặc null khi bấm Quay lại. */
function askSwitch(choices, names) {
  return new Promise((resolve) => {
    let changed = null;
    const pick = (code) => actionButton(names.get(code) ?? code, async () => { changed = await switchMission(code); dialog.close(); }, { variant: 'button--plain' });
    const dialog = el('dialog', { class: 'dialog', 'aria-label': 'Đổi môn hôm nay', onclose: () => { dialog.remove(); resolve(changed); } }, el('h2', {}, 'Đổi môn hôm nay'),
      el('p', {}, 'Mỗi ngày đổi môn được một lần.'), el('div', { class: 'intro__actions' }, choices.map(pick)),
      el('div', { class: 'dialog__actions' }, el('button', { type: 'button', class: 'button button--plain', onclick: () => dialog.close() }, 'Quay lại')));
    document.body.append(dialog);
    dialog.showModal();
  });
}

/**
 * Thứ tự: bài làm dở trong ngày và bài được giao (hiện ngay), nhiệm vụ hôm nay, bài dở cũ, dạng cần ôn, bài mới. Ba việc sau hỏi máy chủ nên không giữ cả trang chờ.
 * missionFirst: mở từ thông báo nhắc học thì nhiệm vụ đứng trước mọi việc khác.
 * home, offers: dữ liệu hoặc promise của dữ liệu, chỉ cần khi tới bước bài mới.
 * tasksShown: bài được giao đã nằm ngay trên dải thì không nhắc lần nữa, trả về null.
 */
export function nextStep({ data, tasks, home, offers, names, tasksShown = true, missionFirst = false }) {
  const attempts = data.attempts.filter((attempt) => attempt.origin !== 'mission');
  const urgent = missionFirst ? null : urgentStep({ attempts: attempts.filter((attempt) => Date.now() - Date.parse(attempt.started_at) < DAY), tasks });
  if (tasksShown && (urgent?.task || (urgent && waitingTasks(tasks).some((task) => [task.mine.attempt_id, task.access.resume_attempt_id].includes(urgent.id))))) return null;
  const host = el('section', { class: 'panel next-step', 'aria-label': 'Học tiếp', 'aria-live': 'polite' });
  const show = (step, done = null) => host.replaceChildren(...[done ? el('p', { class: 'next-step__done' }, done) : null, el('div', { class: 'next-step__row' }, step ? [
    el('div', { class: 'next-step__body' }, el('p', { class: 'next-step__label' }, `${done ? 'Muốn học thêm' : 'Học tiếp'}: ${lower(step.label)}`), el('h2', {}, step.title), el('p', {}, step.reason)),
    el('div', { class: 'next-step__actions' }, step.kind === 'mission' && !step.path ? missionButton(step.action) : linkButton(step.path, step.action),
      step.choices?.length > 0 ? el('button', { type: 'button', class: 'link-button', onclick: async () => { const changed = await askSwitch(step.choices, names); if (changed) show(missionStep(changed, names)); } }, 'Đổi môn') : null)]
    : done ? null : el('p', {}, 'Bạn chưa có bài nào để làm tiếp. Nhập mã học để mở thêm bài.'))].filter(Boolean));
  const missionButton = (label) => { const clientId = crypto.randomUUID(); return actionButton(label, async () => location.assign(siteUrl(attemptUrl(await startMission(clientId))))); };
  if (urgent) { show(urgent.task ? { ...urgent, action: 'Xem bài được giao', path: 'hoc-tap.html#bai-duoc-giao' } : urgent); return host; }
  host.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tìm bài phù hợp…'));
  (async () => {
    // Không giao được nhiệm vụ, hay lỗi tải, thì vẫn chỉ tới chuyên đề hoặc đề.
    const mission = await within(getMission().catch(() => ({ state: 'empty' })), { state: 'empty' });
    const step = missionStep(mission, names) ?? urgentStep({ attempts, tasks: [] });
    if (step) { show(step, doneText(mission, names)); return; }
    const studied = [...new Set(data.attempts.map((attempt) => attempt.subject).filter(Boolean))];
    const stats = await Promise.all(studied.map((subject) => within(getStudyStats({ subject }).then((value) => [subject, value], () => [subject, {}]), [subject, {}])));
    const [homeNow, offersNow] = await Promise.all([within(home, []), within(offers, new Map())]);
    show(adviceStep(stats, names) ?? newStep({ attempts: data.attempts, home: homeNow, offers: offersNow, names }), doneText(mission, names));
  })();
  return host;
}
