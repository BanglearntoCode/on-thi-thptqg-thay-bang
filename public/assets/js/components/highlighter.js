/** Tô sáng đoạn chữ trong bài đọc. Dùng CSS Custom Highlight nên không sửa DOM; chỉ lưu trên máy này. Trình duyệt không hỗ trợ thì trả về null, không hiện nút. */
import { MARK_PREFIX } from '../services/attempt-session.js';
import { el, icon } from './dom.js';

const NAME = 'on-thi-to-sang';
const canMark = () => typeof Highlight === 'function' && Boolean(globalThis.CSS?.highlights);

/** Vị trí tính theo số chữ từ đầu đoạn, nên cỡ chữ và cách xuống dòng đổi vẫn đúng chỗ. */
function toRange(block, start, end) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let at = 0;
  let opened = false;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!opened && at + node.length > start) { range.setStart(node, start - at); opened = true; }
    if (opened && at + node.length >= end) { range.setEnd(node, end - at); return range; }
    at += node.length;
  }
  return null;
}
const offsetIn = (block, node, offset) => { const range = document.createRange(); range.selectNodeContents(block); range.setEnd(node, offset); return range.toString().length; };

/** id: mã ngữ liệu. root: phần tử chứa các đoạn của bài đọc. */
export function highlighter(id, root) {
  if (!canMark()) return null;
  const key = MARK_PREFIX + id;
  let marks = [];
  try { marks = JSON.parse(localStorage.getItem(key)) ?? []; } catch { /* bộ nhớ hỏng hoặc bị tắt */ }
  const blocks = () => [...(root.querySelector('.content__body')?.children ?? [])];
  const draw = () => {
    const list = blocks();
    const ranges = marks.map(([block, start, end]) => list[block] && toRange(list[block], start, end)).filter(Boolean);
    if (ranges.length > 0) CSS.highlights.set(NAME, new Highlight(...ranges)); else CSS.highlights.delete(NAME);
    clear.hidden = marks.length === 0;
  };
  const store = () => { try { if (marks.length > 0) localStorage.setItem(key, JSON.stringify(marks)); else localStorage.removeItem(key); } catch { /* bộ nhớ bị tắt */ } draw(); };
  const add = () => {
    const selection = getSelection();
    if (selection.rangeCount === 0 || selection.isCollapsed) { hint.textContent = 'Bôi đen một đoạn trong bài rồi bấm Tô sáng.'; return; }
    hint.textContent = '';
    const range = selection.getRangeAt(0);
    blocks().forEach((block, index) => {
      if (!range.intersectsNode(block)) return;
      const start = block.contains(range.startContainer) ? offsetIn(block, range.startContainer, range.startOffset) : 0;
      const end = block.contains(range.endContainer) ? offsetIn(block, range.endContainer, range.endOffset) : block.textContent.length;
      if (end > start) marks.push([index, start, end]);
    });
    marks = marks.slice(-200);
    selection.removeAllRanges();
    store();
  };
  const hint = el('span', { class: 'hint', role: 'status' });
  // Bấm nút không được làm mất đoạn đang bôi đen.
  const mark = el('button', { type: 'button', class: 'button button--small button--plain', onpointerdown: (event) => event.preventDefault(), onclick: add }, icon('marker', 'icon icon--small'), 'Tô sáng');
  const clear = el('button', { type: 'button', class: 'link-button', onclick: () => { marks = []; store(); } }, 'Xóa tô sáng');
  // Công thức vẽ xong sau thì chữ trong đoạn đổi, phải tính lại chỗ tô.
  new MutationObserver(draw).observe(root, { childList: true, subtree: true });
  draw();
  return el('div', { class: 'passage__tools' }, mark, clear, hint);
}
