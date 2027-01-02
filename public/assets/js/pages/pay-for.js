/** Trang bố mẹ mở từ link con gửi: trả giúp một đơn, không cần đăng nhập. Mã nằm sau dấu # nên không vào nhật ký máy chủ web. */
import { el } from '../components/dom.js';
import { payBox, watchOrder } from '../components/pay-box.js';
import { alertBox, emptyState } from '../components/ui.js';
import { SITE } from '../config/site.js';
import { getSharedOrder } from '../repositories/shop-repository.js';
import { formatDateTime } from '../services/format.js';
import { lineText, money } from '../services/shop-service.js';
import { runPage, section, setTitle } from './shell.js';

const token = location.hash.slice(1);
const lines = (order) => el('ul', { class: 'order-lines' }, order.items.map((line) => el('li', {}, el('span', {}, lineText(line)), el('b', {}, money(line.price)))), el('li', { class: 'order-lines__total' }, el('span', {}, 'Tổng'), el('b', {}, money(order.total))));

function view(order, redraw) {
  if (order.state === 'gone') { setTitle('Link không còn dùng được'); return [section(el('h1', {}, 'Link không còn dùng được'), emptyState('Đơn này đã hết hạn hoặc đã hủy', 'Anh chị đừng chuyển khoản theo mã cũ. Nhờ con gửi lại link mới.'))]; }
  if (order.state === 'paid') { setTitle('Đã nhận tiền'); return [section(el('h1', {}, 'Đã nhận tiền'), alertBox('Cảm ơn anh chị. Khóa học đã được xử lý trong tài khoản của con.', 'success'), el('section', { class: 'panel' }, el('h2', {}, 'Nội dung đã trả'), lines(order)))]; }
  setTitle('Trả tiền khóa học');
  return [section(el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Trả tiền khóa học'), el('p', { class: 'lead' }, `Anh chị mở app ngân hàng và quét mã QR bên dưới. Link dùng được đến ${formatDateTime(order.expires_at)}.`))),
    order.is_test ? alertBox('Đây là đơn thử, không chuyển tiền thật.') : null,
    el('section', { class: 'panel' }, el('h2', {}, `Khóa học trên ${SITE.name}`), lines(order)),
    el('section', { class: 'panel' }, payBox(order), watchOrder(() => getSharedOrder(token), (next) => { if (next.state === 'pending') return false; redraw(next); return true; })))];
}

await runPage(async () => {
  const main = document.getElementById('main');
  const redraw = (order) => main.replaceChildren(...view(order, redraw));
  return view(/^[0-9a-f]{64}$/.test(token) ? await getSharedOrder(token) : { state: 'gone' }, redraw);
}, { needsLogin: false });
