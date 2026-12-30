/** Mục Tin tuyển sinh của quản trị: soạn, xem trước, đăng, gỡ, ghim, nhắc kiểm tra lại. */
import { el } from '../components/dom.js';
import { newsCard } from '../components/news-card.js';
import { actionButton, alertBox, badge, emptyState, field, selectBox } from '../components/ui.js';
import { changeNews, getNewsDesk, saveExamDay, saveNews } from '../repositories/admin-repository.js';
import { examDay } from '../services/exam-day.js';
import { CERTAINTY, NEWS_KINDS, NEWS_STATES, newsProblem, newsReminders, showDay } from '../services/news-service.js';

const FIELDS = ['title', 'summary', 'impact', 'kind', 'certainty', 'source_name', 'source_url', 'published_on', 'checked_on', 'show_until', 'replaced_by'];

function editor(desk, item, { onSaved, onCancel }) {
  const { today, items } = desk;
  const input = {
    title: el('input', { type: 'text', maxlength: 160, value: item?.title }),
    summary: el('textarea', { rows: 4, maxlength: 1200 }, item?.summary),
    impact: el('textarea', { rows: 2, maxlength: 400 }, item?.impact),
    kind: selectBox({}, Object.entries(NEWS_KINDS), item?.kind ?? 'rules'),
    certainty: selectBox({}, Object.entries(CERTAINTY).map(([key, { label }]) => [key, label]), item?.certainty ?? 'press'),
    source_name: el('input', { type: 'text', maxlength: 160, value: item?.source_name }),
    source_url: el('input', { type: 'url', maxlength: 1000, placeholder: 'https://', value: item?.source_url }),
    published_on: el('input', { type: 'date', max: today, value: item?.published_on ?? today }),
    checked_on: el('input', { type: 'date', max: today, value: item?.checked_on ?? today }),
    show_until: el('input', { type: 'date', value: item?.show_until }),
    replaced_by: selectBox({}, [['', 'Không có'], ...items.filter((other) => other.id !== item?.id && other.status !== 'withdrawn').map((other) => [other.id, `${other.title} (${NEWS_STATES[other.status].toLowerCase()})`])], item?.replaced_by ?? ''),
  };
  const read = () => Object.fromEntries(FIELDS.map((name) => [name, ['show_until', 'replaced_by'].includes(name) ? input[name].value || null : input[name].value]));
  const preview = el('div', { class: 'news-preview' });
  const draw = () => {
    const item = { ...read(), id: 'xem-truoc', pinned: false, title: input.title.value || 'Tiêu đề', replaced_by: null };
    preview.replaceChildren(...[['Khi đứng đầu trang', { isLead: true }], ['Khi nằm trong danh sách', {}]].map(([label, shape]) => el('div', {}, el('p', { class: 'hint' }, label), el('div', { class: 'news-feed' }, newsCard(item, { ...shape, level: 'h4', canShare: false })))));
  };
  draw();
  const save = async () => {
    const news = read();
    const problem = newsProblem(news, today);
    if (problem) throw new Error(problem);
    await saveNews(item?.id ?? null, news);
    await onSaved();
  };
  return el('section', { class: 'panel', oninput: draw, onchange: draw }, el('h2', {}, item ? 'Sửa tin' : 'Soạn tin mới'),
    item?.status === 'published' ? alertBox('Tin này đang hiện ở trang tin. Lưu là học sinh thấy bản mới ngay.') : null,
    el('div', { class: 'news-editor' }, el('div', { class: 'form' },
      field('Tiêu đề', input.title, 'Viết lại bằng lời của thầy, không chép tiêu đề báo.'), field('Tóm tắt', input.summary, 'Từ 2 đến 4 câu.'), field('Bạn cần làm gì', input.impact, 'Một câu cho học sinh.'),
      field('Loại tin', input.kind), field('Mức chắc chắn', input.certainty), field('Tên nguồn', input.source_name), field('Liên kết nguồn', input.source_url, 'Ưu tiên văn bản của Bộ hoặc trang của trường.'),
      field('Ngày nguồn công bố', input.published_on), field('Ngày kiểm tra gần nhất', input.checked_on), field('Hiện đến hết ngày', input.show_until, 'Để trống nếu tin không hết hạn. Quá ngày này tin tự vào mục Tin cũ.'),
      field('Đã được thay bằng tin', input.replaced_by, 'Khi tin kia đã đăng, tin này vào mục Tin cũ và dẫn sang tin kia.')),
    el('div', {}, el('h3', {}, 'Xem trước'), preview)),
    el('div', { class: 'intro__actions' }, actionButton(item ? 'Lưu tin' : 'Lưu bản nháp', save), el('button', { type: 'button', class: 'button button--plain', onclick: onCancel }, 'Đóng')));
}

function newsRow(item, { edit, change }) {
  const act = (label, value, confirm, variant = 'button--small button--plain') => actionButton(label, () => change(item.id, value), { variant, confirm });
  return el('li', { class: 'unit', 'data-news': item.id }, el('div', { class: 'unit__body' },
    el('p', {}, badge(NEWS_STATES[item.status], item.status === 'published' ? 'active' : ''), ' ', item.pinned ? badge('Đang ghim', 'locked') : null, ' ', el('span', { class: 'hint' }, `${NEWS_KINDS[item.kind]}, ${CERTAINTY[item.certainty].label.toLowerCase()}, kiểm tra ngày ${showDay(item.checked_on)}${item.show_until ? `, hiện đến ${showDay(item.show_until)}` : ''}`)),
    el('details', {}, el('summary', {}, el('b', {}, item.title)), el('div', { class: 'news-feed' }, newsCard({ ...item, replaced_by: null }, { level: 'h3', isOpen: true, canShare: false }))),
    el('div', { class: 'intro__actions' },
      item.status !== 'published' ? act('Đăng tin', { status: 'published' }, { title: 'Đăng tin này?', body: `"${item.title}" sẽ hiện ở trang tin cho mọi người.` }, 'button--small') : null,
      el('button', { type: 'button', class: 'button button--small button--plain', onclick: () => edit(item) }, 'Sửa'),
      item.status === 'published' ? act(item.pinned ? 'Bỏ ghim' : 'Ghim', { pinned: !item.pinned }) : null,
      item.status === 'published' ? act('Đã kiểm tra lại nguồn', { checked: true }) : null,
      item.status === 'published' ? act('Gỡ tin', { status: 'withdrawn' }, { title: 'Gỡ tin này?', body: 'Tin không còn hiện ở trang tin. Bạn đăng lại được bất cứ lúc nào.' }) : null)));
}

/** Ngày thi tốt nghiệp: một chỗ sửa cho số ngày đếm ngược, mốc sắp tới và mọi lộ trình. */
function examDayForm(day) {
  const date = el('input', { type: 'date', required: true, value: day?.date });
  const end = el('input', { type: 'date', required: true, value: day?.end });
  const source = el('input', { type: 'url', required: true, maxlength: 1000, placeholder: 'https://', value: day?.source });
  const certainty = selectBox({}, [['false', 'Dự kiến'], ['true', 'Chính thức']], String(day?.is_official ?? false));
  const message = el('div', { 'aria-live': 'polite' });
  return el('details', { class: 'panel', id: 'ngay-thi' }, el('summary', {}, el('h2', {}, 'Ngày thi tốt nghiệp'), day ? ` ${showDay(day.date)}, ${day.is_official ? 'chính thức' : 'dự kiến'}` : ' chưa đọc được'),
    el('p', { class: 'hint' }, 'Đổi ở đây thì số ngày đếm ngược và lộ trình của mọi học sinh tự tính lại.'),
    el('div', { class: 'goal-fields' }, field('Ngày thi đầu', date), field('Ngày thi cuối', end), field('Mức chắc chắn', certainty)), field('Liên kết nguồn', source), message,
    actionButton('Lưu ngày thi', async () => {
      const saved = await saveExamDay({ date: date.value || null, end: end.value || null, isOfficial: certainty.value === 'true', source: source.value.trim() });
      message.replaceChildren(alertBox(`Đã lưu: ${showDay(saved.date)}, ${saved.is_official ? 'chính thức' : 'dự kiến'}.`, 'success'));
    }));
}

export const newsTab = async (reload) => {
  const [desk, day] = await Promise.all([getNewsDesk(), examDay()]);
  const place = el('div', {});
  const close = () => place.replaceChildren();
  const edit = (item) => { place.replaceChildren(editor(desk, item, { onSaved: reload, onCancel: close })); place.scrollIntoView(); place.querySelector('input').focus({ preventScroll: true }); };
  const change = async (id, value) => { await changeNews(id, value); await reload(); };
  return [examDayForm(day), el('p', { class: 'hint' }, 'Chỉ tin đã đăng mới hiện ở trang tin. Ghim được tối đa 2 tin.'), ...newsReminders(desk).map((text) => alertBox(text)),
    el('button', { type: 'button', class: 'button button--plain', onclick: () => edit(null) }, 'Soạn tin mới'), place,
    desk.items.length === 0 ? emptyState('Chưa có tin nào') : el('ul', { class: 'units' }, desk.items.map((item) => newsRow(item, { edit, change })))];
};
