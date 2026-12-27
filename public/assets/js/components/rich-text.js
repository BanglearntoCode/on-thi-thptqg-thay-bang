/**
 * Chữ có định dạng trong đề đọc hiểu. Chỉ năm thẻ b, i, u, sup, br được vẽ, không nhận thuộc tính;
 * mọi thứ khác hiện nguyên thành chữ, nên dữ liệu không chèn được mã.
 */
import { el } from './dom.js';

const TOKEN = /(<\/?(?:b|i|u|sup|br)>|\{\{\d+\}\})/;
const ENTITIES = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': '\u00a0', '&amp;': '&' };
const decode = (text) => text.replace(/&(?:lt|gt|quot|#39|nbsp|amp);/g, (entity) => ENTITIES[entity]);

/** blank(number): phần tử thay cho ô trống {{number}}. */
export function richText(html, blank) {
  const root = document.createDocumentFragment();
  const stack = [root];
  for (const token of String(html ?? '').split(TOKEN)) {
    const [, closing, tag] = /^<(\/?)(\w+)>$/.exec(token) ?? [];
    const number = /^\{\{(\d+)\}\}$/.exec(token)?.[1];
    if (tag === 'br') stack.at(-1).append(el('br'));
    else if (tag && !closing) {
      const node = el(tag);
      stack.at(-1).append(node);
      stack.push(node);
    } else if (tag) {
      if (stack.length > 1 && stack.at(-1).localName === tag) stack.pop();
    } else if (number && blank) stack.at(-1).append(blank(Number(number)));
    else if (token) stack.at(-1).append(decode(token));
  }
  return root;
}

export const plainText = (html) => decode(String(html ?? '').replace(/<br>/g, ' ').replace(/<\/?(?:b|i|u|sup)>/g, ''));
/** Các thẻ không được phép, để báo lỗi khi quản trị sửa lời giải. */
export const forbiddenTags = (html) => html.replace(/<\/?(?:b|i|u|sup|br)>/g, '').match(/<\/?[a-z!][^>]*>?/gi) ?? [];
