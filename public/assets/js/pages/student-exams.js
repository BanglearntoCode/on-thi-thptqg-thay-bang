/** Mục Luyện đề của học sinh: chọn môn rồi thấy ngay danh sách đề, lọc theo chưa làm, đang dở, đã làm. */
import { el, siteUrl } from '../components/dom.js';
import { subjectIcon } from '../components/subject-card.js';
import { alertBox, emptyState } from '../components/ui.js';
import { getCourse } from '../repositories/learning-repository.js';
import { listReadingExams } from '../repositories/reading-repository.js';
import { getCourses, getSubjectPath } from '../services/subject-service.js';
import { courseExamList, courseNote } from './course-exam-list.js';
import { lockedState } from './course-gate.js';
import { readingExamList } from './reading-exam-list.js';
import { setQuery } from './shell.js';

const FILTERS = { tim: '', tinh: '', loc: '', nhom: '', hien: '' };

async function examsOf(subject, home) {
  const entry = home.find((item) => item.subject === subject.code && item.kind === 'exam');
  if (!entry || entry.state === 'preparing') return [emptyState('Đề môn này đang được chuẩn bị', 'Bạn chọn môn khác, hoặc xem cấu trúc đề thi của môn.', el('a', { class: 'button button--plain', href: siteUrl(getSubjectPath(subject.code)) }, 'Xem cấu trúc đề'))];
  if (entry.engine === 'reading') {
    const exams = await listReadingExams(subject.examBank);
    if (exams.length > 0) return readingExamList(exams, subject.code);
    return [lockedState((await getCourses(subject.code)).find((item) => item.engine === 'reading' && item.kind === 'exam'), subject.code)];
  }
  const course = await getCourse(entry.course);
  return course.modules.length === 0 ? [emptyState('Chưa có đề nào', 'Bạn quay lại sau nhé.')] : [courseNote(course), ...courseExamList(course)];
}

export function studentExams({ mine, others, home }) {
  const all = [...mine, ...others];
  const picker = el('div', { class: 'subject-picker', role: 'group', 'aria-label': 'Chọn môn' });
  const panel = el('div', { class: 'exam-panel', 'aria-live': 'polite' });
  let current = all.find((subject) => subject.code === new URLSearchParams(location.search).get('mon')) ?? mine[0];
  let isOpen = others.includes(current);
  let request = 0;
  const draw = async () => {
    const mineRequest = ++request;
    const shown = isOpen ? all : mine;
    picker.replaceChildren(...[...shown.map((subject) => el('button', { type: 'button', 'data-subject': subject.code, 'aria-pressed': String(subject === current), onclick: () => { current = subject; setQuery({ ...FILTERS, mon: subject.code }); draw(); picker.querySelector('[aria-pressed=true]').focus(); } }, subjectIcon(subject), subject.name)),
      others.length > 0 && !isOpen ? el('button', { type: 'button', class: 'subject-picker__more', onclick: () => { isOpen = true; draw(); } }, 'Xem tất cả môn') : null].filter(Boolean));
    panel.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải đề…'));
    try {
      const content = await examsOf(current, home);
      if (mineRequest === request) panel.replaceChildren(...content.filter(Boolean));
    } catch (error) {
      if (error.status === undefined) console.error(error);
      if (mineRequest === request) panel.replaceChildren(alertBox(error.message, 'error'), el('button', { type: 'button', class: 'button', onclick: draw }, 'Thử lại'));
    }
  };
  draw();
  return [el('h1', {}, 'Luyện đề'), picker, panel];
}
