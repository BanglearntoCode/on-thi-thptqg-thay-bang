/** Lớp học: đọc danh sách CSV, xuất CSV an toàn, giờ Việt Nam, chữ của trạng thái. Không gọi mạng, không vẽ DOM. */
import { formatNumber } from './format.js';

/** Bỏ dấu, chữ thường, để nhận tên cột viết có dấu hay không. */
export const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd').trim();

/** Đọc CSV: tự nhận dấu phẩy, chấm phẩy (Excel tiếng Việt) hoặc tab; ô trong ngoặc kép được chứa dấu ngăn và xuống dòng. */
export function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, '');
  const head = source.split(/\r?\n/, 1)[0];
  const separator = ['\t', ';', ','].toSorted((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [[]];
  let cell = ''; let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[index + 1] === '"') { cell += '"'; index += 1; } else quoted = false;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) { rows.at(-1).push(cell); cell = ''; } else if (char === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); } else cell += char;
  }
  rows.at(-1).push(cell.replace(/\r$/, ''));
  return rows;
}

const COLUMNS = { email: ['email', 'gmail', 'thu dien tu'], class: ['lop', 'ma lop', 'ten lop'], year: ['nam hoc'], from: ['chuyen tu', 'chuyen tu lop', 'lop cu'] };
export const MEMBER_TEMPLATE = [['email', 'lop', 'nam_hoc', 'chuyen_tu'], ['hocsinh1@example.com', '12A1', '', ''], ['hocsinh2@example.com', '12A2', '', '12A1']];
export const MAX_ROWS = 500;

/** Các dòng gửi lên máy chủ. line là số dòng trong tệp, để báo lỗi đúng chỗ. */
export function parseMembers(text) {
  const [head = [], ...body] = parseCsv(text);
  const names = head.map((name) => fold(name).replace(/[\s_]+/g, ' '));
  if (names.some((name) => /mat khau|password/.test(name))) throw new Error('Tệp có cột mật khẩu. Hãy bỏ cột đó: website không nhận mật khẩu.');
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, labels]) => [key, names.findIndex((name) => labels.includes(name))]));
  const missing = [['email', at.email], ['lop', at.class]].filter(([, index]) => index < 0).map(([name]) => name);
  if (missing.length > 0) throw new Error(`Thiếu cột ${missing.join(', ')}. Dòng đầu của tệp phải là tên cột, như trong tệp mẫu.`);
  const rows = body.map((cells, index) => ({ line: index + 2, ...Object.fromEntries(Object.entries(at).map(([key, column]) => [key, (cells[column] ?? '').trim()])) }))
    .filter((row) => row.email || row.class);
  if (rows.length === 0) throw new Error('Tệp chưa có học sinh nào.');
  if (rows.length > MAX_ROWS) throw new Error(`Mỗi lần nhập tối đa ${MAX_ROWS} dòng, tệp này có ${rows.length} dòng.`);
  return rows;
}

/** Ô bắt đầu bằng = + - @ hoặc tab bị Excel hiểu là công thức, nên thêm dấu nháy đơn phía trước. Số thì giữ nguyên. */
const safeCell = (value) => {
  const text = String(value ?? '');
  const guarded = typeof value !== 'number' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",;\n\r\t]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
};
/** CSV UTF-8 có BOM để Excel hiện đúng tiếng Việt. */
export const toCsv = (rows) => `\uFEFF${rows.map((row) => row.map(safeCell).join(',')).join('\r\n')}\r\n`;

/** Ô chọn ngày giờ luôn hiểu là giờ Việt Nam, dù máy đang ở múi giờ khác. */
export const fromVietnamTime = (value) => (value ? new Date(`${value.length === 10 ? `${value}T23:59` : value}:00+07:00`).toISOString() : null);
export const toVietnamInput = (value) => new Date(new Date(value).getTime() + 7 * 3600e3).toISOString().slice(0, 16);

export const LATE_RULES = {
  block: 'Sau hạn không nhận lượt mới. Bài bắt đầu trước hạn vẫn được làm nốt cho hết giờ của bài và ghi là nộp muộn.',
  allow: 'Sau hạn vẫn nhận bài và ghi là nộp muộn.',
};
const STATES = { todo: 'Chưa làm', overdue: 'Quá hạn, chưa làm', in_progress: 'Đang làm', pending: 'Chờ điểm', graded: 'Đã nộp' };
/** Trạng thái một học sinh với một bài giao: { text, kind }. */
export function taskStatus({ state, late, score }) {
  const text = state === 'graded' ? `${formatNumber(score ?? 0)}/10` : STATES[state];
  return { text: late ? `${text}, nộp muộn` : text, kind: { graded: 'active', in_progress: 'doing', pending: 'doing', overdue: 'danger' }[state] ?? '' };
}
/** Đếm học sinh theo trạng thái. Tổng luôn bằng sĩ số. */
export function countStates(students) {
  const count = (state) => students.filter((student) => student.state === state).length;
  return [[count('graded'), 'đã có điểm'], [count('pending'), 'chờ điểm'], [count('in_progress'), 'đang làm'], [count('todo') + count('overdue'), 'chưa làm']].filter(([value]) => value > 0).map(([value, label]) => `${value} ${label}`).join(', ') || 'Lớp chưa có học sinh';
}

/** Một ô của báo cáo: chưa làm, đang làm, chờ điểm, hoặc điểm cao nhất. */
export function cellStatus(cell) {
  if (!cell) return { text: 'Chưa làm', kind: '', state: 'todo' };
  if (cell.graded > 0) return { text: `${formatNumber(cell.best)}/10`, kind: 'active', state: 'graded' };
  if (cell.pending > 0) return { text: 'Chờ điểm', kind: 'doing', state: 'pending' };
  return { text: 'Đang làm', kind: 'doing', state: 'in_progress' };
}

export const BLOCK_REASONS = { no_access: 'chưa được cấp quyền', locked: 'chưa xong chuyên đề bắt buộc', no_attempts_left: 'đã hết 15 lượt' };
/** Tóm tắt học sinh chưa làm được bài sắp giao, gộp theo lý do. */
export const blockedText = (blocked) => Object.entries(BLOCK_REASONS).map(([reason, label]) => [label, blocked.filter((item) => item.reason === reason).map((item) => item.name || 'Chưa đặt tên')])
  .filter(([, names]) => names.length > 0).map(([label, names]) => `${names.length} học sinh ${label}: ${names.slice(0, 8).join(', ')}${names.length > 8 ? '…' : ''}`);

const EVENTS = { join: 'vào lớp', leave: 'rời lớp', assign_teacher: 'được phân công dạy', remove_teacher: 'thôi được phân công', change_teacher: 'đổi quyền giao bài', grant: 'Cấp quyền', revoke: 'Thu hồi quyền', change_access: 'Đổi quyền', give_task: 'Giao bài', remove_task: 'Bỏ giao bài' };
export function eventText({ event, person, class: klass, detail }) {
  const who = person || 'Chưa đặt tên';
  if (['join', 'leave'].includes(event)) return `${who} ${EVENTS[event]} ${klass ?? ''}`.trim();
  if (/teacher$/.test(event)) return `${who} ${EVENTS[event]}: ${detail}, lớp ${klass}`;
  return `${EVENTS[event]}: ${detail ?? 'mục không còn'}, cho ${klass ? `lớp ${klass}` : who}`;
}

/** Câu nói rõ tác động của việc đổi lớp. */
export function impactText({ gained = [], lost = [] }) {
  return [gained.length > 0 ? `Được thêm: ${gained.join(', ')}` : null, lost.length > 0 ? `Mất: ${lost.join(', ')}` : null].filter(Boolean).join('. ') || 'Quyền học không đổi';
}
