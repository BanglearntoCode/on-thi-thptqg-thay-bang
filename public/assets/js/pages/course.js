/** Trang khóa học: khoa-hoc.html?khoa=<mã khóa>. Khóa chuyên đề hiện danh sách chuyên đề, khóa luyện đề hiện danh sách đề. */
import { el, siteUrl } from '../components/dom.js';
import { alertBox, badge, breadcrumb, emptyState, linkButton, lockedBadge, progress } from '../components/ui.js';
import { getCourse } from '../repositories/learning-repository.js';
import { getCourses, getSubject, getSubjectPath } from '../services/subject-service.js';
import { tidyTitle } from '../services/format.js';
import { courseHomePath, coursePath, modulePath, topicPracticePath } from '../services/navigation.js';
import { courseExamList, courseNote } from './course-exam-list.js';
import { params, runPage, section, setTitle } from './shell.js';

const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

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
    ...(course.modules.length === 0 ? [emptyState('Khóa học chưa có nội dung', null, linkButton('index.html', 'Về trang chủ'))] : course.kind === 'exam' ? courseExamList(course) : topicList(course)))];
});
