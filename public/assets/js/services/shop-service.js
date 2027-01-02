/** Phần tính toán của trang Gói học, thanh toán và Giá bán. Giá, quyền, tổng tiền thật do máy chủ quyết định; ở đây chỉ để hiện cho dễ hiểu. */
import { PROGRAM_PARTS } from '../config/programs.js';
import { SUBJECTS } from '../config/subjects.js';

const DAY = 86_400_000;
const number = new Intl.NumberFormat('vi-VN');
export const money = (value) => `${number.format(value)}đ`;
export const TERMS = Object.freeze({ month: '1 tháng', full: 'Trọn khóa' });
const names = new Map([...SUBJECTS, ...PROGRAM_PARTS].map(({ code, name }) => [code, name]));
export const subjectName = (code) => names.get(code) ?? code;

const dayFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' });
/** "2027-06-30" thành 30/06/2027. */
export const showDate = (day) => day.split('-').reverse().join('/');
/** Ngày học cuối cùng của một hạn: hết ngày 30/6 lưu là 0 giờ ngày 1/7. */
export const lastDay = (time) => dayFormat.format(new Date(new Date(time).getTime() - 1));

export const priceOf = (item, term) => (term === 'month' ? item.price_month : item.price_full);
export const subjectsOf = (item, picks = []) => [...item.subjects, ...picks];

/** Lựa chọn ghi trên địa chỉ: "TOAN.full" hoặc "COMBO3.month" kèm mã các môn tự chọn, cách nhau bằng dấu chấm, để đăng nhập xong vẫn còn. */
export const formatSelection = (lines) => lines.map(({ item, term, picks }) => [item, term, ...picks].join('.')).join(',');
export function parseSelection(text, items) {
  const lines = [];
  for (const part of (text ?? '').split(',').slice(0, 12)) {
    const [code, term, ...picks] = part.split('.');
    const item = items.find((entry) => entry.code === code && entry.kind !== 'free');
    if (!item || !Object.hasOwn(TERMS, term) || !priceOf(item, term) || lines.some((line) => line.item === code)) continue;
    lines.push({ item: code, term, picks: [...new Set(picks)].filter((pick) => item.choices.includes(pick)).slice(0, item.picks) });
  }
  return lines;
}

/** Hạn của một môn sau khi mua: mili giây, Infinity là vô hạn. Cùng quy tắc với private.next_until. */
function nextUntil(current, term, item, now) {
  if (current === Infinity) return Infinity;
  if (term === 'month') return Math.max(current ?? 0, now) + 30 * DAY;
  return Math.max(current ?? 0, new Date(`${item.full_until}T00:00:00+07:00`).getTime() + DAY);
}
const held = (mine, code) => (Object.hasOwn(mine, code) ? (mine[code].until === null ? Infinity : new Date(mine[code].until).getTime()) : null);

/** Người mua đã có những gì: state covered (mua không thêm được gì), some (một phần đã có), none. */
export function coverage(item, term, picks, mine, now) {
  const codes = subjectsOf(item, picks);
  const list = codes.map((code) => ({ code, has: held(mine, code), next: nextUntil(held(mine, code), term, item, now) }));
  const same = list.filter((entry) => entry.has !== null && entry.next <= entry.has);
  const state = item.kind !== 'grant' || list.every((entry) => entry.has === null) ? 'none' : same.length === list.length ? 'covered' : 'some';
  return { state, list };
}

export function coverageText({ state, list }) {
  if (state === 'none') return null;
  const until = (time) => (time === Infinity ? 'không hết hạn' : `đến hết ${lastDay(time)}`);
  if (state === 'covered') return list.length === 1 ? `Bạn đã có quyền học ${until(list[0].has)}, không cần mua thêm.` : 'Bạn đã có quyền học tất cả phần này, không cần mua thêm.';
  return list.filter((entry) => entry.has !== null).map((entry) => (entry.next <= entry.has ? `${subjectName(entry.code)}: đang có ${until(entry.has)}, giữ nguyên.` : `${subjectName(entry.code)}: đang có ${until(entry.has)}, mua xong học ${until(entry.next)}.`)).join(' ');
}

/** Lý do chưa mua được lựa chọn này, hoặc null. */
export function selectionProblem(lines, items, mine, now) {
  const used = new Map();
  for (const line of lines) {
    const item = items.find((entry) => entry.code === line.item);
    if (line.picks.length < item.picks) return `${item.name}: bạn chọn thêm ${item.picks - line.picks.length} môn nhé.`;
    for (const code of subjectsOf(item, line.picks)) {
      if (used.has(code)) return `${used.get(code)} và ${item.name} cùng có môn ${subjectName(code)}. Bạn bỏ một gói để không mua trùng.`;
      used.set(code, item.name);
    }
    if (coverage(item, line.term, line.picks, mine, now).state === 'covered') return `Bạn đã có quyền học ${item.name}, không cần mua thêm.`;
  }
  return null;
}

/** Số tiền rẻ hơn so với mua lẻ cùng thời hạn, tính từ giá lẻ đang bán. Thiếu giá lẻ của một phần thì không so, trả về 0. */
export function savingOf(item, term, picks, items) {
  if (item.kind !== 'grant' || picks.length < item.picks) return 0;
  const left = new Set(subjectsOf(item, picks));
  let sum = 0;
  const singles = items.filter((entry) => entry.kind === 'grant' && entry.code !== item.code && entry.picks === 0 && (entry.subjects.length === 1 || entry.programs.length === 1 && entry.subjects.every((code) => code.startsWith(`${entry.programs[0]}-`))));
  for (const single of singles) {
    if (!priceOf(single, term) || !single.subjects.every((code) => left.has(code))) continue;
    sum += priceOf(single, term);
    for (const code of single.subjects) left.delete(code);
  }
  return left.size > 0 ? 0 : Math.max(0, sum - priceOf(item, term));
}

/** Gói nhỏ nằm trọn trong gói lớn: môn cố định đủ, môn còn thiếu lấy từ phần tự chọn của gói lớn. */
function contains(big, small) {
  const free = new Set(big.choices);
  const missing = small.subjects.filter((code) => !big.subjects.includes(code));
  if (!missing.every((code) => free.has(code))) return false;
  return missing.length + small.picks <= big.picks || (missing.length === 0 && small.picks > 0 && small.choices.every((code) => big.subjects.includes(code)));
}

/** Cảnh báo cho thầy, không chặn: gói to không đắt hơn gói nhỏ nằm trong nó. items dạng { code, name, kind, subjects, picks, choices, price_month, price_full, on_sale }. */
export function priceWarnings(items) {
  const list = items.filter((item) => item.kind === 'grant' && item.on_sale !== false);
  return list.flatMap((big) => list.filter((small) => small !== big && contains(big, small) && !contains(small, big)).flatMap((small) => Object.keys(TERMS).flatMap((term) => {
    const [a, b] = [priceOf(big, term), priceOf(small, term)];
    return a && b && a <= b ? [{ big: big.code, small: small.code, term, text: `${TERMS[term]}: ${big.name} (${money(a)}) ${a < b ? 'rẻ hơn' : 'bằng giá'} ${small.name} (${money(b)}), dù có sẵn phần đó.` }] : [];
  })));
}

export const ORDER_STATES = Object.freeze({ pending: 'Chờ chuyển khoản', paid: 'Đã mở', refunded: 'Đã hoàn tiền', expired: 'Hết hạn', cancelled: 'Đã hủy' });
export const lineText = (line) => `${line.name}, ${line.term === 'month' ? '1 tháng' : `trọn khóa đến hết ${lastDay(line.until)}`}`;
/** Gói của một môn hoặc kỳ thi trên trang Gói học. */
export const itemFor = (code, items) => items.find((item) => item.kind === 'grant' && item.picks === 0 && (item.subjects.length === 1 && item.subjects[0] === code && item.programs.length === 0 || item.programs.length === 1 && (item.programs[0] === code || code.startsWith(`${item.programs[0]}-`)) && item.subjects.every((entry) => entry.startsWith(`${item.programs[0]}-`))));

/** Danh sách doanh thu để mở bằng Excel: có dấu BOM để đọc đúng tiếng Việt, ô chữ không chạy thành công thức. */
export function revenueCsv(rows) {
  const cell = (value) => `"${String(value ?? '').replace(/^[=+\-@\t]/, "'$&").replaceAll('"', '""')}"`;
  return `\ufeff${[['Ngày', 'Mã đơn', 'Gói', 'Số tiền', 'Trạng thái'].map(cell).join(','), ...rows.map((row) => [cell(showDate(row.day)), cell(row.code), cell(row.items), row.amount, cell(ORDER_STATES[row.state])].join(','))].join('\r\n')}\r\n`;
}
