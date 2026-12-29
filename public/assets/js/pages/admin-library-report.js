/** Tổng quan học liệu một môn: số câu theo trạng thái, cách duyệt, từng chuyên đề, câu nên xem lại, lịch sử. Tải khi mở khung. */
import { el, siteUrl } from '../components/dom.js';
import { alertBox } from '../components/ui.js';
import { getLibraryReport } from '../repositories/admin-repository.js';
import { formatDateTime, formatNumber } from '../services/format.js';
import { adminReadingPath, reviewPath } from '../services/navigation.js';

const STATES = [['published', 'Đang mở'], ['admin_only', 'Chỉ quản trị viên'], ['draft', 'Nháp'], ['archived', 'Lưu trữ']];
const ROWS = [['total', 'Tổng số câu'], ['text', 'Đã chuyển thành chữ'], ['answered', 'Có đáp án'], ['approved', 'Đáp án đã duyệt'],
  ['by_person', 'Có người duyệt từng câu'], ['by_batch', 'Duyệt cả loạt theo quyền chủ dự án giao'], ['by_import', 'Đáp án có sẵn khi nhập'], ['needs_look', 'Có ghi chú nên xem lại']];

const table = (heads, rows) => el('div', { class: 'table-scroll' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, heads.map((head) => el('th', { scope: 'col' }, head)))),
  el('tbody', {}, rows.map(([first, ...cells]) => el('tr', {}, el('th', { scope: 'row' }, first), cells.map((cell) => el('td', {}, typeof cell === 'number' ? formatNumber(cell) : cell)))))));

function reportView({ questions, units, lessons, topics, look, history }) {
  const states = STATES.filter(([state]) => questions[state]);
  return [
    table(['Câu hỏi', ...states.map(([, label]) => label)], ROWS.map(([key, label]) => [label, ...states.map(([state]) => questions[state][key])])),
    el('p', { class: 'hint' }, 'Câu duyệt cả loạt chưa có ai đọc lại từng câu. Một câu dùng ở nhiều chuyên đề và đề được đếm ở từng nơi.'),
    el('p', {}, `Đề luyện: ${formatNumber(units.exams_open)} đang mở, ${formatNumber(units.exams_admin_only ?? 0)} chỉ quản trị viên, ${formatNumber(units.exams_draft)} nháp, ${formatNumber(units.exams_archived)} lưu trữ. Bài lý thuyết: ${formatNumber(lessons.open)}/${formatNumber(lessons.total)} đang mở, ${formatNumber(lessons.text)} bài dạng chữ.`),
    topics.length === 0 ? null : [el('h3', {}, 'Từng chuyên đề'), table(['Chuyên đề', 'Bài lý thuyết', 'Câu đã duyệt', 'Trạng thái'],
      topics.map((topic) => [topic.title, topic.lessons, topic.questions === null ? 'Dùng câu của đề' : `${formatNumber(topic.approved)}/${formatNumber(topic.questions)}`, topic.open ? 'Đang mở' : 'Chưa mở']))],
    look.length === 0 ? null : el('details', { class: 'fold-box' }, el('summary', {}, `${look.length} câu đang mở có ghi chú nên xem lại`),
      el('ul', {}, look.map(({ id, unit }) => el('li', {}, el('a', { href: siteUrl(unit ? adminReadingPath(unit, id) : reviewPath(id)) }, id))))),
    el('h3', {}, 'Lịch sử học liệu'), history.length === 0 ? el('p', { class: 'hint' }, 'Chưa có thay đổi nào.') : el('ul', {}, history.map((event) => el('li', {},
      el('b', {}, event.title), el('span', { class: 'hint' }, ` ${[formatDateTime(event.at), event.by, event.detail].filter(Boolean).join('. ')}`)))),
  ].flat().filter(Boolean);
}

export function libraryReport() {
  const body = el('div', {});
  const title = el('summary', {}, 'Tổng quan và lịch sử học liệu của môn');
  let subject = null; let loaded = null;
  const load = async () => {
    if (!node.open || loaded === subject) return;
    const mine = subject;
    loaded = mine;
    body.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang đếm học liệu…'));
    try {
      const report = await getLibraryReport(mine);
      if (mine === subject) body.replaceChildren(...reportView(report)); // bỏ kết quả của môn cũ về muộn
    } catch (error) {
      if (mine === subject) { loaded = null; body.replaceChildren(alertBox(error.message, 'error')); }
    }
  };
  const node = el('details', { class: 'panel fold-box', ontoggle: load }, title, body);
  return { node, show: (code) => { subject = code; load(); } };
}
