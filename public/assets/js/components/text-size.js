/** Cỡ chữ của đề, ba mức, nhớ trên máy. --pt dùng cho câu dạng ảnh và công thức, --doc nhân với cỡ chữ thường của bài đọc và câu hỏi. */
import { el } from './dom.js';

const SIZES = [[1.2, 0.9375], [1.4, 1], [1.7, 1.2]];
const KEY = 'on-thi-co-chu';
const read = () => { try { const saved = Number(localStorage.getItem(KEY)); return SIZES.findIndex(([pt]) => pt === saved); } catch { return -1; } };
const level = () => { const index = read(); return index < 0 ? 1 : index; };
const apply = (index) => {
  document.documentElement.style.setProperty('--pt', `${SIZES[index][0]}px`);
  document.documentElement.style.setProperty('--doc', SIZES[index][1]);
};
apply(level());

/** Hai nút đổi cỡ chữ. */
export function sizeControl() {
  const step = (offset) => {
    const index = Math.min(Math.max(level() + offset, 0), SIZES.length - 1);
    try { localStorage.setItem(KEY, SIZES[index][0]); } catch { /* bộ nhớ đầy hoặc bị tắt */ }
    apply(index);
    draw(index);
  };
  const smaller = el('button', { type: 'button', class: 'button button--small button--plain', 'aria-label': 'Chữ nhỏ hơn', onclick: () => step(-1) }, 'A−');
  const larger = el('button', { type: 'button', class: 'button button--small button--plain', 'aria-label': 'Chữ to hơn', onclick: () => step(1) }, 'A+');
  const draw = (index) => { smaller.disabled = index === 0; larger.disabled = index === SIZES.length - 1; };
  draw(level());
  return el('span', { class: 'size-control', role: 'group', 'aria-label': 'Cỡ chữ của đề' }, smaller, larger);
}
