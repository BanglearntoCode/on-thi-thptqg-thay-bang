/** Trang khóa học: khoa-hoc.html?khoa=<mã khóa>. Khóa chuyên đề hiện danh sách chuyên đề, khóa luyện đề hiện danh sách đề. */
import { el, siteUrl } from '../components/dom.js';
import { examRow } from '../components/exam-row.js';
import { alertBox, badge, breadcrumb, emptyState, linkButton, lockedBadge, progress } from '../components/ui.js';
import { getCourse, listExams } from '../repositories/learning-repository.js';
import { getCourses, getSubject, getSubjectPath } from '../services/subject-service.js';
import { tidyTitle } from '../services/format.js';
import { codePath } from '../services/access-service.js';
import { courseHomePath, coursePath, modulePath, topicPracticePath } from '../services/navigation.js';
import { params, runPage, section, setQuery, setTitle } from './shell.js';

const PAGE_SIZE = 20;
const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

const courseNote = (course) => {
  if (!course.is_open) return alertBox('Khóa học đang được chuẩn bị. Bạn xem trước được danh sách.');
  if (course.has_access) return null;
  const granted = course.modules.filter((module) => module.has_access).length;
  if (granted > 0) return alertBox(`Bạn được học ${granted}/${course.modules.length} ${course.kind === 'exam' ? 'nhóm đề' : 'chuyên đề'}. Mục có ổ khóa cần thêm mã học.`);
  return el('div', { class: 'alert alert--warning' }, 'Tài khoản của bạn chưa được mở khóa này. ', el('a', { href: siteUrl(codePath) }, 'Nhập mã học'));
};

const practiceEntry = (course) => el('div', { class: 'entry' },
  el('div', {}, el('h2', {}, 'Luyện theo chuyên đề'), el('p', {}, 'Chọn chuyên đề, dạng bài, độ khó và số câu. Không giới hạn giờ.')), linkButton(topicPracticePath(course.code), 'Chọn chuyên đề'));

function topicList(course) {
  const list = el('ol', { class: 'module-grid' });
  const draw = (search) => {
    const matched = course.modules.filter((module) => fold(module.title).includes(fold(search.trim())));
    list.replaceChildren(...matched.map((module) => el('li', { class: 'module-card' },
      el('span', { class: 'module-card__number' }, module.position),
      el('div', { class: 'module-card__body' },
        el('h2', {}, el('a', { href: siteUrl(modulePath(module.code)) }, tidyTitle(module.title))),
        el('p', {}, `${module.lessons} bài lý thuyết${module.exams > 0 ? `, ${module.exams} bộ luyện tập` : ''}`),
        module.open_exams + module.open_lessons === 0 ? lockedBadge('Đang chuẩn bị') : !module.has_access ? lockedBadge('Cần mã học') : progress(module.done_exams, module.open_exams, 'bài đã làm')))));
    if (matched.length === 0) list.replaceChildren(el('li', { class: 'module-grid__empty' }, emptyState('Không có chuyên đề nào khớp', 'Bạn thử từ khóa ngắn hơn.')));
  };
  draw('');
  return [el('input', { class: 'search', type: 'search', placeholder: 'Tìm chuyên đề, ví dụ: luong giac', 'aria-label': 'Tìm chuyên đề', oninput: (event) => draw(event.target.value) }), list];
}

function examList(course) {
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
      list.append(...page.items.map(examRow));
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

await runPage(async () => {
  const course = await getCourse(params.get('khoa'));
  const subject = await getSubject(course.subject);
  // Khóa ở bộ câu hỏi thpt_* có trang riêng. Địa chỉ cũ của khóa vẫn phải tới được đề.
  const own = course.modules.length === 0 ? (await getCourses(course.subject)).find((item) => item.code === course.code && item.engine === 'reading') : null;
  if (own) {
    location.replace(siteUrl(courseHomePath(own, course.subject)));
    return [];
  }
  setTitle(course.title);
  const done = course.modules.reduce((sum, module) => sum + module.done_exams, 0);
  const open = course.modules.reduce((sum, module) => sum + module.open_exams, 0);
  return [section(
    breadcrumb([['Trang chủ', 'index.html'], [subject.name, getSubjectPath(subject.code)], [course.title]]),
    el('div', { class: 'page-head' }, el('h1', {}, course.title), course.is_open ? progress(done, open, 'bài đã làm') : badge('Đang chuẩn bị')),
    courseNote(course),
    course.has_practice ? practiceEntry(course) : null,
    ...(course.modules.length === 0 ? [emptyState('Khóa học chưa có nội dung', null, linkButton('index.html', 'Về trang chủ'))] : course.kind === 'exam' ? examList(course) : topicList(course)))];
});
