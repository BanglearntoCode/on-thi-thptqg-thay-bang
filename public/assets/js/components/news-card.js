/** Một bản tin, dạng tin dẫn đầu hoặc dạng dòng. Mọi trường là chữ thuần, liên kết nguồn chỉ nhận https. */
import { CERTAINTY, isSourceLink, newsAge, NEWS_KINDS, showDay } from '../services/news-service.js';
import { newsPath } from '../services/navigation.js';
import { el, icon, siteUrl } from './dom.js';
import { badge } from './ui.js';

let count = 0;

const impact = (item) => el('p', { class: 'news-card__impact' }, el('b', {}, 'Bạn cần làm gì'), item.impact);
const source = (item) => el('p', { class: 'news-card__source' }, 'Nguồn: ', isSourceLink(item.source_url) ? el('a', { href: item.source_url, target: '_blank', rel: 'noopener noreferrer' }, item.source_name) : item.source_name,
  item.published_on ? `, ${showDay(item.published_on)}` : '', item.checked_on && item.checked_on !== item.published_on ? `. Kiểm tra lại ${showDay(item.checked_on)}` : '');

/** Điện thoại mở bảng chia sẻ của máy, nơi khác thì chép liên kết. */
function shareButton(item) {
  const status = el('span', { class: 'news-card__status', role: 'status' });
  const url = siteUrl(newsPath(item.id));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Đã chép liên kết';
    } catch {
      status.replaceChildren('Chưa chép được, bạn giữ vào đây để chép: ', el('a', { href: url }, 'liên kết của tin'));
    }
  };
  const share = async () => {
    if (typeof navigator.share !== 'function' || !matchMedia('(pointer: coarse)').matches) { await copy(); return; }
    try { await navigator.share({ title: item.title, url }); } catch (error) { if (error.name !== 'AbortError') await copy(); }
  };
  return [el('button', { type: 'button', onclick: share }, icon('share', 'icon icon--small'), 'Chia sẻ'), status];
}

/** level: thẻ tiêu đề. isOpen: dòng mở sẵn phần đọc tiếp. canShare: tắt ở phần xem trước, vì tin chưa có địa chỉ. */
export function newsCard(item, { isLead = false, level = 'h2', isOpen = false, canShare = true } = {}) {
  const certainty = CERTAINTY[item.certainty];
  const number = count += 1;
  const titleId = `tieu-de-tin-${number}`;
  const moreId = `noi-dung-tin-${number}`;
  const replaced = item.replaced_by?.id ? el('details', { class: 'news-card__new' }, el('summary', {}, `Đã có tin mới: ${item.replaced_by.title}`), el('p', {}, item.replaced_by.summary), impact(item.replaced_by), source(item.replaced_by)) : null;
  const full = [impact(item), source(item)];
  const more = isLead ? null : el('div', { id: moreId }, full);
  const toggle = isLead ? null : el('button', { type: 'button', 'aria-controls': moreId, 'aria-describedby': titleId, onclick: () => setOpen(more.hidden) });
  const card = el('article', { class: isLead ? 'news-card news-card--lead' : 'news-card', 'data-news': item.id, 'aria-labelledby': titleId, tabindex: '-1' },
    el('div', { class: `news-card__art news-card__art--${item.kind}` }, el('img', { src: siteUrl(`assets/img/tin/${item.kind}.svg`), alt: '', width: 600, height: 240 })),
    el('div', { class: 'news-card__body' },
      el('p', { class: 'news-card__meta' }, el('b', {}, NEWS_KINDS[item.kind]), item.published_on ? el('time', { datetime: item.published_on }, newsAge(item.published_on)) : null,
        certainty.badge ? badge(certainty.badge, certainty.kind) : null, item.pinned ? badge('Tin ghim') : null),
      el(level, { id: titleId }, item.title), el('p', { class: 'news-card__summary' }, item.summary),
      isLead ? full : more, replaced, toggle || canShare ? el('div', { class: 'news-card__actions' }, toggle, canShare ? shareButton(item) : null) : null));
  function setOpen(open) {
    more.hidden = !open;
    card.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Thu gọn' : 'Đọc tiếp';
  }
  if (!isLead) setOpen(isOpen);
  return card;
}
