/** Hướng dẫn mở website bằng Chrome hoặc Safari khi đang ở trong Zalo, Facebook, Messenger. */
import { el } from './dom.js';

/** address: địa chỉ cần mở lại ở trình duyệt. */
export function embeddedNotice({ app, browser }, address) {
  const link = el('input', { type: 'text', readonly: true, value: address, 'aria-label': 'Địa chỉ trang này', onfocus: () => link.select() });
  const status = el('p', { class: 'hint', role: 'status' });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      status.textContent = `Đã sao chép. Bạn mở ${browser} rồi dán vào ô địa chỉ.`;
    } catch {
      link.focus();
      status.textContent = 'Bạn giữ ngón tay vào ô địa chỉ rồi chọn Sao chép.';
    }
  };
  return el('div', { class: 'alert alert--warning embedded' },
    el('p', {}, el('b', {}, `Bạn đang mở website trong ${app}. Google không cho đăng nhập ở đây.`)),
    el('ol', {}, el('li', {}, `Bấm nút ba chấm hoặc nút chia sẻ ở góc màn hình của ${app}.`), el('li', {}, `Chọn mở bằng ${browser} hoặc mở bằng trình duyệt.`), el('li', {}, `Đăng nhập Google trong ${browser}.`)),
    el('p', {}, `Không thấy lựa chọn đó thì sao chép địa chỉ dưới đây và dán vào ${browser}.`),
    el('div', { class: 'embedded__copy' }, link, el('button', { type: 'button', class: 'button button--small', onclick: copy }, 'Sao chép')), status);
}
