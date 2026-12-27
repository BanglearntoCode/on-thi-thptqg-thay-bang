/** Danh sách đề đọc hiểu: de-anh.html */
import { el, siteUrl } from '../components/dom.js';
import { alertBox, askConfirm, badge, breadcrumb, emptyState, linkButton, selectBox } from '../components/ui.js';
import { getTwoFactorState } from '../repositories/auth-repository.js';
import { getMyLearning } from '../repositories/learning-repository.js';
import { listReadingExams } from '../repositories/reading-repository.js';
import { formatNumber } from '../services/format.js';
import { adminReadingPath, learningPath, readingAttemptPath, readingPracticePath } from '../services/navigation.js';
import { startExam } from '../services/reading-service.js';
import { getCourses, getReadingSubject, getSubjectPath } from '../services/subject-service.js';
import { runPage, section, setTitle } from './shell.js';

const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const PROGRESS = { new: (exam) => exam.attempts === 0 && !exam.open_attempt, doing: (exam) => Boolean(exam.open_attempt), done: (exam) => exam.attempts > 0 };

function examRow(exam) {
  const message = el('span', { class: 'action__error', role: 'alert' });
  const begin = async (event) => {
    const button = event.currentTarget;
    if (!(await askConfirm({ title: exam.title, accept: 'Bắt đầu làm bài', body: el('ul', { class: 'rules' },
      el('li', {}, `${exam.question_count} câu trong ${exam.duration_minutes} phút. Đồng hồ chạy ngay khi em bắt đầu.`),
      el('li', {}, 'Đóng trang thì đồng hồ vẫn chạy. Hết giờ, bài tự nộp với các câu đã lưu.'),
      el('li', {}, 'Mỗi lần chọn, câu trả lời được lưu ngay. Đáp án và lời giải mở sau khi nộp.')) }))) return;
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
    el('div', { class: 'row__body' }, el('h2', { class: 'row__title' }, exam.title),
      el('p', {}, `${exam.province ? `${exam.province}, ` : ''}${exam.question_count} câu, ${exam.duration_minutes} phút${exam.attempts > 0 ? `, đã làm ${exam.attempts} lượt` : ''}`)),
    exam.status === 'draft' ? badge('Bản nháp') : null,
    exam.best_score !== null ? badge(`Cao nhất ${formatNumber(exam.best_score)}`, 'active') : null,
    exam.open_attempt ? linkButton(readingAttemptPath(exam.open_attempt), 'Làm tiếp', 'button--small')
      : el('button', { type: 'button', class: 'button button--small', 'aria-label': `Làm bài ${exam.title}`, onclick: begin }, exam.attempts > 0 ? 'Làm lại' : 'Làm bài'), message);
}

function examList(exams) {
  const list = el('ul', { class: 'row-list' });
  const status = el('p', { class: 'hint', role: 'status' });
  const filter = { search: '', province: '', progress: '' };
  const draw = () => {
    const words = fold(filter.search).split(/\s+/).filter(Boolean);
    const found = exams.filter((exam) => {
      const text = fold(`${exam.title} ${exam.school} ${exam.province}`);
      return words.every((word) => text.includes(word)) && (!filter.province || exam.province === filter.province) && (!filter.progress || PROGRESS[filter.progress](exam));
    });
    status.textContent = `${found.length} trong ${exams.length} đề`;
    list.replaceChildren(...(found.length > 0 ? found.map(examRow) : [el('li', {}, emptyState('Không có đề nào khớp', 'Em đổi từ khóa hoặc bộ lọc nhé.'))]));
  };
  const set = (key) => (event) => { filter[key] = event.target.value; draw(); };
  const provinces = [...new Set(exams.map((exam) => exam.province).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  draw();
  return [el('div', { class: 'filters' },
    el('input', { class: 'search', type: 'search', placeholder: 'Tìm tên trường, ví dụ: ha tinh', 'aria-label': 'Tìm đề', oninput: set('search') }),
    selectBox({ 'aria-label': 'Lọc theo tỉnh', onchange: set('province') }, [['', 'Mọi tỉnh, thành'], ...provinces.map((name) => [name, name])]),
    selectBox({ 'aria-label': 'Lọc theo tiến độ', onchange: set('progress') }, [['', 'Tất cả đề'], ['new', 'Chưa làm'], ['doing', 'Đang làm dở'], ['done', 'Đã làm']])), status, list];
}

/** Quản trị xem được mọi đề, nhưng máy chủ chỉ công nhận sau khi nhập mã xác thực hai lớp. */
async function adminNote(course) {
  const { roles } = await getMyLearning();
  if (!roles?.includes('admin')) return null;
  if (await getTwoFactorState() !== 'ok') {
    return emptyState('Nhập mã xác thực để xem đề', 'Đây là tài khoản quản trị. Nhập mã 6 số của ứng dụng xác thực ở trang quản trị, rồi bấm "Làm thử đề".', linkButton(adminReadingPath(), 'Nhập mã 6 số'));
  }
  return alertBox(`Bạn đang xem bằng tài khoản quản trị. ${course?.is_open ? 'Học sinh cần được cấp quyền mới làm được các đề này.' : 'Khóa đang đóng với học sinh.'}`);
}

await runPage(async () => {
  const [exams, subject] = await Promise.all([listReadingExams(), getReadingSubject()]);
  const course = subject ? (await getCourses(subject.code)).find((item) => item.engine === 'reading') : null;
  const title = course?.title ?? 'Luyện đề thi thử';
  setTitle(title);
  const note = await adminNote(course);
  return [section(
    breadcrumb([['Trang chủ', 'index.html'], ...(subject ? [[subject.name, getSubjectPath(subject.code)]] : []), [title]]),
    el('div', { class: 'page-head' }, el('h1', {}, title), exams.length > 0 ? linkButton(readingPracticePath(), 'Luyện theo dạng và tiến bộ', 'button--plain') : null),
    note,
    ...(exams.length > 0 ? examList(exams)
      : note ? []
      : course && !course.is_open ? [alertBox('Khóa học đang đóng. Em quay lại sau nhé.')]
        : course && !course.has_access ? [emptyState('Tài khoản của em chưa được mở khóa này', 'Có mã kích hoạt thì em nhập ở Góc học tập, chưa có thì hỏi thầy.', linkButton(learningPath, 'Nhập mã kích hoạt'))]
          : [emptyState('Chưa có đề nào', 'Em quay lại sau nhé.')]))];
});
