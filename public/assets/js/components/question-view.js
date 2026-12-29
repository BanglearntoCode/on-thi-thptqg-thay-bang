/** Một câu hỏi: khi làm bài (chọn được) và khi xem lại (đáp án, lời giải). */
import { answeredParts, describeAnswer, formatNumber } from '../services/format.js';
import { contentView } from './content-view.js';
import { el, icon } from './dom.js';

const radio = (name, value, checked, onchange) => el('input', { type: 'radio', name, value, checked, onchange });

function choiceInput(question, onAnswer) {
  const name = `cau-${question.id}`;
  return el('fieldset', { class: 'choices' },
    el('legend', {}, 'Chọn một phương án'),
    el('div', { class: question.parts.some((part) => part.content) ? 'choices__list choices__list--long' : 'choices__list' }, question.parts.map((part) => el('label', { class: 'choice' },
      radio(name, part.key, question.answer.option === part.key, () => onAnswer({ option: part.key })),
      el('span', { class: 'choice__key' }, part.key),
      part.content ? contentView(part.content, question.media) : null))),
    el('button', { type: 'button', class: 'link-button', hidden: !question.answer.option, onclick: () => onAnswer({ option: null }, { redraw: true }) }, 'Bỏ chọn'));
}

function statementsInput(question, onAnswer) {
  const current = { ...question.answer.statements };
  const { done, total } = answeredParts(question);
  const count = el('span', { class: 'statements__count' }, `${done}/${total} ý`);
  const change = (key, value) => {
    current[key] = value;
    onAnswer({ statements: { ...current } });
    count.textContent = `${Object.values(current).filter((item) => item !== null).length}/${total} ý`;
  };
  return el('fieldset', { class: 'statements' },
    el('legend', {}, 'Chọn Đúng hoặc Sai cho từng ý ', count),
    question.parts.map((part) => el('div', { class: 'statement', role: 'radiogroup', 'aria-label': `Ý ${part.key}` },
      el('span', { class: 'statement__key' }, `${part.key})`),
      part.content ? contentView(part.content, question.media) : null,
      [[true, 'Đúng'], [false, 'Sai']].map(([value, label]) => el('label', { class: 'choice choice--short' },
        radio(`cau-${question.id}-${part.key}`, value, current[part.key] === value, () => change(part.key, value)), el('span', {}, label))),
      el('button', { type: 'button', class: 'link-button', 'aria-label': `Bỏ chọn ý ${part.key}`, onclick: (event) => {
        for (const input of event.target.closest('.statement').querySelectorAll('input')) input.checked = false;
        change(part.key, null);
      } }, 'Bỏ chọn'))));
}

function textInput(question, onAnswer) {
  return el('div', { class: 'short-answer' },
    el('label', { for: `cau-${question.id}` }, 'Câu trả lời của bạn'),
    el('input', { id: `cau-${question.id}`, type: 'text', maxlength: 100, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: question.answer.text ?? '',
      'aria-describedby': `goi-y-${question.id}`, oninput: (event) => onAnswer({ text: event.target.value }, { delayed: true }) }),
    el('p', { id: `goi-y-${question.id}`, class: 'hint' }, 'Viết số âm bằng dấu trừ, số thập phân dùng dấu phẩy hoặc dấu chấm. Làm tròn theo yêu cầu của đề.'));
}

const INPUTS = { single_choice: choiceInput, true_false_group: statementsInput, short_answer: textInput };

/** onAnswer(answer, { delayed, redraw }). */
export function answerInput(question, onAnswer) {
  return INPUTS[question.type]?.(question, onAnswer) ?? el('p', { class: 'alert' }, 'Dạng câu này chưa làm được trên website.');
}

/** Hằng số đầu đề và dữ kiện dùng chung. members: số thứ tự các câu trong lượt làm dùng chung dữ kiện này. */
export function sharedContent(question, members = []) {
  return [
    question.note ? el('details', { class: 'given', open: true }, el('summary', {}, 'Cho biết ở đầu đề'), contentView(question.note, question.media)) : null,
    question.context ? el('section', { class: 'given' }, el('h2', { class: 'given__title' }, members.length > 1 ? `Dữ kiện dùng cho câu ${members.join(' và ')}` : 'Dữ kiện của câu'), contentView(question.context.content, question.media)) : null,
  ].filter(Boolean);
}

export const contextMembers = (question, items) => (question.context ? items.filter((item) => item.context?.id === question.context.id).map((item) => item.position) : []);

export function questionContent(question, items = []) {
  const shared = sharedContent(question, contextMembers(question, items));
  const stem = contentView(question.stem, question.media);
  return shared.length > 0 ? el('div', {}, shared, stem) : stem;
}

/** Phương án hoặc các ý, chỉ để đọc. */
export function partsList(parts, media) {
  return parts.some((part) => part.content) ? el('ul', { class: 'review__parts' }, parts.map((part) => el('li', {}, el('b', {}, part.key), contentView(part.content, media)))) : null;
}

export const RESULT_LABELS = {
  right: { label: 'Đúng', icon: 'check' }, partial: { label: 'Đúng một phần', icon: 'dash' }, wrong: { label: 'Sai', icon: 'cross' },
  blank: { label: 'Bỏ trống', icon: 'dash' }, ungraded: { label: 'Chưa có đáp án', icon: 'question' }, hidden: { label: 'Đã nộp', icon: 'dash' },
};

export function resultState(item, answersOpen) {
  if (!answersOpen) return 'hidden';
  if (!item.answer) return 'ungraded';
  if (item.is_correct) return 'right';
  if (Object.keys(item.response).length === 0) return 'blank';
  return Number(item.points) > 0 ? 'partial' : 'wrong';
}

/** withVerdict: false khi trang tự hiện đúng sai và không tính điểm, như bài thử. */
export function questionReview(item, answersOpen, items = [], { withVerdict = true } = {}) {
  const state = RESULT_LABELS[resultState(item, answersOpen)];
  const statements = item.type === 'true_false_group' && answersOpen && item.answer;
  const word = (value) => (value === true ? 'Đúng' : value === false ? 'Sai' : 'Bỏ trống');
  return el('div', { class: 'review' },
    questionContent(item, items),
    partsList(item.parts, item.media),
    statements
      ? el('div', { class: 'table-scroll' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, ['Ý', 'Bạn chọn', 'Đáp án', 'Kết quả'].map((cell) => el('th', { scope: 'col' }, cell)))),
        el('tbody', {}, item.parts.map(({ key }) => {
          const given = item.response.statements?.[key];
          const right = given === item.answer.statements[key];
          return el('tr', {}, el('th', { scope: 'row' }, `${key})`), el('td', {}, word(given)), el('td', {}, word(item.answer.statements[key])),
            el('td', { class: right ? 'is-right' : 'is-wrong' }, icon(right ? 'check' : 'cross', 'icon icon--small'), right ? ' Đúng' : given === undefined ? ' Bỏ trống' : ' Chưa đúng'));
        }))))
      : el('dl', { class: 'facts' }, el('div', {}, el('dt', {}, 'Bạn trả lời'), el('dd', {}, describeAnswer(item.type, item.response))),
        answersOpen && item.answer ? el('div', {}, el('dt', {}, 'Đáp án'), el('dd', {}, describeAnswer(item.type, item.answer))) : null),
    answersOpen && withVerdict ? el('p', { class: `verdict verdict--${resultState(item, answersOpen)}` }, icon(state.icon, 'icon icon--small'), ` ${state.label}`,
      item.answer ? `, ${formatNumber(item.points)}/${formatNumber(item.max_points)} điểm` : '') : null,
    answersOpen && item.answer ? el('div', { class: 'solution' }, el('h3', {}, 'Lời giải'), item.solution ? contentView(item.solution, item.media) : el('p', {}, 'Chưa có lời giải đã duyệt.')) : null);
}
