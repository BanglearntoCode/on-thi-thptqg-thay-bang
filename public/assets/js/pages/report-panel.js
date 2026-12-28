/** Báo lỗi câu hỏi phía học sinh: nút ở từng câu khi làm bài và khi xem lại, danh sách đã gửi ở góc học tập. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, field, selectBox } from '../components/ui.js';
import { getMyReports, reportQuestion } from '../repositories/learning-repository.js';
import { formatDateTime, tidyTitle } from '../services/format.js';
import { readingResultPath, resultPath } from '../services/navigation.js';
import { KIND_LABELS, kindsFor, partLabel, STUDENT_STATES } from '../services/report-service.js';

/** Báo lỗi đã gửi của một bài. Không tải được thì vẫn làm bài và xem bài bình thường. */
export const loadReports = (attempt) => getMyReports(attempt).catch(() => []);

function reportDialog({ attempt, position, label, parts, doing }, onSent) {
  const clientId = crypto.randomUUID(); // gửi lại khi mạng lỗi vẫn là cùng một lần báo
  const kind = selectBox({}, [['', 'Chọn loại lỗi'], ...kindsFor(doing)]);
  const part = selectBox({}, [['', 'Cả câu'], ...parts.map((key) => [key, partLabel(key).replace(/^./, (letter) => letter.toUpperCase())])]);
  const note = el('textarea', { rows: 3, maxlength: 500 });
  const send = actionButton('Gửi báo lỗi', async () => {
    if (!kind.value) throw new Error('Bạn chọn loại lỗi giúp thầy');
    if (kind.value === 'other' && !note.value.trim()) throw new Error('Bạn mô tả lỗi giúp thầy');
    let sent;
    try {
      sent = await reportQuestion({ attempt, position, kind: kind.value, part: part.value || null, note: note.value, clientId });
    } catch (error) {
      throw error.status === 0 ? new Error('Chưa gửi được vì mất mạng. Nội dung vẫn còn đây, bạn bấm gửi lại khi có mạng.') : error;
    }
    onSent(sent);
    const shownAt = Date.now(); // nút Đóng có thể hiện đúng chỗ nút Gửi: bỏ qua lần bấm thứ hai của người bấm đúp, để còn đọc được kết quả
    body.replaceChildren(alertBox(sent.duplicate ? 'Bạn đã báo lỗi này rồi, thầy đang xem.' : 'Đã gửi. Cảm ơn bạn, thầy sẽ kiểm tra câu này.', 'success'),
      el('div', { class: 'dialog__actions' }, el('button', { type: 'button', class: 'button', onclick: () => { if (Date.now() - shownAt > 500) dialog.close(); } }, doing ? 'Làm bài tiếp' : 'Đóng')));
    body.querySelector('button').focus();
  });
  const body = el('div', {}, doing ? el('p', { class: 'hint' }, 'Đồng hồ vẫn chạy. Câu trả lời của bạn được giữ nguyên.') : null,
    field('Lỗi ở phần nào', kind), parts.length > 0 ? field('Vị trí', part) : null, field('Mô tả thêm (không bắt buộc)', note, 'Tối đa 500 ký tự. Không ghi mật khẩu hay thông tin cá nhân.'),
    el('div', { class: 'dialog__actions' }, send, el('button', { type: 'button', class: 'button button--plain', onclick: () => dialog.close() }, 'Quay lại')));
  const dialog = el('dialog', { class: 'dialog report-dialog', 'aria-label': `Báo lỗi câu ${label}`, onclose: () => dialog.remove() }, el('h2', {}, `Báo lỗi câu ${label}`), body);
  document.body.append(dialog);
  dialog.showModal();
}

const reportState = (report) => {
  const state = STUDENT_STATES[report.status];
  return el('li', {}, badge(state.label, state.kind), ` ${KIND_LABELS[report.kind]}${report.part ? `, ${partLabel(report.part)}` : ''}. `,
    report.reply ? `Thầy trả lời: ${report.reply}` : report.reply_waiting ? 'Thầy đã trả lời, bạn xem được khi bài mở đáp án.' : '');
};

/** question: { attempt, position, label, parts, doing }. reports: báo lỗi đã gửi của bài, được thêm vào khi gửi xong. */
export function reportButton(question, reports) {
  const button = el('button', { type: 'button', class: 'link-button report-button', onclick: () => reportDialog(question, (sent) => { if (!reports.some(({ id }) => id === sent.id)) reports.unshift(sent); draw(); }) });
  const list = el('ul', { class: 'report-states' });
  const draw = () => {
    const mine = reports.filter((report) => report.position === question.position);
    button.textContent = question.doing && mine.length > 0 ? 'Đã báo lỗi' : 'Báo lỗi';
    button.setAttribute('aria-label', `${button.textContent} câu ${question.label}`);
    list.replaceChildren(...(question.doing ? [] : mine.map(reportState)));
    list.hidden = list.children.length === 0;
  };
  draw();
  return question.doing ? button : el('div', { class: 'report' }, button, list);
}

/** Báo lỗi đã gửi, ở góc học tập. Trả về null khi chưa gửi lần nào. */
export function reportsPanel(reports) {
  if (reports.length === 0) return null;
  const path = (report) => (report.engine === 'reading' ? readingResultPath(report.attempt_id) : resultPath(report.attempt_id, report.position));
  return el('details', { class: 'panel', id: 'bao-loi', open: reports.some((report) => report.status === 'need_info') }, el('summary', {}, `Báo lỗi đã gửi (${reports.length})`),
    el('ul', { class: 'row-list' }, reports.map((report) => el('li', { class: 'row' }, el('div', { class: 'row__body' },
      el('h3', {}, el('a', { href: siteUrl(path(report)) }, `Câu ${report.position}, ${tidyTitle(report.title ?? 'bài luyện')}`)), el('p', {}, formatDateTime(report.created_at)), el('ul', { class: 'report-states' }, reportState(report)))))));
}
