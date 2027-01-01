/** Danh sách đề của một khóa luyện đề ở ngân hàng chung, dùng ở trang khóa học và mục Luyện đề của học sinh. */
import { el, siteUrl } from '../components/dom.js';
import { examRow } from '../components/exam-row.js';
import { alertBox, emptyState } from '../components/ui.js';
import { listExams } from '../repositories/learning-repository.js';
import { codePath } from '../services/access-service.js';
import { tidyTitle } from '../services/format.js';
import { setQuery } from './shell.js';

const PAGE_SIZE = 20;

export const courseNote = (course) => {
  if (!course.is_open) return alertBox('Khóa học đang được chuẩn bị. Bạn xem trước được danh sách.');
  if (course.has_access) return null;
  const granted = course.modules.filter((module) => module.has_access).length;
  if (granted > 0) return alertBox(`Bạn được học ${granted}/${course.modules.length} ${course.kind === 'exam' ? 'nhóm đề' : 'chuyên đề'}. Mục có ổ khóa cần thêm mã học.`);
  return el('div', { class: 'alert alert--warning' }, 'Tài khoản của bạn chưa được mở khóa này. ', el('a', { href: siteUrl(codePath) }, 'Nhập mã học'));
};

export function courseExamList(course) {
  const params = new URLSearchParams(location.search);
  const state = { module: course.modules.find((module) => module.code === params.get('nhom'))?.code ?? course.modules[0].code, search: params.get('tim') ?? '', progress: params.get('loc') ?? 'all' };
  let wanted = Math.min(Math.max(Number(params.get('hien')) || 0, PAGE_SIZE), 100); // quay lại trang thì hiện đủ số đề đã xem
  const list = el('ul', { class: 'row-list' });
  const status = el('p', { class: 'hint', role: 'status' });
  const more = el('button', { type: 'button', class: 'button button--plain', hidden: true, onclick: () => load(false) }, 'Xem thêm đề');
  const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Nhóm đề' });
  let request = 0;
  let shown = 0;

  const load = async (reset) => {
    const mine = ++request; // kết quả của lần tìm cũ về sau thì bỏ
    if (reset) shown = 0;
    status.textContent = 'Đang tải…';
    try {
      const page = await listExams({ ...state, offset: shown, limit: reset ? wanted : PAGE_SIZE });
      if (mine !== request) return;
      if (reset) list.replaceChildren();
      list.append(...page.items.map((exam) => examRow(exam, { withTag: true })));
      shown += page.items.length;
      status.textContent = page.total > 0 ? `Đang hiện ${shown} trong ${page.total} đề` : '';
      if (page.total === 0) list.replaceChildren(el('li', {}, emptyState('Không có đề nào khớp', 'Bạn đổi từ khóa hoặc bộ lọc nhé.')));
      more.hidden = shown >= page.total;
      wanted = Math.max(shown, PAGE_SIZE);
      remember();
    } catch (error) {
      if (mine === request) status.replaceChildren(error.message, ' ', el('button', { type: 'button', class: 'link-button', onclick: () => load(reset) }, 'Thử lại'));
    }
  };
  const remember = () => setQuery({ nhom: state.module, tim: state.search, loc: state.progress === 'all' ? '' : state.progress, hien: wanted > PAGE_SIZE ? wanted : '' });
  const refresh = () => {
    remember();
    tabs.replaceChildren(...course.modules.map((module) => el('button', { type: 'button', 'aria-pressed': String(module.code === state.module),
      onclick: () => { state.module = module.code; wanted = PAGE_SIZE; refresh(); } }, `${tidyTitle(module.title)} (${module.exams})`)));
    load(true);
  };
  let timer;
  const filters = el('div', { class: 'filters' },
    el('input', { class: 'search', type: 'search', value: state.search, placeholder: 'Tìm tên trường, tỉnh, ví dụ: hai phong', 'aria-label': 'Tìm đề', oninput: (event) => {
      state.search = event.target.value;
      clearTimeout(timer);
      wanted = PAGE_SIZE;
      timer = setTimeout(refresh, 300);
    } }),
    el('select', { 'aria-label': 'Lọc theo tiến độ', onchange: (event) => { state.progress = event.target.value; wanted = PAGE_SIZE; refresh(); } },
      [['all', 'Tất cả đề'], ['new', 'Chưa làm'], ['doing', 'Đang làm dở'], ['done', 'Đã làm']].map(([value, label]) => el('option', { value, selected: value === state.progress }, label))));
  refresh();
  return [tabs, filters, status, list, more];
}
