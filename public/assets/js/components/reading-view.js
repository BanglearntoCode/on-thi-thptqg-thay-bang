/** Bài đọc và câu hỏi của đề đọc hiểu: khi làm bài và khi xem lại. */
import { solutionView } from './content-view.js';
import { el, icon } from './dom.js';
import { answerInput, answerReview, imageStem } from './image-question.js';
import { plainText, richText } from './rich-text.js';

const TAGS = { title: 'h2', heading: 'h3', source: 'p', bullet: 'li', paragraph: 'p' };

/** blank(number): phần tử cho ô trống. Các gạch đầu dòng liền nhau nằm chung một danh sách. */
export function passageBody(passage, blank) {
  const body = el('div', { class: 'passage__text', lang: 'en' });
  for (const block of passage.blocks) {
    const node = el(TAGS[block.type] ?? 'p', { class: `passage__${block.type}` }, richText(block.html, blank));
    if (block.p) node.prepend(el('span', { class: 'passage__number', 'aria-label': `Đoạn ${block.p}` }, block.p));
    if (block.type !== 'bullet') body.append(node);
    else if (body.lastElementChild?.localName === 'ul') body.lastElementChild.append(node);
    else body.append(el('ul', { class: 'passage__bullets' }, node));
  }
  return body;
}

export function questionStem(question) {
  if (question.content) return imageStem(question);
  if (question.arrange) {
    const { intro, items, outro } = question.arrange;
    return el('div', { class: 'reading-stem', lang: 'en' },
      intro ? el('p', {}, richText(intro)) : null,
      el('ol', { class: 'arrange' }, items.map((item) => el('li', {}, el('b', {}, `${item.id}.`), el('span', {}, richText(item.html))))),
      outro ? el('p', {}, richText(outro)) : null);
  }
  return question.stem_html ? el('p', { class: 'reading-stem', lang: 'en' }, richText(question.stem_html)) : null;
}

/** Phương án ngắn xếp bốn cột, vừa thì hai cột, dài thì một cột. */
export function optionColumns(options) {
  const longest = Math.max(...options.map((option) => plainText(option.html).length));
  return longest <= 10 ? 4 : longest <= 36 ? 2 : 1;
}

const optionList = (question, className, children) => el('div', { class: `options options--${optionColumns(question.options)} ${className}`.trim() }, children);

/** Vẽ một lần; gọi draw(choice) mỗi khi lựa chọn đổi, nên không mất vị trí con trỏ bàn phím. */
export function optionInputs(question, label, choice, onChoose, { type, onFocus } = {}) {
  if (question.content) return answerInput(type, question, label, choice, onChoose, onFocus);
  const inputs = question.options.map((option) => el('input', { type: 'radio', name: `cau-${question.id}`, value: option.id, onchange: () => onChoose(option.id) }));
  const clear = el('button', { type: 'button', class: 'link-button', 'aria-label': `Bỏ chọn câu ${label}`, onclick: () => onChoose(null) }, 'Bỏ chọn');
  const draw = (value) => {
    for (const input of inputs) input.checked = input.value === value;
    clear.hidden = value === null;
  };
  draw(choice);
  return { draw, node: el('fieldset', { class: 'choices' }, el('legend', { class: 'visually-hidden' }, `Phương án câu ${label}`),
    optionList(question, '', question.options.map((option, index) => el('label', { class: 'choice option' }, inputs[index],
      el('b', { class: 'option__key' }, option.id), el('span', { lang: 'en' }, richText(option.html))))), clear) };
}

/** Phương án khi xem lại: đáp án đúng và lựa chọn đều có chữ, không chỉ phân biệt bằng màu. */
export function optionReview(question, { type, correct = question.correct, choice = question.choice } = {}) {
  if (question.content) return answerReview(type, question, correct, choice);
  return optionList(question, 'options--review', question.options.map((option) => {
    const isRight = option.id === correct;
    const isChosen = option.id === choice;
    return el('div', { class: 'option', 'data-result': isRight ? 'right' : isChosen ? 'wrong' : null },
      el('b', { class: 'option__key' }, option.id),
      el('div', {}, el('span', { lang: 'en' }, richText(option.html)),
        isRight || isChosen ? el('small', { class: 'option__note' }, icon(isRight ? 'check' : 'cross', 'icon icon--tiny'),
          isRight && isChosen ? 'Bạn chọn đúng' : isRight ? 'Đáp án đúng' : 'Bạn chọn') : null));
  }));
}

/** Lời giải của câu: môn có công thức thì vẽ LaTeX, môn khác dùng thẻ b, i, u, sup, br. */
export const solution = (question) => (question.content ? solutionView(question.explanation) : paragraphs(question.explanation));

export const paragraphs = (list, className = '') => el('div', { class: `rich ${className}`.trim() }, list.map((html) => el('p', {}, richText(html))));
