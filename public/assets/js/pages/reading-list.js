/** Danh sách đề của một môn: de-thi.html?mon=<mã môn> */
import { SITE } from '../config/site.js';
import { el, siteUrl } from '../components/dom.js';
import { contactBox } from '../components/contact.js';
import { alertBox, breadcrumb, linkButton } from '../components/ui.js';
import { listReadingExams } from '../repositories/reading-repository.js';
import { readingListPath, readingPracticePath } from '../services/navigation.js';
import { getCourses, getExamSubject, getSubjectPath } from '../services/subject-service.js';
import { adminNote, lockedState } from './course-gate.js';
import { readingExamList, readingExamRow } from './reading-exam-list.js';
import { params, runPage, section, setTitle } from './shell.js';

/** Chỉ hiện đề miễn phí, cho người mới đăng nhập chưa có mã học. */
function freeOnly(exam, subject, hasMore) {
  return [alertBox('Đề này miễn phí. Bạn chỉ cần đăng nhập, không cần mã học.', 'success'), el('ul', { class: 'row-list' }, readingExamRow(exam, 'h2', subject.code)),
    hasMore ? el('p', {}, el('a', { href: siteUrl(readingListPath(subject.code)) }, 'Xem tất cả đề bạn được làm')) : contactBox(`Muốn làm các đề khác, bạn hỏi ${SITE.teacher} để nhận mã học`)];
}

await runPage(async () => {
  const subject = await getExamSubject(params.get('mon'));
  const [exams, courses] = await Promise.all([listReadingExams(subject.examBank), getCourses(subject.code)]);
  const course = courses.find((item) => item.engine === 'reading' && item.kind === 'exam');
  const title = course?.title ?? 'Luyện đề thi thử';
  setTitle(title);
  const free = params.get('mien_phi') ? exams.find((exam) => exam.is_free) : null;
  const note = await adminNote(course, subject);
  return [section(
    breadcrumb([['Trang chủ', 'index.html'], [subject.name, getSubjectPath(subject.code)], [title]]),
    el('div', { class: 'page-head' }, el('h1', {}, title), exams.length > 0 ? linkButton(readingPracticePath(subject.code), 'Luyện tập và tiến bộ', 'button--plain') : null),
    note,
    ...(free && !note ? freeOnly(free, subject, exams.length > 1) : exams.length > 0 ? readingExamList(exams, subject.code)
      : note ? []
      : [lockedState(course, subject.code)]))];
});
