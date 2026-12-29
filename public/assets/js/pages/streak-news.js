/** Báo vừa đạt streak. Trong phòng thi chỉ hiện một dòng nhỏ ở thanh đầu, nộp bài xong mới chúc mừng. */
import { el, icon } from '../components/dom.js';
import { claimStreak } from '../repositories/learning-repository.js';
import { cheerText, MILESTONES } from '../services/study-habit.js';

export async function showStreakNews() {
  if (document.body.classList.contains('is-player')) {
    const heading = document.querySelector('.player__heading');
    if (heading && !heading.querySelector('.player__streak')) heading.append(el('span', { class: 'player__streak', role: 'status' }, icon('flame', 'icon icon--tiny'), 'Đã đạt streak'));
    return;
  }
  const news = await claimStreak();
  if (!news) return;
  const { title, text } = cheerText(news);
  const dialog = el('dialog', { class: 'dialog cheer', 'aria-label': title, onclose: () => dialog.remove() }, el('div', { class: 'cheer__flame' }, icon('flame')), el('h2', {}, title),
    news.is_best && MILESTONES.includes(news.count) ? el('p', { class: 'cheer__badge' }, `Bạn nhận huy hiệu ${news.count} ngày`) : null, el('p', {}, text),
    el('div', { class: 'dialog__actions' }, el('button', { type: 'button', class: 'button', onclick: () => dialog.close() }, 'Tiếp tục')));
  document.body.append(dialog);
  dialog.showModal();
}
