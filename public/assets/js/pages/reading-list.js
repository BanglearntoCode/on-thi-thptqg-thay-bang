/** Danh sách đề của một môn: de-thi.html?mon=<mã môn> */
import { el, siteUrl } from '../components/dom.js';
import { askConfirm, badge, breadcrumb, emptyState, linkButton, selectBox } from '../components/ui.js';
import { listReadingExams } from '../repositories/reading-repository.js';
import { formatNumber } from '../services/format.js';
import { readingAttemptPath, readingPracticePath } from '../services/navigation.js';
import { startExam } from '../services/reading-service.js';
import { getCourses, getExamSubject, getSubjectPath } from '../services/subject-service.js';
import { adminNote, lockedState } from './course-gate.js';
import { params, runPage, section, setTitle } from './shell.js';

const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
/** Nhóm đề của môn có nhiều bộ. Môn khác hiện một danh sách. */
const COLLECTIONS = [['truong', 'Đề các trường, các sở'], ['chuan', 'Đề ôn chuẩn cấu trúc 2026']];
const PROGRESS = { new: (exam) => exam.attempts === 0 && !exam.open_attempt, doing: (exam) => Boolean(exam.open_attempt), done: (exam) => exam.attempts > 0 };

function examRow(exam, heading) {
  const message = el('span', { class: 'action__error', role: 'alert' });
  const begin = async (event) => {
    const button = event.currentTarget;
    if (!(await askConfirm({ title: exam.title, accept: 'Bắt đầu làm bài', body: el('ul', { class: 'rules' },
      el('li', {}, `${exam.question_count} câu trong ${exam.duration_minutes} phút. Đồng hồ chạy ngay khi em bắt đầu.`),
      el('li', {}, 'Đóng trang thì đồng hồ vẫn chạy. Hết giờ, bài tự nộp với các câu đã lưu.'),
      el('li', {}, `Mỗi lần chọn, câu trả lời được lưu ngay. ${exam.has_full_key ? 'Đáp án và lời giải mở sau khi nộp.' : 'Đề này chưa đủ đáp án, nên em nộp bài trước, điểm có sau khi thầy nhập đáp án.'}`)) }))) return;
    button.disabled = true;
    message.textContent = '';
    try {
      location.assign(siteUrl(readingAttemptPath(await startExam(exam.id))));
    } catch (error) {
      message.textContent = error.message;
      button.disabled = false;
    }
  };
  return el('li', { class: 'row' },
    el('div', { class: 'row__body' }, el(heading, { class: 'row__title' }, exam.title),
      el('p', {}, `${exam.province ? `${exam.province}, ` : ''}${exam.question_count} câu, ${exam.duration_minutes} phút${exam.attempts > 0 ? `, đã làm ${exam.attempts} lượt` : ''}`)),
    exam.status === 'draft' ? badge('Bản nháp') : null,
    exam.pending > 0 ? badge('Bài đã nộp, chờ điểm', 'doing') : !exam.has_full_key ? badge('Chấm sau khi có đáp án') : null,
    exam.best_score !== null ? badge(`Cao nhất ${formatNumber(exam.best_score)}`, 'active') : null,
    exam.open_attempt ? linkButton(readingAttemptPath(exam.open_attempt), 'Làm tiếp', 'button--small')
      : el('button', { type: 'button', class: 'button button--small', 'aria-label': `Làm bài ${exam.title}`, onclick: begin }, exam.attempts > 0 ? 'Làm lại' : 'Làm bài'), message);
}

function examList(exams) {
  const list = el('div', {});
  const status = el('p', { class: 'hint', role: 'status' });
  const filter = { search: '', province: '', progress: '' };
  const draw = () => {
    const words = fold(filter.search).split(/\s+/).filter(Boolean);
    const found = exams.filter((exam) => {
      const text = fold(`${exam.title} ${exam.school} ${exam.province}`);
      return words.every((word) => text.includes(word)) && (!filter.province || exam.province === filter.province) && (!filter.progress || PROGRESS[filter.progress](exam));
    });
    status.textContent = `${found.length} trong ${exams.length} đề`;
    const rows = (items, heading) => el('ul', { class: 'row-list' }, items.map((exam) => examRow(exam, heading)));
    const groups = COLLECTIONS.map(([key, name]) => [name, found.filter((exam) => exam.collection === key)]).filter(([, items]) => items.length > 0);
    list.replaceChildren(...(found.length === 0 ? [emptyState('Không có đề nào khớp', 'Em đổi từ khóa hoặc bộ lọc nhé.')]
      : groups.length > 0 ? groups.map(([name, items]) => el('section', { class: 'exam-group' }, el('h2', {}, `${name} (${items.length})`), rows(items, 'h3'))) : [rows(found, 'h2')]));
  };
  const set = (key) => (event) => { filter[key] = event.target.value; draw(); };
  const provinces = [...new Set(exams.map((exam) => exam.province).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  const credits = [...new Set(exams.map((exam) => exam.credit).filter(Boolean))];
  draw();
  return [credits.length > 0 ? el('p', { class: 'hint' }, `Tác giả tài liệu: ${credits.join(', ')}`) : '', el('div', { class: 'filters' },
    el('input', { class: 'search', type: 'search', placeholder: 'Tìm tên trường, ví dụ: ha tinh', 'aria-label': 'Tìm đề', oninput: set('search') }),
    provinces.length === 0 ? null : selectBox({ 'aria-label': 'Lọc theo tỉnh', onchange: set('province') }, [['', 'Mọi tỉnh, thành'], ...provinces.map((name) => [name, name])]),
    selectBox({ 'aria-label': 'Lọc theo tiến độ', onchange: set('progress') }, [['', 'Tất cả đề'], ['new', 'Chưa làm'], ['doing', 'Đang làm dở'], ['done', 'Đã làm']])), status, list];
}

await runPage(async () => {
  const subject = await getExamSubject(params.get('mon'));
  const [exams, courses] = await Promise.all([listReadingExams(subject.examBank), getCourses(subject.code)]);
  const course = courses.find((item) => item.engine === 'reading' && item.kind === 'exam');
  const title = course?.title ?? 'Luyện đề thi thử';
  setTitle(title);
  const note = await adminNote(course, subject);
  return [section(
    breadcrumb([['Trang chủ', 'index.html'], [subject.name, getSubjectPath(subject.code)], [title]]),
    el('div', { class: 'page-head' }, el('h1', {}, title), exams.length > 0 ? linkButton(readingPracticePath(subject.code), 'Luyện tập và tiến bộ', 'button--plain') : null),
    note,
    ...(exams.length > 0 ? examList(exams)
      : note ? []
      : [lockedState(course)]))];
});
