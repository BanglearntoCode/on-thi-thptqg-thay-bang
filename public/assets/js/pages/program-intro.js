/** Trước khi làm riêng một phần thi: tính giờ như thi, hoặc luyện tập xem lời giải từng câu. */
import { accessNote } from '../components/access-note.js';
import { el, siteUrl } from '../components/dom.js';
import { examTag } from '../components/exam-tag.js';
import { programGuide } from '../components/program-guide.js';
import { actionButton, alertBox, breadcrumb, linkButton } from '../components/ui.js';
import { programPart } from '../config/programs.js';
import { startAttempt } from '../repositories/learning-repository.js';
import { startPartPractice } from '../repositories/program-repository.js';
import { attemptsText } from '../services/access-service.js';
import { formatDateTime, formatMinutes, formatNumber } from '../services/format.js';
import { attemptPath, examPath, programPath, resultPath } from '../services/navigation.js';
import { section, setTitle } from './shell.js';

/** exam: kết quả exam_intro của một phần thi. */
export function partIntro(exam) {
  const { program, part } = programPart(exam.course.subject);
  setTitle(exam.title);
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một lượt
  const begin = (start, preview) => async () => location.assign(siteUrl(attemptPath(await start(exam.code, clientId, preview))));
  const canStart = exam.access.allowed_actions.includes('start');
  const mode = (title, text, start, variant) => el('div', { class: 'mode' }, el('h2', {}, title), el('p', {}, text), actionButton(title, begin(start, !canStart), { variant }));
  return [section(breadcrumb([[program.name, programPath(program.code)], ['Luyện từng phần', `${programPath(program.code)}#tung-phan`], [exam.title]]),
    el('div', { class: 'intro intro--wide' }, el('div', { class: 'panel' }, examTag(exam.code, { program: true }), el('h1', { class: 'page-title' }, exam.title), el('p', {}, part.name),
      el('dl', { class: 'facts' }, [['Số câu', exam.questions], ['Thời gian', formatMinutes(exam.duration_seconds)], ['Lượt còn lại', `${exam.access.remaining}/${exam.access.limit}`]].map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value)))),
      el('ul', { class: 'rules' }, el('li', {}, 'Mỗi câu một điểm. Câu nhiều ý phải đúng hết mới được tính.'), el('li', {}, 'Câu trả lời tự lưu. Tải lại trang hay mất mạng thì vào làm tiếp.')),
      exam.open_attempt ? linkButton(attemptPath(exam.open_attempt), 'Làm tiếp bài dở')
        : canStart || exam.can_preview ? [canStart ? el('p', { class: 'hint' }, attemptsText(exam.access, 'phần này'), ' Mỗi lần bấm bắt đầu là dùng một lượt.') : alertBox('Bạn đang làm thử với quyền quản trị. Học sinh chưa mở được phần này.'),
          el('div', { class: 'modes' }, mode('Làm có tính giờ', 'Đồng hồ chạy như khi thi. Đáp án mở sau khi nộp.', startAttempt, ''),
            mode('Luyện tập', 'Không tính giờ, dừng lúc nào cũng được. Xem lời giải ngay sau từng câu.', startPartPractice, 'button--plain'))]
          : accessNote(exam.access, { history: `${examPath(exam.code)}#bai-da-lam`, subject: program.code })),
    programGuide(program.types, { open: false }),
    exam.history.length > 0 ? el('div', { class: 'panel', id: 'bai-da-lam' }, el('h2', {}, 'Lượt đã làm'), el('ul', { class: 'row-list' }, exam.history.map((item) => el('li', { class: 'row' },
      el('div', { class: 'row__body' }, el('a', { href: siteUrl(resultPath(item.id)) }, formatDateTime(item.submitted_at))), el('b', {}, `Đúng ${formatNumber(item.score)}/${formatNumber(item.max_score)} câu`))))) : null))];
}
