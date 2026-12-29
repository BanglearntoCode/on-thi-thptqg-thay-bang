/** Tab Báo lỗi: hàng chờ theo câu và đúng phiên bản, phản hồi của học sinh, các vị trí đang dùng câu, quyết định của người duyệt. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, emptyState, field, selectBox } from '../components/ui.js';
import * as admin from '../repositories/admin-repository.js';
import { formatDateTime, formatNumber, tidyTitle } from '../services/format.js';
import { adminReadingPath, readingResultPath, resultPath, reviewPath } from '../services/navigation.js';
import { CASE_STATES, describeEvent, hoursText, KIND_LABELS, KINDS, nextStates, partLabel, QUEUE_FILTERS, SEVERITIES } from '../services/report-service.js';
import { getVisibleSubjects } from '../services/subject-service.js';

const PAGE = 20;
const EXAM_STATES = { published: ['Đang mở', 'active'], draft: ['Nháp', ''], archived: ['Đã lưu trữ', ''] };
const loading = () => el('p', { class: 'loading', role: 'status' }, 'Đang tải…');
const table = (head, rows) => el('div', { class: 'table-scroll' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, head.map((label) => el('th', { scope: 'col' }, label)))), el('tbody', {}, rows)));

/** Nội dung chỉ tải khi mở. */
const lazy = (title, load) => {
  const body = el('div', {});
  return el('details', { ontoggle: async (event) => {
    if (!event.target.open || body.firstChild) return;
    body.replaceChildren(loading());
    try { body.replaceChildren(...[await load()].flat().filter(Boolean)); } catch (error) { body.replaceChildren(alertBox(error.message, 'error')); }
  } }, el('summary', {}, title), body);
};

function placeRow(item, place, reload) {
  const [, , exam] = place.id.split(':');
  const [label, kind] = EXAM_STATES[place.status] ?? [place.status, ''];
  const close = async () => {
    const [result] = await admin.releaseUnits([{ id: place.id, mark: place.mark }], 'close', true);
    if (!result.ok) throw new Error(result.reason);
    await reload();
  };
  return el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('a', { href: siteUrl(item.engine === 'reading' ? adminReadingPath(exam, place.question) : reviewPath(place.question)) }, `Câu ${place.position}, ${tidyTitle(place.title)}`)),
    badge(place.same ? 'Còn nội dung bị báo' : 'Nội dung khác', place.same ? 'locked' : 'active'), badge(label, kind),
    place.same && place.status === 'published' ? actionButton('Đóng đề', close, { variant: 'button--small button--plain', confirm: { title: `Đóng ${tidyTitle(place.title)}?`, body: 'Học sinh không bắt đầu lượt mới được. Bài đang làm dở và bài đã nộp giữ nguyên. Sửa xong bạn phát hành lại ở tab Quản lý học liệu.' } }) : null);
}

const impactView = async (item) => {
  const impact = await admin.getReportImpact(item.id);
  if (impact.total === 0) return el('p', {}, 'Chưa có bài đã nộp nào dùng nội dung này.');
  return [el('p', {}, `${formatNumber(impact.total)} bài của ${formatNumber(impact.students)} học sinh, ${formatNumber(impact.key_changed)} bài chấm bằng đáp án khác đáp án hiện nay. Danh sách này chỉ để xem, hệ thống không tự chấm lại.`),
    table(['Học sinh', 'Bài', 'Nộp lúc', 'Câu này', 'Đáp án'], impact.items.map((row) => el('tr', {}, el('td', {}, row.name ?? 'Tài khoản đã xóa'),
      el('td', {}, el('a', { href: siteUrl(row.engine === 'reading' ? readingResultPath(row.attempt_id) : resultPath(row.attempt_id, row.position)) }, tidyTitle(row.title ?? 'Bài luyện'))),
      el('td', {}, formatDateTime(row.submitted_at)), el('td', {}, row.correct ? 'Được tính đúng' : 'Không được tính đúng'), el('td', {}, row.key_changed ? 'Đã đổi' : 'Không đổi'))))];
};

function decisionForm(item, reload) {
  const status = selectBox({}, [['', `Giữ nguyên: ${CASE_STATES[item.status].label}`], ...nextStates(item.status).map((key) => [key, CASE_STATES[key].label])]);
  const severity = selectBox({}, SEVERITIES, item.severity);
  const blocking = el('input', { type: 'checkbox', checked: item.blocking });
  const reply = el('textarea', { rows: 2, maxlength: 500 }, item.reply);
  const note = el('textarea', { rows: 2, maxlength: 1000, placeholder: 'Ví dụ: đối chiếu bản in trang 3, số mũ là 3' });
  const save = async (extra = {}) => {
    const changes = { ...extra };
    if (status.value) changes.status = status.value;
    if (severity.value !== item.severity) changes.severity = severity.value;
    if (blocking.checked !== item.blocking) changes.blocking = blocking.checked;
    if (reply.value.trim() !== item.reply) changes.reply = reply.value.trim();
    if (Object.keys(changes).length === 0 && !note.value.trim()) throw new Error('Bạn chưa đổi gì');
    await admin.updateReportCase(item.id, item.mark, changes, note.value);
    await reload();
  };
  return el('div', { class: 'form form--wide' }, field('Trạng thái', status), field('Mức độ', severity),
    el('label', { class: 'check' }, blocking, el('span', {}, 'Xác nhận lỗi nặng: không cho phát hành đề còn nội dung này. Đề đang mở không tự đóng.')),
    field('Trả lời học sinh', reply, 'Học sinh đã báo lỗi sẽ đọc được sau khi nộp bài.'), field('Lý do, ghi chú nội bộ', note, 'Học sinh không thấy. Bắt buộc khi đóng, mở lại, chờ bổ sung hoặc chặn phát hành.'),
    el('div', { class: 'intro__actions' }, actionButton('Lưu quyết định', () => save()), actionButton('Tôi phụ trách', () => save({ take: true }), { variant: 'button--plain' })));
}

async function caseDetail(id, body, onChange) {
  const reload = async () => { await caseDetail(id, body, onChange); onChange(); };
  const item = await admin.getReportCase(id);
  body.replaceChildren(
    el('h4', {}, `Học sinh phản hồi (${item.reports.length})`), el('ul', { class: 'issue-list' }, item.reports.map((report) => el('li', {}, el('p', {}, report.note || 'Không ghi thêm.', report.part ? ` (${partLabel(report.part)})` : ''),
      el('small', {}, `${report.name ?? 'Tài khoản đã xóa'}, câu ${report.position}, ${tidyTitle(report.title ?? 'bài luyện')}, ${report.while_doing ? 'khi đang làm' : 'khi xem lại'}, ${formatDateTime(report.created_at)}`)))),
    el('h4', {}, `Các đề dùng câu này (${item.places.length})`), el('p', { class: 'hint' }, 'Mở từng câu để đối chiếu ảnh gốc, sửa hoặc thay câu. Mỗi đề sửa riêng, sửa xong phải duyệt lại.'),
    item.places.length === 0 ? el('p', {}, 'Câu không còn nằm trong đề nào.') : el('ul', { class: 'row-list' }, item.places.map((place) => placeRow(item, place, reload))),
    item.in_use ? '' : el('p', { class: 'hint' }, 'Học sinh không còn gặp nội dung bị báo trong bài mới.'),
    lazy('Bài đã nộp bị ảnh hưởng', () => impactView(item)),
    item.related.length > 0 ? el('p', { class: 'hint' }, `Câu này còn hồ sơ khác: ${item.related.map((other) => `${KIND_LABELS[other.kind].toLowerCase()} (${CASE_STATES[other.status].label.toLowerCase()}${other.same ? '' : ', nội dung khác'})`).join(', ')}.`) : '',
    el('h4', {}, 'Quyết định của người duyệt'), decisionForm(item, reload),
    el('details', {}, el('summary', {}, `Nhật ký (${item.events.length})`), el('ul', {}, item.events.map((event) => el('li', {}, `${formatDateTime(event.at)}, ${event.by ?? 'hệ thống'}: ${describeEvent(event)}${event.note ? `. ${event.note}` : ''}`)))));
}

function caseRow(row, onChange) {
  const state = CASE_STATES[row.status];
  const body = el('div', { class: 'report-case' });
  const open = async (event) => {
    if (!event.target.open || event.target !== event.currentTarget || body.firstChild) return;
    body.replaceChildren(loading());
    try { await caseDetail(row.id, body, onChange); } catch (error) { body.replaceChildren(alertBox(error.message, 'error')); }
  };
  return el('li', { class: 'unit' }, el('div', { class: 'unit__body' },
    el('p', {}, badge(state.label, state.kind), ' ', row.severity === 'serious' ? badge('Nặng', 'danger') : null, ' ', row.blocking ? badge('Chặn phát hành', 'danger') : null),
    row.returned ? alertBox('Nội dung từng bị báo lỗi đang được dùng trở lại.', 'error') : null,
    el('details', { ontoggle: open }, el('summary', {}, el('b', {}, row.code), `: ${KIND_LABELS[row.kind].toLowerCase()}`), body),
    el('p', { class: 'hint' }, [row.subject_name, `${row.students} học sinh báo`, `${row.places} vị trí dùng, ${row.open_places} đang mở`, `gần nhất ${formatDateTime(row.last_at)}`,
      row.assignee ? `phụ trách: ${row.assignee}` : 'chưa có người phụ trách', row.reopened > 0 ? `mở lại ${row.reopened} lần` : null].filter(Boolean).join(', '))));
}

const statsView = async () => {
  const { kinds, blocked } = await admin.getReportStats();
  if (kinds.length === 0) return el('p', {}, 'Chưa có báo lỗi nào.');
  return [table(['Loại lỗi', 'Hồ sơ', 'Còn mở', 'Đã sửa', 'Không xác nhận được', 'Mở lại', 'Thời gian xử lý trung bình'], kinds.map((row) => el('tr', {}, el('th', { scope: 'row' }, KIND_LABELS[row.kind]),
    [row.cases, row.open, row.fixed, row.rejected, row.reopened].map((value) => el('td', {}, formatNumber(value))), el('td', {}, hoursText(row.hours))))),
  el('p', {}, blocked.length === 0 ? 'Không có đề nào bị chặn vì báo lỗi.' : `Đang chặn phát hành ${blocked.length} đề: ${blocked.map((unit) => tidyTitle(unit.title)).join(', ')}.`)];
};

const STATE_KEY = 'on-thi-bao-loi';
/** Chọn sẵn tình trạng cho lần mở mục Báo lỗi tiếp theo. */
export const openReports = (state) => sessionStorage.setItem(STATE_KEY, state);

export async function reportsTab() {
  const subjects = await getVisibleSubjects();
  const state = sessionStorage.getItem(STATE_KEY) ?? 'open';
  sessionStorage.removeItem(STATE_KEY);
  const filter = { subject: '', state, kind: '', search: '', offset: 0 };
  const list = el('div', {});
  let ticket = 0;
  let onScreen = null;
  const load = async () => {
    const mine = ++ticket;
    list.replaceChildren(loading());
    try {
      const page = await admin.listReports(filter);
      if (mine !== ticket) return;
      onScreen = el('p', { class: 'hint', role: 'status' }, `${formatNumber(page.counts.open)} hồ sơ cần xử lý, ${formatNumber(page.counts.closed)} đã đóng.`);
      const changed = () => onScreen.replaceChildren('Đã lưu. ', el('button', { type: 'button', class: 'link-button', onclick: load }, 'Tải lại danh sách'));
      list.replaceChildren(onScreen, ...(page.total === 0 ? [emptyState('Không có hồ sơ nào khớp')] : [el('ul', { class: 'units' }, page.items.map((row) => caseRow(row, changed))),
        el('div', { class: 'pager' }, el('button', { type: 'button', class: 'button button--plain', disabled: filter.offset === 0, onclick: () => { filter.offset -= PAGE; load(); } }, 'Trang trước'),
          el('span', {}, `${filter.offset + 1} đến ${filter.offset + page.items.length} trong ${page.total}`),
          el('button', { type: 'button', class: 'button button--plain', disabled: filter.offset + page.items.length >= page.total, onclick: () => { filter.offset += PAGE; load(); } }, 'Trang sau'))]));
    } catch (error) {
      if (mine === ticket) list.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  const choose = (key, label, options, value = '') => field(label, selectBox({ onchange: (event) => { Object.assign(filter, { [key]: event.target.value, offset: 0 }); load(); } }, options, value));
  let timer;
  load();
  return [el('p', { class: 'hint' }, 'Báo lỗi của học sinh chỉ là thông tin để kiểm tra. Không có đề nào tự đóng, không có đáp án hay điểm nào tự đổi.'),
    lazy('Tổng hợp theo loại lỗi', statsView),
    el('div', { class: 'filters filters--grid' }, choose('state', 'Tình trạng', QUEUE_FILTERS, state), choose('subject', 'Môn', [['', 'Tất cả'], ...subjects.map(({ code, name }) => [code, name])]), choose('kind', 'Loại lỗi', [['', 'Tất cả'], ...KINDS]),
      field('Tìm', el('input', { type: 'search', placeholder: 'Mã câu', oninput: (event) => { clearTimeout(timer); timer = setTimeout(() => { Object.assign(filter, { search: event.target.value, offset: 0 }); load(); }, 400); } }))), list];
}
