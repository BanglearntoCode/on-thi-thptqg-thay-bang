/** Mục Đơn hàng của quản trị: giao dịch cần xem, đơn cần liên hệ, đơn đã trả, doanh thu. Mọi việc đều ghi lý do. */
import { el } from '../components/dom.js';
import { actionButton, alertBox, askConfirm, badge, download, emptyState, field } from '../components/ui.js';
import { attachPayment, closePayment, contactedOrder, getRevenue, listShopOrders, openOrder, refundOrder } from '../repositories/shop-repository.js';
import { formatDateTime, formatNumber } from '../services/format.js';
import { lastDay, lineText, money, ORDER_STATES, revenueCsv, subjectName } from '../services/shop-service.js';

const VIEWS = [['review', 'Cần xem'], ['contact', 'Cần liên hệ'], ['pending', 'Đang chờ'], ['paid', 'Đã trả'], ['all', 'Mọi đơn'], ['revenue', 'Doanh thu']];
const REASONS = {
  unknown_code: 'Có tiền tố TBKH nhưng không khớp đơn nào', short: 'Chuyển thiếu hoặc chia nhiều lần, chưa mở', over: 'Chuyển thừa, đã mở khóa', too_late: 'Đơn quá hạn từ 7 ngày, chưa mở',
  already_paid: 'Đơn đã trả rồi mà nhận thêm tiền', term_over: 'Hạn trọn khóa đã qua, chưa mở', no_account: 'Tài khoản người mua không còn',
};
const ACTIONS = { attach: 'Ghép giao dịch', close: 'Xem giao dịch', open: 'Mở tay', refund: 'Hoàn tiền', contact: 'Liên hệ' };

/** Hộp hỏi lý do, kèm ô khác nếu cần. Trả về null khi bấm Quay lại. */
async function ask({ title, text, accept, inputs = {} }) {
  const reason = el('input', { type: 'text', maxlength: 300 });
  const ok = await askConfirm({ title, accept, body: el('div', { class: 'form' }, el('p', {}, text), Object.values(inputs), field('Lý do', reason, 'Ghi để sau này xem lại, ví dụ "Em gõ thiếu nội dung".')) });
  return ok ? reason.value : null;
}

function orderCard(order, run) {
  const states = { paid: 'active', pending: 'doing' };
  const open = async () => {
    const received = el('input', { type: 'number', min: 0, step: 1000, inputmode: 'numeric', value: order.total });
    const reason = await ask({ title: `Mở tay đơn ${order.code}?`, text: 'Khóa học mở ngay như khi nhận đủ tiền.', accept: 'Mở khóa', inputs: { received: field('Số tiền đã nhận', received, 'Chưa nhận thì ghi 0.') } });
    if (reason !== null) await run(() => openOrder(order.code, received.value === '' ? null : Number(received.value), reason));
  };
  const refund = async () => {
    const choice = (value, label) => el('label', { class: 'field--inline' }, el('input', { type: 'radio', name: 'thu-quyen', value }), label);
    const options = el('fieldset', { class: 'field' }, el('legend', {}, 'Quyền học của đơn này'), choice('giu', 'Giữ quyền học'), choice('thu', 'Thu quyền đơn này đã mở'));
    const reason = await ask({ title: `Đã hoàn tiền đơn ${order.code}?`, text: `Web không chuyển tiền. Bạn hoàn ${money(order.received)} ở ngân hàng trước rồi mới bấm. Quyền có từ lớp, mã học hay đơn khác không bị đụng tới.`, accept: 'Đã hoàn tiền', inputs: { options } });
    if (reason !== null) await run(() => refundOrder(order.code, { thu: true, giu: false }[options.querySelector(':checked')?.value] ?? null, reason));
  };
  const contacted = async () => {
    const reason = await ask({ title: 'Đã liên hệ với học sinh?', text: 'Đơn rời khỏi mục Cần liên hệ.', accept: 'Đã liên hệ' });
    if (reason !== null) await run(() => contactedOrder(order.code, reason));
  };
  return el('article', { class: 'panel order-card', 'data-don': order.code }, el('div', { class: 'overview__head' }, el('h3', {}, order.code), badge(ORDER_STATES[order.state], states[order.state] ?? ''), order.is_test ? badge('Đơn thử', 'locked') : null, order.needs_contact ? badge('Cần liên hệ', 'danger') : null),
    el('p', {}, el('b', {}, order.buyer || 'Tài khoản đã xóa'), order.email ? `, ${order.email}` : ''),
    el('p', {}, order.items.map(lineText).join('; '), ': ', el('b', {}, money(order.total)), order.received !== null && order.received !== order.total ? `, thật nhận ${money(order.received)}` : ''),
    el('p', { class: 'hint' }, `Tạo ${formatDateTime(order.created_at)}${order.paid_at ? `, trả ${formatDateTime(order.paid_at)}` : `, hạn ${formatDateTime(order.expires_at)}`}`),
    order.grants.length + order.payments.length + order.events.length > 0 ? el('details', {}, el('summary', {}, 'Quyền đã mở, giao dịch, nhật ký'), el('ul', {},
      order.grants.map((grant) => el('li', {}, `${subjectName(grant.subject)}: ${grant.until ? `đến hết ${lastDay(grant.until)}` : 'vô hạn'}${grant.is_longer ? ' (đã có sẵn hoặc đã thu)' : ''}`)),
      order.payments.map((payment) => el('li', {}, `Giao dịch ${payment.id}${payment.mode === 'test' ? ' (thử)' : ''}: ${money(payment.amount)}, ${formatDateTime(payment.paid_at)}, mã ngân hàng ${payment.reference || 'không có'}${payment.reason ? `. ${REASONS[payment.reason]}` : ''}`)),
      order.events.map((event) => el('li', {}, `${formatDateTime(event.created_at)}, ${event.actor ?? 'quản trị'}: ${ACTIONS[event.action] ?? event.action}. ${event.detail}. Lý do: ${event.reason}`)))) : null,
    el('div', { class: 'intro__actions' }, ['pending', 'expired', 'cancelled'].includes(order.state) ? actionButton('Mở tay', open, { variant: 'button--small button--plain' }) : null,
      order.needs_contact && order.state === 'paid' ? actionButton('Đã liên hệ', contacted, { variant: 'button--small' }) : null, order.state === 'paid' ? actionButton('Đã hoàn tiền', refund, { variant: 'button--small button--plain' }) : null));
}

function paymentCard(payment, run) {
  const isOpened = payment.reason === 'over';
  const attach = async () => {
    const input = el('input', { type: 'text', autocomplete: 'off', maxlength: 14, value: payment.order?.state !== 'paid' ? payment.order?.code : '' });
    const reason = await ask({ title: `Ghép ${money(payment.amount)} vào đơn`, text: 'Đơn được mở ngay, kể cả khi số tiền chưa đủ.', accept: 'Ghép và mở khóa', inputs: { input: field('Mã đơn', input, 'Bắt đầu bằng TBKH, học sinh thấy ở trang thanh toán.') } });
    if (reason !== null) await run(() => attachPayment(payment, input.value, reason));
  };
  const close = async () => {
    const reason = await ask({ title: 'Đã xử lý xong giao dịch này?', text: 'Web chỉ ghi lại, không mở thêm khóa và không chuyển tiền.', accept: 'Đã xử lý' });
    if (reason !== null) await run(() => closePayment(payment, reason));
  };
  return el('article', { class: 'panel order-card', 'data-giao-dich': payment.id }, el('div', { class: 'overview__head' }, el('h3', {}, money(payment.amount)), badge(REASONS[payment.reason], isOpened ? '' : 'danger'), payment.mode === 'test' ? badge('Giao dịch thử', 'locked') : null),
    el('p', {}, `${formatDateTime(payment.paid_at)}, mã đơn ghi trong nội dung: ${payment.code ?? 'không đọc được'}, mã ngân hàng: ${payment.reference || 'không có'}`),
    payment.order ? el('p', {}, `Đơn ${payment.order.code} của ${payment.order.buyer || 'tài khoản đã xóa'}: ${money(payment.order.total)}, ${ORDER_STATES[payment.order.state].toLowerCase()}`) : null,
    el('div', { class: 'intro__actions' }, isOpened ? null : actionButton('Ghép vào đơn', attach, { variant: 'button--small' }), actionButton('Đã xử lý xong', close, { variant: 'button--small button--plain' })));
}

async function revenueView() {
  const { months, rows } = await getRevenue();
  if (months.length === 0) return [emptyState('Chưa có doanh thu', 'Đơn thử không tính vào đây.')];
  return [el('div', { class: 'table-scroll' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, ['Tháng', 'Số đơn', 'Đã nhận', 'Đã hoàn'].map((label) => el('th', { scope: 'col' }, label)))),
    el('tbody', {}, months.map((item) => el('tr', {}, el('th', { scope: 'row' }, item.month.split('-').reverse().join('/')), el('td', {}, formatNumber(item.orders)), el('td', {}, money(item.amount)), el('td', {}, money(item.refunded))))))),
    el('p', { class: 'hint' }, 'Đã nhận không gồm đơn đã hoàn tiền. Đơn thử không tính.'), el('button', { type: 'button', class: 'button', onclick: () => download('doanh-thu.csv', revenueCsv(rows)) }, 'Tải CSV')];
}

export const ordersTab = async () => {
  const state = { view: sessionStorage.getItem('on-thi-don-hang') ?? 'review', search: '', offset: 0 };
  const nav = el('div', { class: 'tabs', role: 'tablist' });
  const list = el('div', { 'aria-live': 'polite' });
  const load = async () => {
    sessionStorage.setItem('on-thi-don-hang', state.view);
    const asked = `${state.view}|${state.search}|${state.offset}`;
    try {
      const page = await listShopOrders({ ...state, view: state.view === 'revenue' ? 'review' : state.view });
      const body = state.view === 'revenue' ? await revenueView() : null;
      if (asked !== `${state.view}|${state.search}|${state.offset}`) return;
      nav.replaceChildren(...VIEWS.map(([key, label]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(key === state.view), onclick: () => { Object.assign(state, { view: key, offset: 0 }); load(); } }, page.counts[key] > 0 ? `${label} (${formatNumber(page.counts[key])})` : label)));
      const run = async (action) => { await action(); await load(); };
      const items = page.payments ?? page.orders ?? [];
      const move = (step) => { state.offset += step * page.page; load(); };
      list.replaceChildren(...(body ?? [...(items.length === 0 ? [emptyState(state.view === 'review' ? 'Không có giao dịch nào cần xem' : 'Không có đơn nào')] : items.map((item) => (page.payments ? paymentCard(item, run) : orderCard(item, run)))),
        state.offset > 0 || items.length === page.page ? el('div', { class: 'pager' }, el('button', { type: 'button', class: 'button button--plain', disabled: state.offset === 0, onclick: () => move(-1) }, 'Trang trước'), el('button', { type: 'button', class: 'button button--plain', disabled: items.length < page.page, onclick: () => move(1) }, 'Trang sau')) : '']));
    } catch (error) {
      if (error.status === undefined) console.error(error);
      list.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  let timer;
  const search = el('input', { type: 'search', placeholder: 'Mã đơn, tên hoặc email', oninput: (event) => { clearTimeout(timer); timer = setTimeout(() => { Object.assign(state, { search: event.target.value, offset: 0 }); if (['review', 'revenue'].includes(state.view)) state.view = 'all'; load(); }, 400); } });
  await load();
  return [nav, field('Tìm đơn', search), list];
};
