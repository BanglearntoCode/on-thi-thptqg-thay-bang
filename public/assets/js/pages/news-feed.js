/** Dòng tin tuyển sinh: 10 tin mỗi lần, lọc theo loại, tin cũ gập lại. Chưa có tin nào thì không hiện gì. */
import { el } from '../components/dom.js';
import { newsCard } from '../components/news-card.js';
import { actionButton } from '../components/ui.js';
import { listNews } from '../repositories/learning-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { NEWS_KINDS } from '../services/news-service.js';

/** Một danh sách có nút tải thêm. */
function newsList(filter, first) {
  const list = el('div', { class: 'news-list' });
  const more = el('div', {});
  const seen = new Set();
  let offset = 0;
  const add = (page) => {
    offset += page.items.length;
    list.append(...page.items.filter((item) => !seen.has(item.id) && seen.add(item.id)).map((item) => newsCard(item)));
    more.replaceChildren(...(offset < page.total && page.items.length > 0 ? [actionButton('Xem thêm tin', async () => add(await listNews({ ...filter, offset })), { variant: 'button--plain' })] : []));
  };
  add(first);
  return [list, more];
}

export function newsFeed() {
  const host = el('section', { class: 'news', id: 'tin-tuyen-sinh', 'aria-labelledby': 'news-title', hidden: true });
  if (!isConfigured) return host;
  const body = el('div', { 'aria-live': 'polite' });
  let ticket = 0;
  const failed = (retry) => el('p', { class: 'alert alert--error', role: 'alert' }, 'Chưa tải được tin tuyển sinh. ', el('button', { type: 'button', class: 'link-button', onclick: retry }, 'Thử lại'));

  const choose = async (kind, button) => {
    for (const other of button.parentElement.children) other.setAttribute('aria-pressed', String(other === button));
    const mine = ++ticket;
    try {
      const page = await listNews({ kind });
      if (mine === ticket) body.replaceChildren(...(page.total === 0 ? [el('p', { class: 'hint' }, 'Chưa có tin loại này.')] : newsList({ kind }, page)));
    } catch {
      if (mine === ticket) body.replaceChildren(failed(() => choose(kind, button)));
    }
  };
  const oldNews = () => {
    const place = el('div', {});
    const load = () => listNews({ old: true }).then((page) => place.replaceChildren(...newsList({ old: true }, page)), () => place.replaceChildren(failed(load)));
    return el('details', { class: 'news__old', ontoggle: (event) => { if (event.target.open && !place.firstChild) load(); } }, el('summary', {}, 'Tin cũ'), place);
  };
  const load = async () => {
    const title = el('h2', { id: 'news-title' }, 'Tin thi và tuyển sinh');
    try {
      const page = await listNews();
      host.hidden = page.total === 0 && !page.has_old;
      if (host.hidden) return;
      const filters = el('div', { class: 'news__filters', role: 'group', 'aria-label': 'Lọc theo loại tin' }, [[null, 'Tất cả'], ...Object.entries(NEWS_KINDS)].map(([kind, label]) => el('button', { type: 'button', 'aria-pressed': String(kind === null), onclick: (event) => choose(kind, event.currentTarget) }, label)));
      body.replaceChildren(...newsList({}, page));
      host.replaceChildren(...[title, page.total > 0 ? filters : null, body, page.has_old ? oldNews() : null].filter(Boolean));
    } catch {
      host.hidden = false;
      host.replaceChildren(title, failed(load));
    }
  };
  load();
  return host;
}
