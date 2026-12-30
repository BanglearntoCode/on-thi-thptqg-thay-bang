/** Màn hình hướng dẫn trước khi thi: mỗi dạng câu một câu thử tự soạn, chấm ngay trên máy, không tính điểm và không gửi đi đâu. */
import { QUESTION_TYPE_LABELS } from '../config/site.js';
import { el } from './dom.js';
import { programQuestion } from './program-question.js';

const text = (value) => [{ kind: 'text', text: value }];
const parts = (kind, list) => Object.entries(list).map(([key, value]) => ({ kind, key, content: value === null ? null : text(value) }));

const SAMPLES = {
  single_choice: { how: 'Chọn đúng một phương án.', stem: text('Số nào là số chẵn?'), parts: parts('option', { A: '3', B: '8', C: '11', D: '15' }), answer: { option: 'B' } },
  multiple_choice: { how: 'Có thể có nhiều phương án đúng. Chọn thiếu hay chọn thừa đều không được tính.', stem: text('Những số nào chia hết cho 5?'), parts: parts('option', { A: '10', B: '12', C: '25', D: '31' }), answer: { options: ['A', 'C'] } },
  true_false_group: { how: 'Chọn Đúng hoặc Sai cho từng ý. Phải đúng mọi ý thì câu mới được tính.', stem: text('Xét các phát biểu sau về một tuần lễ.'), parts: parts('statement', { a: 'Một tuần có 7 ngày.', b: 'Hai tuần có 12 ngày.' }), answer: { statements: { a: true, b: false } } },
  fill_blank: { how: 'Bấm vào ô rồi gõ câu trả lời.', stem: text('Kết quả của phép tính $12+8$ là [[1]].'), parts: parts('blank', { 1: null }), answer: { blanks: { 1: '20' } } },
  drag_drop: { how: 'Kéo thẻ thả vào ô. Không kéo được thì bấm thẻ rồi bấm ô. Có thể có thẻ thừa.', stem: text('Một giờ có [[1]] phút. Một phút có [[2]] giây, một ngày có [[3]] giờ.'), reuse_options: true, parts: [...parts('blank', { 1: null, 2: null, 3: null }), ...parts('option', { c1: '60', c2: '24', c3: '100' })], answer: { blanks: { 1: 'c1', 2: 'c1', 3: 'c2' } } },
};
const canonical = (value) => (Array.isArray(value) ? `[${value.toSorted().map(canonical)}]` : value && typeof value === 'object' ? `{${Object.keys(value).sort().map((key) => `${key}:${canonical(value[key])}`)}}` : JSON.stringify(typeof value === 'string' ? value.trim() : value));
const same = (a, b) => canonical(a) === canonical(b);

function sample(type) {
  const { how, answer: key, ...rest } = SAMPLES[type];
  const question = { id: `thu-${type}`, type, answer: {}, media: {}, ...rest };
  const result = el('p', { class: 'guide__result', role: 'status' });
  const host = el('div', {});
  const draw = () => host.replaceChildren(programQuestion(question, (value, { redraw } = {}) => { question.answer = value; result.textContent = ''; if (redraw) draw(); }));
  draw();
  const check = () => { result.textContent = same(question.answer, key) ? 'Đúng rồi. Em đã biết cách trả lời dạng này.' : 'Chưa đúng, em thử lại nhé.'; };
  return el('li', { class: 'guide__item' }, el('h3', {}, QUESTION_TYPE_LABELS[type]), el('p', {}, how), host, el('div', { class: 'guide__check' }, el('button', { type: 'button', class: 'button button--small button--plain', onclick: check }, 'Kiểm tra'), result));
}

export const programGuide = (types, { open = true } = {}) => el('details', { class: 'panel guide', open }, el('summary', {}, 'Làm thử từng dạng câu (không tính điểm)'), el('ol', {}, types.map(sample)));
