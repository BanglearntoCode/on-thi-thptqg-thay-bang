/** Trang khóa học: khoa-hoc.html?khoa=<mã khóa>. Khóa chuyên đề hiện danh sách chuyên đề, khóa luyện đề hiện danh sách đề. */
import { el, siteUrl } from '../components/dom.js';
import { examRow } from '../components/exam-row.js';
import { alertBox, badge, breadcrumb, emptyState, linkButton, lockedBadge, progress } from '../components/ui.js';
import { getCourse, listExams } from '../repositories/learning-repository.js';
import { getCourses, getSubject, getSubjectPath } from '../services/subject-service.js';
import { tidyTitle } from '../services/format.js';
import { courseHomePath, coursePath, learningPath, modulePath, topicPracticePath } from '../services/navigation.js';
import { params, runPage, section, setTitle } from './shell.js';

const PAGE_SIZE = 20;
const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

const accessNote = (course) => (!course.is_open ? alertBox('Khóa học chưa mở. Bạn xem trước được danh sách, nội dung sẽ mở khi thầy duyệt xong.')
  : course.has_access || course.modules.some((module) => module.has_access) ? null
    : el('div', { class: 'alert alert--warning' }, 'Tài khoản của bạn chưa được mở khóa này. Nếu có mã kích hoạt, bạn ', el('a', { href: siteUrl(learningPath) }, 'nhập mã ở Góc học tập'), '.'));

const practiceEntry = (course) => el('div', { class: 'entry' },
  el('div', {}, el('h2', {}, 'Luyện chuyên đề'), el('p', {}, 'Chọn chương, dạng bài, độ khó và số câu. Không giới hạn giờ.')), linkButton(topicPracticePath(course.code), 'Chọn chuyên đề'));

function topicList(course) {
  const list = el('ol', { class: 'module-grid' });
  const draw = (search) => {
    const matched = course.modules.filter((module) => fold(module.title).includes(fold(search.trim())));
    list.replaceChildren(...matched.map((module) => el('li', { class: 'module-card' },
      el('span', { class: 'module-card__number' }, module.position),
      el('div', { class: 'module-card__body' },
        el('h2', {}, el('a', { href: siteUrl(modulePath(module.code)) }, tidyTitle(module.title))),
        el('p', {}, `${module.lessons} bài lý thuyết${module.exams > 0 ? `, ${module.exams} bộ luyện tập` : ''}`),
        module.open_exams + module.open_lessons === 0 ? lockedBadge('Chưa mở') : !module.has_access ? lockedBadge('Chưa kích hoạt') : progress(module.done_exams, module.open_exams, 'bài đã làm')))));
    if (matched.length === 0) list.replaceChildren(el('li', { class: 'module-grid__empty' }, emptyState('Không có chuyên đề nào khớp', 'Bạn thử từ khóa ngắn hơn.')));
  };
  draw('');
  return [el('input', { class: 'search', type: 'search', placeholder: 'Tìm chuyên đề, ví dụ: luong giac', 'aria-label': 'Tìm chuyên đề', oninput: (event) => draw(event.target.value) }), list];
}

function examList(course) {
  const state = { module: course.modules.find((module) => module.code === params.get('nhom'))?.code ?? course.modules[0].code, search: params.get('tim') ?? '', progress: params.get('loc') ?? 'all' };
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
      const page = await listExams({ ...state, offset: shown, limit: PAGE_SIZE });
      if (mine !== request) return;
      if (reset) list.replaceChildren();
      list.append(...page.items.map(examRow));
      shown += page.items.length;
      status.textContent = page.total > 0 ? `Đang hiện ${shown} trong ${page.total} đề` : '';
      if (page.total === 0) list.replaceChildren(el('li', {}, emptyState('Không có đề nào khớp', 'Bạn đổi từ khóa hoặc bộ lọc nhé.')));
      more.hidden = shown >= page.total;
    } catch (error) {
      if (mine === request) status.replaceChildren(error.message, ' ', el('button', { type: 'button', class: 'link-button', onclick: () => load(reset) }, 'Thử lại'));
    }
  };
  const refresh = () => {
    history.replaceState(null, '', siteUrl(`${coursePath(course.code, state.module)}${state.search ? `&tim=${encodeURIComponent(state.search)}` : ''}${state.progress !== 'all' ? `&loc=${state.progress}` : ''}`));
    tabs.replaceChildren(...course.modules.map((module) => el('button', { type: 'button', 'aria-pressed': String(module.code === state.module),
      onclick: () => { state.module = module.code; refresh(); } }, `${tidyTitle(module.title)} (${module.exams})`)));
    load(true);
  };
  let timer;
  const filters = el('div', { class: 'filters' },
    el('input', { class: 'search', type: 'search', value: state.search, placeholder: 'Tìm tên trường, tỉnh, ví dụ: hai phong', 'aria-label': 'Tìm đề', oninput: (event) => {
      state.search = event.target.value;
      clearTimeout(timer);
      timer = setTimeout(refresh, 300);
    } }),
    el('select', { 'aria-label': 'Lọc theo tiến độ', onchange: (event) => { state.progress = event.target.value; refresh(); } },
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
    el('div', { class: 'page-head' }, el('h1', {}, course.title), course.is_open ? progress(done, open, 'bài đã làm') : badge('Chưa mở')),
    accessNote(course),
    course.has_practice ? practiceEntry(course) : null,
    ...(course.modules.length === 0 ? [emptyState('Khóa học chưa có nội dung', null, linkButton('index.html', 'Về trang chủ'))] : course.kind === 'exam' ? examList(course) : topicList(course)))];
});
