/** Danh sách đề của môn ở bộ câu hỏi thpt_*, dùng ở trang đề thi và mục Luyện đề của học sinh. */
import { accessNote } from '../components/access-note.js';
import { el, siteUrl } from '../components/dom.js';
import { askConfirm, badge, emptyState, linkButton, lockedBadge, selectBox } from '../components/ui.js';
import { accessStatus, attemptsText } from '../services/access-service.js';
import { formatNumber } from '../services/format.js';
import { readingAttemptPath, readingPracticePath } from '../services/navigation.js';
import { startExam } from '../services/reading-service.js';
import { setQuery } from './shell.js';

const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
/** Nhóm đề của môn có nhiều bộ. Môn khác hiện một danh sách. */
const COLLECTIONS = [['truong', 'Đề các trường, các sở'], ['chuan', 'Đề ôn chuẩn cấu trúc 2026']];
const PROGRESS = { new: (exam) => exam.attempts === 0 && !exam.open_attempt, doing: (exam) => Boolean(exam.open_attempt), done: (exam) => exam.attempts > 0 };

export function readingExamRow(exam, heading, subject) {
  const message = el('span', { class: 'action__error', role: 'alert' });
  const status = accessStatus(exam.access);
  const history = readingPracticePath(subject, 'da-lam');
  const begin = async (event) => {
    const button = event.currentTarget;
    if (!(await askConfirm({ title: exam.title, accept: 'Bắt đầu làm bài', body: el('ul', { class: 'rules' },
      el('li', {}, attemptsText(exam.access, 'đề này'), ' Bắt đầu là dùng một lượt.'),
      el('li', {}, `${exam.question_count} câu trong ${exam.duration_minutes} phút. Đồng hồ chạy ngay khi bạn bắt đầu.`),
      el('li', {}, 'Đóng trang thì đồng hồ vẫn chạy. Hết giờ, bài tự nộp với các câu đã lưu.'),
      el('li', {}, `Mỗi lần chọn, câu trả lời được lưu ngay. ${exam.has_full_key ? 'Đáp án và lời giải mở sau khi nộp.' : 'Đề này chưa đủ đáp án, nên bạn nộp bài trước, điểm có sau khi thầy nhập đáp án.'}`)) }))) return;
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
    exam.is_free ? badge('Miễn phí', 'active') : null,
    exam.status === 'draft' ? badge('Bản nháp') : null,
    exam.pending > 0 ? badge('Bài đã nộp, chờ điểm', 'doing') : !exam.has_full_key ? badge('Chấm sau khi có đáp án') : null,
    exam.best_score !== null ? badge(`Cao nhất ${formatNumber(exam.best_score)}`, 'active') : null,
    status.text !== 'Đang làm dở' && !status.locked ? badge(status.text) : null,
    exam.open_attempt ? linkButton(readingAttemptPath(exam.open_attempt), 'Làm tiếp', 'button--small')
      : exam.access.access_reason === 'no_attempts_left' ? linkButton(history, 'Hết lượt · Xem lại', 'button--small button--plain')
      : !exam.access.allowed_actions.includes('start') && !exam.access.allowed_actions.includes('preview') ? lockedBadge(status.text)
      : el('button', { type: 'button', class: 'button button--small', 'aria-label': `Làm bài ${exam.title}`, onclick: begin }, exam.attempts > 0 ? 'Làm lại' : 'Làm bài'), message);
}

/** exams: thpt_exam_list. subject: mã môn, để dẫn tới bài đã làm. */
export function readingExamList(exams, subject) {
  const params = new URLSearchParams(location.search);
  const list = el('div', {});
  const status = el('p', { class: 'hint', role: 'status' });
  const filter = { search: params.get('tim') ?? '', province: params.get('tinh') ?? '', progress: PROGRESS[params.get('loc')] ? params.get('loc') : '' };
  const draw = () => {
    const words = fold(filter.search).split(/\s+/).filter(Boolean);
    const found = exams.filter((exam) => {
      const text = fold(`${exam.title} ${exam.school} ${exam.province}`);
      return words.every((word) => text.includes(word)) && (!filter.province || exam.province === filter.province) && (!filter.progress || PROGRESS[filter.progress](exam));
    });
    status.textContent = `${found.length} trong ${exams.length} đề`;
    const rows = (items, heading) => el('ul', { class: 'row-list' }, items.map((exam) => readingExamRow(exam, heading, subject)));
    const groups = COLLECTIONS.map(([key, name]) => [name, found.filter((exam) => exam.collection === key)]).filter(([, items]) => items.length > 0);
    list.replaceChildren(...(found.length === 0 ? [emptyState('Không có đề nào khớp', 'Bạn đổi từ khóa hoặc bộ lọc nhé.')]
      : groups.length > 0 ? groups.map(([name, items]) => el('section', { class: 'exam-group' }, el('h2', {}, `${name} (${items.length})`), rows(items, 'h3'))) : [rows(found, 'h2')]));
  };
  const set = (key) => (event) => { filter[key] = event.target.value; setQuery({ tim: filter.search, tinh: filter.province, loc: filter.progress }); draw(); };
  const provinces = [...new Set(exams.map((exam) => exam.province).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  const credits = [...new Set(exams.map((exam) => exam.credit).filter(Boolean))];
  draw();
  const locked = exams.find((exam) => exam.access.access_reason === 'locked');
  return [locked ? accessNote(locked.access) : '', el('div', { class: 'filters' },
    el('input', { class: 'search', type: 'search', value: filter.search, placeholder: 'Tìm tên trường, ví dụ: ha tinh', 'aria-label': 'Tìm đề', oninput: set('search') }),
    provinces.length === 0 ? null : selectBox({ 'aria-label': 'Lọc theo tỉnh', onchange: set('province') }, [['', 'Mọi tỉnh, thành'], ...provinces.map((name) => [name, name])], filter.province),
    selectBox({ 'aria-label': 'Lọc theo tiến độ', onchange: set('progress') }, [['', 'Tất cả đề'], ['new', 'Chưa làm'], ['doing', 'Đang làm dở'], ['done', 'Đã làm']], filter.progress)), status, list,
    credits.length > 0 ? el('p', { class: 'hint' }, `Tác giả tài liệu: ${credits.join(', ')}`) : ''];
}
