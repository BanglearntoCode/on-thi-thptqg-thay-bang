/** Trang tin thi và tuyển sinh: mốc sắp tới, tin dẫn đầu, các tin sau, tin cũ. tin.html?tin=<mã tin> mở sẵn tin đó. */
import { el } from '../components/dom.js';
import { newsCard } from '../components/news-card.js';
import { actionButton } from '../components/ui.js';
import { listNews } from '../repositories/learning-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { examDay } from '../services/exam-day.js';
import { upcomingMilestones } from '../services/milestone-service.js';
import { NEWS_KINDS, showDay } from '../services/news-service.js';
import { mountLayout } from './layout.js';

const STEP = 5;
const feed = document.getElementById('bang-tin');
const body = el('div', { 'aria-live': 'polite', class: 'news-feed__body' }, el('p', { class: 'loading news-feed__note', role: 'status' }, 'Đang tải tin…'));
let ticket = 0;

function drawMilestones(day) {
  const host = document.getElementById('moc-sap-toi');
  const items = upcomingMilestones(day);
  host.hidden = items.length === 0;
  host.replaceChildren(el('h2', { id: 'moc-title' }, 'Mốc sắp tới'), el('ul', {}, items.map((item) => el('li', {}, el('time', { datetime: item.start }, showDay(item.start).slice(0, 5)),
    el('div', {}, el('a', { href: item.source, target: '_blank', rel: 'noopener noreferrer' }, item.name, item.isOfficial ? '' : ' (dự kiến)'), el('small', {}, item.when))))));
}

const note = (text) => el('p', { class: 'news-feed__note' }, text);
const failed = (retry) => el('p', { class: 'news-feed__note', role: 'alert' }, 'Chưa tải được tin tuyển sinh. ', el('button', { type: 'button', class: 'link-button', onclick: retry }, 'Thử lại'));

/** Hiện 5 tin mỗi lần, hết tin đã tải thì hỏi máy chủ trang sau. wanted: mã tin cần mở sẵn, có trong trang đầu mới dùng. */
function newsList(filter, first, { hasLead = true, wanted = null } = {}) {
  const list = el('div', {});
  const more = el('div', { class: 'news-feed__more' });
  const seen = new Set();
  const items = [];
  let offset = 0; let total = 0; let shown = 0;
  const take = (page) => {
    offset += page.items.length;
    total = page.items.length > 0 ? page.total : offset;
    items.push(...page.items.filter((item) => !seen.has(item.id) && seen.add(item.id)));
  };
  const draw = (target) => {
    for (const item of items.slice(shown, target)) list.append(newsCard(item, { isLead: hasLead && item === items[0], level: hasLead ? 'h2' : 'h3', isOpen: item.id === wanted }));
    shown = Math.min(items.length, target);
    more.hidden = shown >= items.length && offset >= total;
  };
  more.append(actionButton('Xem thêm tin', async () => {
    const from = shown;
    if (items.length < shown + STEP && offset < total) take(await listNews({ ...filter, offset }));
    draw(shown + STEP);
    list.children[from]?.focus({ preventScroll: true });
  }, { variant: 'button--plain' }));
  take(first);
  draw(Math.max(STEP, items.findIndex((item) => item.id === wanted) + 1));
  return [list, more];
}

async function choose(kind, button) {
  for (const other of button.parentElement.children) other.setAttribute('aria-pressed', String(other === button));
  button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const mine = ticket += 1;
  try {
    const page = await listNews({ kind });
    if (mine === ticket) body.replaceChildren(...(page.total === 0 ? [note(kind ? 'Chưa có tin loại này.' : 'Chưa có tin nào.')] : newsList({ kind }, page)));
  } catch {
    if (mine === ticket) body.replaceChildren(failed(() => choose(kind, button)));
  }
}

function oldNews() {
  const place = el('div', {});
  const load = () => listNews({ old: true }).then((page) => place.replaceChildren(...newsList({ old: true }, page, { hasLead: false }))).catch(() => place.replaceChildren(failed(load)));
  return el('details', { class: 'news-feed__old', ontoggle: (event) => { if (event.target.open && !place.firstChild) load(); } }, el('summary', {}, el('h2', {}, 'Tin cũ')), place);
}

async function load() {
  try {
    const page = isConfigured ? await listNews() : { items: [], total: 0, has_old: false };
    const wanted = new URLSearchParams(location.search).get('tin');
    const tabs = el('div', { class: 'tabs news-feed__tabs', role: 'group', 'aria-label': 'Lọc theo loại tin' }, [[null, 'Tất cả'], ...Object.entries(NEWS_KINDS)].map(([kind, label]) => el('button', { type: 'button', 'aria-pressed': String(kind === null), onclick: (event) => choose(kind, event.currentTarget) }, label)));
    body.replaceChildren(...(page.total === 0 ? [note('Chưa có tin nào. Bạn quay lại sau nhé.')] : newsList({}, page, { wanted })));
    feed.replaceChildren(...[page.total > 0 ? tabs : null, body, page.has_old ? oldNews() : null].filter(Boolean));
    const target = wanted && [...body.querySelectorAll('[data-news]')].find((card) => card.dataset.news === wanted);
    if (target) { target.scrollIntoView({ block: 'start', behavior: 'instant' }); target.focus({ preventScroll: true }); }
  } catch {
    body.replaceChildren(failed(load));
  }
}

feed.replaceChildren(body);
await Promise.all([examDay(drawMilestones), load(), mountLayout()]);
