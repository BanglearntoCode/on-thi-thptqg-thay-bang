/** Nhãn phân biệt đề miễn phí với đề trong khóa, dùng chung cho danh sách, trang giới thiệu và phòng thi. */
import { programFreeCodes } from '../services/program-service.js';
import { loadFreeCodes } from '../services/trial-service.js';
import { el } from './dom.js';
import { badge } from './ui.js';

export const accessTag = (isFree) => (isFree ? badge('Miễn phí', 'free') : badge('Trong khóa', 'course'));

/** Nhãn của một đề khi chỉ biết mã: khung trống, tự điền khi tải xong. Chưa biết đề nào miễn phí thì để trống. program: đề của kỳ thi riêng. */
export function examTag(code, { program = false } = {}) {
  if (!code) return null;
  const host = el('span', { class: 'exam-tag' });
  (program ? programFreeCodes() : loadFreeCodes()).then((codes) => { if (codes) host.replaceChildren(accessTag(codes.has(code))); });
  return host;
}
