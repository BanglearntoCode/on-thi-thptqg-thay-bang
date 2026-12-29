/** Khối "Nhận xét" cạnh điểm: lời nhận xét và ba dòng Làm tốt, Mất điểm ở, Làm ngay. */
import { el } from './dom.js';

const line = (label, text) => (text ? el('div', {}, el('dt', {}, label), el('dd', {}, text)) : null);

export const remarkBlock = (remark) => el('div', { class: 'remark' }, el('p', { class: 'remark__label' }, 'Nhận xét'), el('h2', {}, remark.title), el('p', {}, remark.text),
  el('dl', {}, line('Làm tốt', remark.strong), line('Mất điểm ở', remark.lost), line('Làm ngay', remark.next)));

/** Danh sách đủ các phần, đóng sẵn. parts: [{ title, note }]. */
export const partList = (parts) => el('ul', { class: 'next-up__list' }, parts.map((part) => el('li', {}, el('b', {}, part.title), el('span', {}, part.note))));
export const allParts = (parts) => (parts.length === 0 ? null : el('details', { class: 'next-up__all' }, el('summary', {}, 'Xem từng phần'), partList(parts)));
