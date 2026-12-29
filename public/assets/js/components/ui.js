/** Các mảnh giao diện nhỏ dùng ở nhiều trang. */
import { el, icon, siteUrl } from './dom.js';

export const linkButton = (path, label, variant = '') => el('a', { class: `button ${variant}`.trim(), href: siteUrl(path) }, label);
export const badge = (label, kind = '') => el('span', { class: `badge ${kind ? `badge--${kind}` : ''}`.trim() }, label);
export const lockedBadge = (label) => el('span', { class: 'badge badge--locked' }, icon('lock', 'icon icon--tiny'), label);
export const emptyState = (title, text, ...actions) => el('div', { class: 'empty' }, el('p', { class: 'empty__title' }, title), text ? el('p', {}, text) : null, ...actions);
export const alertBox = (text, kind = 'warning') => el('p', { class: `alert alert--${kind}`, role: kind === 'error' ? 'alert' : 'status' }, text);

export const breadcrumb = (items) => el('nav', { class: 'breadcrumb', 'aria-label': 'Vị trí trang' }, el('ol', {}, items.map(([label, path]) =>
  el('li', {}, path ? el('a', { href: siteUrl(path) }, label) : el('span', { 'aria-current': 'page' }, label)))));

/** Không tải được danh sách khóa: nói rõ là lỗi tải, không phải là chưa có khóa. */
export const catalogError = (retry) => el('div', { class: 'alert alert--error', role: 'alert' }, 'Chưa tải được khóa học. ', el('button', { type: 'button', class: 'link-button', onclick: retry }, 'Thử lại'));

/** Thanh tiến độ có mẫu số rõ ràng. */
export const progress = (done, total, unit) => el('div', { class: 'progress' },
  el('div', { class: 'progress__bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done, 'aria-label': unit, vars: { '--done': `${total > 0 ? (done / total) * 100 : 0}%` } }),
  el('span', {}, total > 0 ? `${done}/${total} ${unit}` : 'Chưa có bài nào mở'));

/** Nút chạy một việc bất đồng bộ: khóa lúc đang chạy, hiện lỗi ngay cạnh nút. */
export function actionButton(label, action, { variant = '', confirm } = {}) {
  const message = el('span', { class: 'action__error', role: 'alert' });
  const button = el('button', { type: 'button', class: `button ${variant}`.trim(), onclick: async () => {
    if (confirm && !(await askConfirm(confirm))) return;
    button.disabled = true;
    message.textContent = '';
    try {
      await action();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  } }, label);
  return el('span', { class: 'action' }, button, message);
}

export function askConfirm({ title, body, accept = 'Đồng ý', cancel = 'Quay lại' }) {
  return new Promise((resolve) => {
    const dialog = el('dialog', { class: 'dialog', 'aria-label': title, onclose: () => { dialog.remove(); resolve(dialog.returnValue === 'yes'); } },
      el('h2', {}, title), typeof body === 'string' ? el('p', {}, body) : body,
      el('div', { class: 'dialog__actions' },
        el('button', { type: 'button', class: 'button button--plain', onclick: () => dialog.close('') }, cancel),
        el('button', { type: 'button', class: 'button', onclick: () => dialog.close('yes') }, accept)));
    document.body.append(dialog);
    dialog.showModal();
  });
}

export const field = (label, control, hint) => el('label', { class: 'field' }, el('span', {}, label), control, hint ? el('small', {}, hint) : null);
export const selectBox = (attributes, options, value = '') => el('select', attributes, options.map(([key, label]) => el('option', { value: key, selected: key === value }, label)));

/** Tab dạng liên kết theo hash, nên tải lại trang vẫn giữ tab. */
export function hashTabs(tabs, render) {
  const nav = el('div', { class: 'tabs', role: 'tablist' });
  const panel = el('div', { class: 'tab-panel', role: 'tabpanel', id: 'tab-panel' });
  const draw = () => {
    const current = tabs.find(([key]) => `#${key}` === location.hash) ?? tabs[0];
    nav.replaceChildren(...tabs.map(([key, label]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(key === current[0]), 'aria-controls': 'tab-panel',
      onclick: () => { history.replaceState(null, '', `#${key}`); draw(); } }, label)));
    render(current[0], panel);
  };
  addEventListener('hashchange', draw);
  draw();
  return [nav, panel];
}

/** Tab nhỏ bên trong một mục, không ghi lên địa chỉ. tabs: [[mã, tên, hàm trả về nội dung]]. */
export function innerTabs(tabs, start, onChange) {
  const nav = el('div', { class: 'tabs', role: 'tablist' });
  const panel = el('div', { class: 'tab-panel', role: 'tabpanel', id: 'inner-panel' });
  const draw = (key) => {
    const current = tabs.find(([code]) => code === key) ?? tabs[0];
    nav.replaceChildren(...tabs.map(([code, label]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(code === current[0]), 'aria-controls': 'inner-panel', onclick: () => { onChange?.(code); draw(code); nav.querySelector('[aria-selected=true]').focus(); } }, label)));
    panel.replaceChildren(...[current[2]()].flat().filter(Boolean));
  };
  draw(start);
  return [nav, panel];
}

/** Trang chính của một khu: mục đang mở lấy từ #hash, menu nằm ở khung nên ở đây chỉ vẽ nội dung. Trả về hàm vẽ lại. */
export function hashPages(keys, render) {
  const draw = (event) => {
    const key = location.hash.slice(1);
    render(keys.includes(key) ? key : keys[0]);
    if (event) scrollTo({ top: 0, behavior: 'instant' });
  };
  addEventListener('hashchange', draw);
  draw();
  return draw;
}

/** Lưu một đoạn chữ thành tệp trên máy người dùng. */
export function download(name, text) {
  const address = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = el('a', { download: name });
  link.href = address;
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 1000);
}
