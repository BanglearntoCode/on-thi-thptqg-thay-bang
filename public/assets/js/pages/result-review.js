/** Khối ngay dưới điểm, dùng chung cho hai trang kết quả: phần cần xem lại và một việc nên làm tiếp. Tải lỗi thì trang kết quả vẫn dùng được. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, linkButton } from '../components/ui.js';
import { getResultReview, startResultPractice } from '../repositories/learning-repository.js';
import { attemptUrl } from '../services/access-service.js';
import { formatNumber } from '../services/format.js';
import { mainAction, weakParts } from '../services/result-review.js';

const weakRow = (part) => el('li', {}, el('b', {}, part.title), el('span', {}, `đúng ${part.correct}/${part.total} câu, mất ${formatNumber(part.lost)} điểm`));

/** fallback: { text, path } khi không còn gì để gợi ý. others: các nút phụ. student: đang xem bài của học sinh khác, nên không có nút luyện. */
export async function resultReview({ attempt, subject, fallback, others = [], student = false }) {
  let review = { open: false, items: [], fix: 0, next: null };
  try { review = await getResultReview(attempt); } catch (error) { if (error.status === undefined) console.error(error); }
  const weak = weakParts(review.items);
  if (student) return weak.length > 0 ? el('section', { class: 'panel next-up' }, el('h2', {}, 'Cần xem lại'), el('ul', { class: 'next-up__list' }, weak.map(weakRow))) : null;
  const action = mainAction(review, subject, fallback);
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một bộ
  return el('section', { class: 'panel next-up', 'aria-label': 'Việc nên làm tiếp' },
    weak.length > 0 ? [el('h2', {}, 'Cần xem lại'), el('ul', { class: 'next-up__list' }, weak.map(weakRow))]
      : review.open && review.items.length > 0 && review.items.every((item) => item.correct) ? el('h2', {}, 'Bạn làm đúng hết') : null,
    action.note ? el('p', {}, `Tiếp theo: ${action.note}`) : null,
    el('div', { class: 'intro__actions' },
      action.kind === 'fix' ? actionButton(action.text, async () => location.assign(siteUrl(attemptUrl(await startResultPractice(attempt, clientId))))) : linkButton(action.path, action.text),
      others.filter((node) => node && node.getAttribute('href') !== siteUrl(action.path ?? '')) ),
    action.kind === 'fix' ? el('p', { class: 'hint' }, 'Luyện câu sai không trừ lượt.') : null);
}
