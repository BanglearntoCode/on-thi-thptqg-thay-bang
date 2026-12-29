/** Một bản tin. Mọi trường là chữ thuần, liên kết nguồn chỉ nhận https. */
import { CERTAINTY, isSourceLink, NEWS_KINDS, showDay } from '../services/news-service.js';
import { el } from './dom.js';
import { badge } from './ui.js';

export function newsCard(item, { level = 'h3' } = {}) {
  const certainty = CERTAINTY[item.certainty];
  return el('article', { class: 'news-card', 'data-news': item.id },
    el('p', { class: 'news-card__tags' }, item.pinned ? badge('Tin ghim', 'locked') : null, badge(certainty.label, certainty.kind), el('span', {}, NEWS_KINDS[item.kind])),
    el(level, {}, item.title), el('p', {}, item.summary),
    el('p', { class: 'news-card__impact' }, el('b', {}, 'Bạn cần làm gì: '), item.impact),
    el('p', { class: 'news-card__source' }, 'Nguồn: ', isSourceLink(item.source_url) ? el('a', { href: item.source_url, target: '_blank', rel: 'noopener noreferrer' }, item.source_name) : item.source_name,
      item.published_on ? `, ngày ${showDay(item.published_on)}` : '', item.checked_on && item.checked_on !== item.published_on ? `. Kiểm tra lại ngày ${showDay(item.checked_on)}` : ''),
    item.replaced_by?.id ? el('details', {}, el('summary', {}, `Đã có tin mới: ${item.replaced_by.title}`), newsCard(item.replaced_by, { level: 'h4' })) : null);
}
