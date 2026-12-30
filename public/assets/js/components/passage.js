/** Ngữ liệu dùng chung của một nhóm câu: bài đọc bên trái trên máy tính, gập lại được trên điện thoại. */
import { contentView } from './content-view.js';
import { el } from './dom.js';
import { highlighter } from './highlighter.js';

/** Các khối thuộc đoạn [n]: từ khối mở đầu bằng "[n]" tới trước đoạn kế tiếp. */
export function paragraphNodes(body, number) {
  const nodes = [...body.children];
  const startsWith = (node) => /^\s*\[(\d+)\]/.exec(node.textContent)?.[1];
  const from = nodes.findIndex((node) => startsWith(node) === String(number));
  if (from < 0) return [];
  const to = nodes.findIndex((node, index) => index > from && startsWith(node) !== undefined);
  return nodes.slice(from, to < 0 ? undefined : to);
}

/** members: số câu dùng chung ngữ liệu. withTools: có nút tô sáng. evidence: { paragraph } để chỉ đoạn căn cứ. */
export function passageView(context, media, { members = [], withTools = false, evidence = null } = {}) {
  const content = contentView(context.content, media);
  const text = members.length > 1 ? `Dùng cho câu ${members[0]} đến ${members.at(-1)}` : 'Ngữ liệu của câu';
  if (evidence?.paragraph !== undefined && evidence?.paragraph !== null) for (const node of paragraphNodes(content.querySelector('.content__body'), evidence.paragraph)) node.classList.add('is-evidence');
  return el('details', { class: 'passage', open: true }, el('summary', {}, text), withTools ? highlighter(context.id, content) : null, el('div', { class: 'passage__text sheet' }, content));
}
