/** Trang thanh toán của một đơn: mã QR, thông tin chuyển khoản, link gửi bố mẹ, tự báo khi có tiền. */
import { contactBox } from '../components/contact.js';
import { el, siteUrl } from '../components/dom.js';
import { payBox, watchOrder, zaloLink } from '../components/pay-box.js';
import { actionButton, alertBox, linkButton } from '../components/ui.js';
import { programPart } from '../config/programs.js';
import { cancelOrder, getOrder } from '../repositories/shop-repository.js';
import { formatDateTime } from '../services/format.js';
import { orderListPath, payForPath, plansPath, programPath, termsPath } from '../services/navigation.js';
import { lastDay, lineText, money, ORDER_STATES, subjectName } from '../services/shop-service.js';
import { getSubjectPath } from '../services/subject-service.js';
import { params, runPage, section, setTitle } from './shell.js';

const LATE = 15 * 60_000;
const code = params.get('don') ?? '';
const lines = (order) => el('ul', { class: 'order-lines' }, order.items.map((line) => el('li', {}, el('span', {}, lineText(line)), el('b', {}, money(line.price)))), el('li', { class: 'order-lines__total' }, el('span', {}, 'Tổng'), el('b', {}, money(order.total))));
const more = () => el('p', {}, el('a', { href: siteUrl(orderListPath) }, 'Đơn của tôi'), ' · ', el('a', { href: siteUrl(termsPath) }, 'Điều khoản và chính sách hoàn tiền'));

function shareBox(order) {
  const link = siteUrl(payForPath(order.share));
  const note = el('span', { role: 'status' });
  return el('section', { class: 'panel' }, el('h2', {}, 'Gửi bố mẹ quét giúp'), el('p', {}, 'Người nhận chỉ thấy tên gói, số tiền, mã QR và trạng thái. Không thấy tên, email hay việc học của bạn.'),
    actionButton('Gửi link cho bố mẹ', async () => {
      if (navigator.share) { try { await navigator.share({ title: 'Trả tiền khóa học giúp con', url: link }); return; } catch (error) { if (error.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(link); note.textContent = ' Đã chép link, bạn dán vào tin nhắn nhé.'; } catch { note.replaceChildren(' Bạn chép link này: ', el('a', { href: link }, link)); }
    }, { variant: 'button--plain' }), note);
}

function openedView(order) {
  const seen = new Set();
  const doors = order.grants.flatMap(({ subject }) => {
    const program = programPart(subject)?.program;
    const key = program?.code ?? subject;
    if (seen.has(key)) return [];
    seen.add(key);
    return [linkButton(program ? programPath(program.code) : getSubjectPath(subject), `Vào học ${program?.name ?? subjectName(subject)}`)];
  });
  setTitle(order.grants.length > 0 ? 'Đã mở khóa học' : 'Đã nhận tiền');
  return [section(el('h1', {}, order.grants.length > 0 ? 'Đã mở khóa học' : 'Đã nhận tiền'), order.is_test ? alertBox('Đây là đơn thử.') : null,
    order.grants.length > 0 ? el('section', { class: 'panel' }, el('h2', {}, 'Bạn học được đến khi nào'), el('dl', { class: 'facts-list' }, order.grants.flatMap((grant) => [el('dt', {}, subjectName(grant.subject)), el('dd', {}, grant.until ? `Hết ngày ${lastDay(grant.until)}${grant.is_longer ? ', giữ hạn cũ vì dài hơn' : ''}` : 'Không hết hạn, như trước khi mua')])), el('div', { class: 'intro__actions' }, doors)) : null,
    order.items.some((line) => line.kind === 'service') ? el('section', { class: 'panel' }, el('h2', {}, 'Nhóm kèm'), el('p', {}, 'Thầy đã nhận được đăng ký và sẽ liên hệ với bạn. Bạn nhắn Zalo cho thầy để xếp lịch nhanh hơn nhé.'), zaloLink('Nhắn Zalo cho thầy', '')) : null,
    el('section', { class: 'panel' }, el('h2', {}, `Đơn ${order.code}`), lines(order), el('p', { class: 'hint' }, `Nhận tiền lúc ${formatDateTime(order.paid_at)}`)), more())];
}

function closedView(order) {
  setTitle(ORDER_STATES[order.state]);
  const isRefunded = order.state === 'refunded';
  return [section(el('h1', {}, isRefunded ? 'Đơn đã hoàn tiền' : order.state === 'cancelled' ? 'Đơn đã hủy' : 'Đơn đã hết hạn'), isRefunded ? null : alertBox('Bạn đừng chuyển khoản theo đơn này nữa. Bạn tạo đơn mới để có mã QR mới nhé.'),
    el('section', { class: 'panel' }, el('h2', {}, `Đơn ${order.code}`), lines(order), isRefunded ? null : el('p', {}, 'Lỡ chuyển rồi mà chưa thấy mở khóa thì bạn gửi mã đơn này cho thầy.'), el('div', { class: 'intro__actions' }, linkButton(plansPath, 'Chọn gói học'), zaloLink('Nhắn Zalo cho thầy'))), more())];
}

function pendingView(order, redraw) {
  setTitle('Chuyển khoản');
  const help = el('div', {});
  const late = () => { if (help.children.length === 0) help.append(el('section', { class: 'panel' }, el('h2', {}, 'Đã chuyển mà chưa thấy mở?'), el('p', {}, 'Bạn gửi mã đơn ', el('b', {}, order.code), ' và ảnh chụp giao dịch cho thầy, thầy mở giúp.'), contactBox('Nhắn thầy qua'))); };
  const wait = new Date(order.created_at).getTime() + LATE - Date.now();
  if (wait <= 0 || order.is_checking) late(); else setTimeout(late, wait);
  const checking = el('div', {});
  const showChecking = (isChecking) => { if (isChecking && checking.children.length === 0) { checking.append(alertBox('Ngân hàng đã báo có tiền nhưng chưa khớp với đơn. Thầy đang xem và sẽ mở giúp bạn, bạn không cần chuyển lại.')); late(); } };
  showChecking(order.is_checking);
  const watch = watchOrder(() => getOrder(order.code), (next) => { showChecking(next.is_checking); if (next.state === 'pending') return false; redraw(next); return true; });
  return [section(el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Quét mã để trả tiền'), el('p', { class: 'lead' }, `Mở app ngân hàng, quét mã QR rồi xác nhận. Đơn giữ đến ${formatDateTime(order.expires_at)}.`))),
    order.is_test ? alertBox('Đây là đơn thử. Đừng chuyển tiền thật, hãy tạo giao dịch giả trong Test mode của SePay.') : null, checking, el('section', { class: 'panel' }, payBox(order), watch),
    el('section', { class: 'panel' }, el('h2', {}, `Đơn ${order.code}`), lines(order), el('div', { class: 'intro__actions' }, linkButton(plansPath, 'Chọn lại gói', 'button--plain'),
      actionButton('Hủy đơn', async () => { await cancelOrder(order.code); redraw(await getOrder(order.code)); }, { variant: 'button--plain', confirm: { title: 'Hủy đơn này?', body: 'Nếu bạn đã chuyển khoản rồi thì đừng hủy, chờ thêm vài phút nhé.', accept: 'Hủy đơn' } }))),
    shareBox(order), help, more())];
}

const view = (order, redraw) => (order.state === 'pending' ? pendingView(order, redraw) : order.state === 'paid' ? openedView(order) : closedView(order));

await runPage(async () => {
  const main = document.getElementById('main');
  const redraw = (order) => { main.replaceChildren(...view(order, redraw)); const title = main.querySelector('h1'); title.tabIndex = -1; title.focus(); scrollTo({ top: 0, behavior: 'instant' }); };
  return view(await getOrder(code), redraw);
});
