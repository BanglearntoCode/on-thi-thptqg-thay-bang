/** Trang chuyên đề: chuyen-de.html?ma=<mã>#ly-thuyet | #luyen-tap */
import { el, icon, siteUrl } from '../components/dom.js';
import { examRow } from '../components/exam-row.js';
import { alertBox, badge, breadcrumb, emptyState, hashTabs, linkButton, lockedBadge, progress } from '../components/ui.js';
import { accessNote } from '../components/access-note.js';
import { getModule } from '../repositories/learning-repository.js';
import { attemptsText } from '../services/access-service.js';
import { tidyTitle } from '../services/format.js';
import { coursePath, lessonPath, topicPracticePath } from '../services/navigation.js';
import { getSubject, getSubjectPath } from '../services/subject-service.js';
import { params, runPage, section, setTitle } from './shell.js';

const lessonRow = (lesson, index) => el('li', { class: 'row' },
  el('span', { class: 'row__number' }, index + 1),
  el('div', { class: 'row__body' }, el('h3', {}, lesson.state === 'open' ? el('a', { href: siteUrl(lessonPath(lesson.code)) }, lesson.title) : lesson.title)),
  lesson.state === 'draft' ? lockedBadge('Đang chuẩn bị') : lesson.state === 'locked' ? lockedBadge('Cần mã học')
    : lesson.is_done ? el('span', { class: 'badge badge--active' }, icon('check', 'icon icon--tiny'), 'Đã học') : badge('Chưa học'));

/** Luyện ngẫu nhiên và số lượt của chuyên đề. Chưa có quyền hoặc hết lượt thì nói việc cần làm. */
function practiceBox({ practice, course, has_access: hasAccess }) {
  if (!practice) return null;
  if (!hasAccess || practice.access.access_reason !== 'ok') return accessNote(hasAccess ? practice.access : { access_reason: 'no_access' }, { subject: course.subject });
  return el('div', { class: 'entry' }, el('div', {}, el('h2', {}, 'Luyện câu ngẫu nhiên'), el('p', {}, attemptsText(practice.access, 'chuyên đề này, tính chung mọi bài luyện'))),
    linkButton(topicPracticePath(practice.course, practice.topic), 'Chọn bộ câu', 'button--plain'));
}

await runPage(async () => {
  const module = await getModule(params.get('ma'));
  const subject = await getSubject(module.course.subject);
  const title = tidyTitle(module.title);
  setTitle(title);
  // Chuyên đề không có bài luyện thì không hiện tab trống.
  const tabs = [module.lesson_list.length > 0 && ['ly-thuyet', `Lý thuyết (${module.lesson_list.length})`], module.exam_list.length > 0 && ['luyen-tap', `Luyện tập (${module.exam_list.length})`]].filter(Boolean);
  return [section(
    breadcrumb([['Trang chủ', 'index.html'], [subject.name, getSubjectPath(subject.code)], [module.course.title, coursePath(module.course.code)], [title]]),
    el('div', { class: 'page-head' }, el('h1', {}, title),
      el('div', { class: 'page-head__progress' }, progress(module.done_lessons, module.open_lessons, 'bài lý thuyết đã học'), module.exams > 0 ? progress(module.done_exams, module.open_exams, 'bài luyện đã làm') : null)),
    module.course.is_open ? practiceBox(module) : alertBox('Khóa học đang được chuẩn bị.'),
    ...(tabs.length === 0 ? [emptyState('Chuyên đề chưa có nội dung')] : hashTabs(tabs, (tab, panel) => panel.replaceChildren(
      tab === 'ly-thuyet' ? el('ol', { class: 'row-list' }, module.lesson_list.map(lessonRow)) : el('ul', { class: 'row-list' }, module.exam_list.map((exam) => examRow(exam)))))))];
}, { isStudy: true });
