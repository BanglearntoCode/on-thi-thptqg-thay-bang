/** Việc của tuần và thanh tiến độ, nằm trong khối đầu trang chủ. */
import { el, siteUrl } from '../components/dom.js';
import { getStudyPlan } from '../repositories/learning-repository.js';
import { planPath } from '../services/navigation.js';
import { isDone, itemTitle, mergeItems, weekProgress } from '../services/plan-service.js';

const SHOWN = 3;

/** Trả về khung giữ chỗ và lời hứa tải xong. names: Map mã môn, tên môn. Chưa chọn môn, đã tới ngày thi hoặc lỗi tải thì tự ẩn. */
export function weekStrip(names) {
  const host = el('div', { class: 'week-strip', 'aria-busy': 'true' });
  const ready = getStudyPlan().then((plan) => {
    const items = plan.state === 'ready' ? mergeItems(plan.now) : [];
    if (items.length === 0) { host.remove(); return; }
    const { percent, done, count } = weekProgress(items);
    // Việc chưa xong đứng trước, để ba dòng hiện ra đều là việc còn phải làm.
    const rows = [...items.filter((item) => !isDone(item)), ...items.filter(isDone)].slice(0, SHOWN);
    host.removeAttribute('aria-busy');
    host.replaceChildren(el('div', { class: 'week-strip__head' }, el('h2', {}, 'Tuần này'), el('span', {}, `Xong ${done}/${count} việc`), el('a', { href: siteUrl(planPath) }, 'Xem lộ trình')),
      el('div', { class: 'week-strip__bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent, 'aria-label': 'Tiến độ tuần này', vars: { '--done': `${percent}%` } }),
      el('ul', {}, rows.map((item) => el('li', { 'data-done': isDone(item) }, el('b', {}, names.get(item.subject) ?? ''), ` ${itemTitle(item, plan.names)}`))));
  }, () => host.remove());
  return { host, ready };
}
