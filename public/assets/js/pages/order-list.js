/** "Đơn của tôi" ở Trang cá nhân. Chưa có đơn nào thì không hiện. */
import { el, siteUrl } from '../components/dom.js';
import { badge } from '../components/ui.js';
import { listOrders } from '../repositories/shop-repository.js';
import { formatDateTime } from '../services/format.js';
import { checkoutPath } from '../services/navigation.js';
import { lineText, money, ORDER_STATES } from '../services/shop-service.js';

export function orderList() {
  const host = el('section', { class: 'panel', id: 'don-cua-toi', hidden: true });
  listOrders().then((orders) => {
    if (orders.length === 0) return;
    host.append(el('h2', {}, 'Đơn của tôi'), el('ul', { class: 'order-list' }, orders.map((order) => el('li', {}, el('div', {}, el('b', {}, order.items.map(lineText).join('; ')), el('p', { class: 'hint' }, `${order.code}, ${money(order.total)}, ${formatDateTime(order.created_at)}`)),
      el('div', { class: 'order-list__side' }, badge(ORDER_STATES[order.state], { paid: 'active', pending: 'doing' }[order.state] ?? ''), el('a', { href: siteUrl(checkoutPath(order.code)) }, order.state === 'pending' ? 'Trả tiền' : 'Xem đơn'))))));
    host.hidden = false;
    if (location.hash === '#don-cua-toi') host.scrollIntoView();
  }, () => {});
  return host;
}
