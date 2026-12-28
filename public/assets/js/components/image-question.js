/**
 * Câu hỏi môn Toán của bộ thpt_*. content.format = 'text': chữ, LaTeX và hình riêng, vẽ bằng content-view.js.
 * Không có format: câu dạng ảnh. Mỗi câu là một ảnh cắt từ tài liệu kèm tọa độ từng cụm chữ, nên chữ tự xuống dòng theo bề rộng màn hình.
 * Đơn vị tọa độ là pt trong ảnh; biến CSS --pt quyết định cỡ chữ. Ảnh của câu nằm ở biến --page đặt trên khung .exam-image.
 */
import { signMedia } from '../repositories/media-repository.js';
import { figurePaths, questionBlocks } from './content-view.js';
import { cleanNumber, describeChoice, isPartial } from '../services/reading-service.js';
import { el, icon } from './dom.js';

const BUCKET = 'thpt-media';
export const isText = (question) => question.content?.format === 'text';
const pathsOf = (question) => (!question.content ? [] : isText(question) ? figurePaths(question) : [question.content.img]);
const WIDE = 230; // cụm dài hơn mức này thì cuộn ngang riêng, không đẩy tràn trang
const px = (value) => `calc(var(--pt) * ${value})`;

// Cỡ chữ -------------------------------------------------------------------------
const SIZES = [1.2, 1.4, 1.6, 1.8];
const SIZE_KEY = 'on-thi-co-chu';
const savedSize = () => (SIZES.includes(Number(localStorage.getItem(SIZE_KEY))) ? Number(localStorage.getItem(SIZE_KEY)) : SIZES[1]);
const applySize = (size) => document.documentElement.style.setProperty('--pt', `${size}px`);
applySize(savedSize());

/** Hai nút đổi cỡ chữ, nhớ trên máy của học sinh. */
export function sizeControl() {
  const step = (offset) => {
    const size = SIZES[SIZES.indexOf(savedSize()) + offset] ?? savedSize();
    localStorage.setItem(SIZE_KEY, size);
    applySize(size);
    draw();
  };
  const smaller = el('button', { type: 'button', class: 'button button--small button--plain', 'aria-label': 'Chữ nhỏ hơn', onclick: () => step(-1) }, 'A−');
  const larger = el('button', { type: 'button', class: 'button button--small button--plain', 'aria-label': 'Chữ to hơn', onclick: () => step(1) }, 'A+');
  const draw = () => { smaller.disabled = savedSize() === SIZES[0]; larger.disabled = savedSize() === SIZES.at(-1); };
  draw();
  return el('span', { class: 'size-control', role: 'group', 'aria-label': 'Cỡ chữ của đề' }, smaller, larger);
}

// Tải ảnh ------------------------------------------------------------------------
const loaded = new Map(); // đường dẫn -> lời hứa trả về ảnh đã tải; giữ ảnh để trình duyệt không bỏ khỏi bộ nhớ
let signing = null; // lần xin đường dẫn cho cả đề; từng câu đợi nó thay vì tự xin riêng

async function fetchImage(path, force) {
  await signing;
  const url = (await signMedia([path], { bucket: BUCKET, force })).get(path);
  if (!url) throw new Error('Không ký được đường dẫn ảnh');
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function loadImage(path) {
  if (!loaded.has(path)) {
    // Đường dẫn cũ có thể đã hết hạn, nên lỗi lần đầu thì ký lại một lần.
    const request = fetchImage(path, false).catch(() => fetchImage(path, true));
    loaded.set(path, request);
    request.catch(() => loaded.delete(path));
  }
  return loaded.get(path);
}

/** Xin đường dẫn cho mọi ảnh trong một lần gọi. Lỗi ở đây không chặn trang: từng câu tự thử lại. */
export function signImages(questions) {
  const paths = [...new Set(questions.flatMap(pathsOf))];
  signing = paths.length === 0 ? Promise.resolve() : signMedia(paths, { bucket: BUCKET }).catch(() => {});
  return signing;
}

/** Tải trước ảnh cả đề, để mất mạng giữa chừng vẫn đọc được các câu sau. */
export async function preloadImages(questions) {
  await signImages(questions);
  for (const path of questions.flatMap(pathsOf)) await loadImage(path).catch(() => {});
}

const watcher = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    watcher.unobserve(target);
    target.dispatchEvent(new CustomEvent('visible'));
  }
}, { rootMargin: '800px' });

/** Khung của một câu: tải ảnh khi câu sắp vào màn hình, lỗi thì có nút tải lại. */
function imageScope(content, children) {
  const status = el('p', { class: 'exam-image__error', role: 'alert', hidden: true }, 'Chưa tải được ảnh của câu này. ',
    el('button', { type: 'button', class: 'link-button', onclick: () => load() }, 'Tải lại ảnh'));
  const scope = el('div', { class: 'exam-image', 'data-state': 'loading', onvisible: () => load() }, status, ...children);
  async function load() {
    status.hidden = true;
    scope.dataset.state = 'loading';
    try {
      const image = await loadImage(content.img);
      scope.style.setProperty('--page', `url("${image.src}")`);
      scope.dataset.state = 'ready';
    } catch {
      scope.dataset.state = 'error';
      status.hidden = false;
    }
  }
  watcher.observe(scope);
  return scope;
}

/** Bọc phần nội dung của câu. Chỉ câu dạng ảnh cần khung tải ảnh. */
export const questionBody = (question, ...children) => (question.content && !isText(question) ? [imageScope(question.content, children.flat().filter(Boolean))] : children);

// Vẽ nội dung ----------------------------------------------------------------------
function cut(content, [x, y, width, height], className, attributes = { 'aria-hidden': 'true' }) {
  const node = el('span', { class: className, ...attributes });
  Object.assign(node.style, { width: px(width), height: px(height), backgroundSize: `${px(content.w)} ${px(content.h)}`, backgroundPosition: `${px(-x)} ${px(-y)}` });
  return node;
}

function openFigure(content, box, page) {
  let scale = Math.max(1.5, Math.min(3, (innerWidth - 48) / box[2]));
  const view = el('div', { class: 'zoom__view', tabindex: 0, 'aria-label': 'Hình phóng to, cuộn để xem' }, cut(content, box, 'cut'));
  const resize = (factor) => { scale = Math.min(5, Math.max(0.8, scale * factor)); view.style.setProperty('--pt', `${scale}px`); };
  view.style.setProperty('--page', page);
  resize(1);
  const button = (label, onclick, plain = true) => el('button', { type: 'button', class: `button button--small ${plain ? 'button--plain' : ''}`.trim(), onclick }, label);
  const dialog = el('dialog', { class: 'zoom', 'aria-label': 'Phóng to hình', onclose: () => dialog.remove() },
    el('div', { class: 'zoom__bar' }, button('Nhỏ hơn', () => resize(0.8)), button('Lớn hơn', () => resize(1.25)), button('Đóng', () => dialog.close(), false)), view);
  document.body.append(dialog);
  dialog.showModal();
}

/** Các khối chữ và hình. text: chữ thô chỉ dành cho trình đọc màn hình, không hiện vì công thức trong đó bị vỡ. */
function blocksView(content, blocks, text) {
  return el('div', { class: 'cut-blocks' }, text ? el('span', { class: 'visually-hidden' }, text) : null, blocks.map((block) => {
    if (block.t === 'p') {
      const line = el('p', { class: block.c ? 'is-centered' : null });
      if (block.i) line.style.paddingLeft = px(Math.min(block.i, 24));
      for (const word of block.w) {
        const node = cut(content, word, 'cut');
        node.style.verticalAlign = px(-word[4]);
        line.append(word[2] > WIDE ? el('span', { class: 'cut-scroll' }, node) : node, ' ');
      }
      return line;
    }
    const [, , width] = block.b;
    return el('button', { type: 'button', class: 'cut-figure', 'aria-label': 'Phóng to hình trong đề', vars: { '--w': width },
      onclick: (event) => { event.preventDefault(); openFigure(content, block.b, event.currentTarget.closest('.exam-image').style.getPropertyValue('--page')); } }, cut(content, block.b, 'cut'));
  }));
}

export const imageStem = (question) => (isText(question) ? questionBlocks(question.content.blocks) : blocksView(question.content, question.content.stem, question.content.text));
const optionView = (question, option) => (isText(question) ? questionBlocks(option.content) : blocksView(question.content, option.blocks, option.text));

/** Số cột theo phương án dài nhất: ngắn thì bốn cột, vừa thì hai cột. */
function columnsOf(options) {
  if (options.some((option) => option.content)) {
    // Lệnh LaTeX tính như một ký tự, dấu ngoặc nhọn không hiện.
    const lengthOf = (option) => option.content.reduce((sum, block) => sum + (block.kind === 'text' ? block.text.replace(/\\[a-zA-Z]+/g, 'x').replace(/[{}$\\]/g, '').length : 20), 0);
    const longest = Math.max(...options.map(lengthOf));
    return longest <= 14 ? 4 : longest <= 34 ? 2 : 1;
  }
  const widthOf = (block) => (block.t === 'p' ? block.w.reduce((sum, word) => sum + word[2] + 4, 0) : block.b[2] * 0.9);
  const longest = Math.max(...options.map((option) => Math.max(...option.blocks.map(widthOf))));
  return longest <= 80 ? 4 : longest <= 220 ? 2 : 1;
}
const optionGrid = (options, children, className = '') => el('div', { class: `options options--image options--image-${columnsOf(options)} ${className}`.trim() }, children);

// Ô trả lời -----------------------------------------------------------------------
function singleInput(question, label, onChoose) {
  const inputs = question.options.map((option) => el('input', { type: 'radio', name: `cau-${question.id}`, value: option.id, onchange: () => onChoose(option.id) }));
  const clear = el('button', { type: 'button', class: 'link-button', 'aria-label': `Bỏ chọn câu ${label}`, onclick: () => onChoose(null) }, 'Bỏ chọn');
  return {
    draw: (choice) => { for (const input of inputs) input.checked = input.value === choice; clear.hidden = !choice; },
    node: el('fieldset', { class: 'choices' }, el('legend', { class: 'visually-hidden' }, `Phương án câu ${label}`),
      optionGrid(question.options, question.options.map((option, index) => el('label', { class: 'choice option' }, inputs[index], el('b', { class: 'option__key' }, option.id), optionView(question, option)))), clear),
  };
}

function statementsInput(question, label, onChoose) {
  let marks = [...'----'];
  const press = (index, value) => {
    marks[index] = marks[index] === value ? '-' : value;
    onChoose(marks.every((mark) => mark === '-') ? null : marks.join(''));
  };
  const rows = question.options.map((option, index) => ['T', 'F'].map((value) => el('button', { type: 'button', class: 'truth', 'data-value': value, 'aria-label': `Câu ${label}, ý ${option.id}: ${value === 'T' ? 'Đúng' : 'Sai'}`, onclick: () => press(index, value) }, value === 'T' ? 'Đúng' : 'Sai')));
  const hint = el('p', { class: 'hint', role: 'status' });
  return {
    draw: (choice) => {
      marks = [...(choice ?? '----')];
      rows.forEach((buttons, index) => buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.value === marks[index]))));
      hint.textContent = isPartial(choice) ? `Còn ${marks.filter((mark) => mark === '-').length} ý chưa chọn` : '';
    },
    node: el('div', { class: 'statements', role: 'group', 'aria-label': `Bốn ý của câu ${label}` }, question.options.map((option, index) => el('div', { class: 'truth-row' },
      el('b', { class: 'option__key' }, `${option.id})`), optionView(question, option), el('div', { class: 'truth-row__marks' }, rows[index]))), hint),
  };
}

function numberInput(question, label, onChoose, onFocus) {
  const error = el('small', { class: 'number-answer__error', role: 'alert' });
  const read = (delayed) => {
    const value = cleanNumber(input.value);
    const isWrong = value === null && input.value.trim() !== '';
    // Đang gõ dở như "-" hay "4," thì chưa báo lỗi, đợi rời khỏi ô.
    error.textContent = isWrong && !delayed ? 'Chỉ nhập số, ví dụ -4,41' : '';
    onChoose(value, { delayed });
  };
  const input = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: 20, 'aria-label': `Trả lời câu ${label}`, onfocus: onFocus, oninput: () => read(true), onchange: () => read(false) });
  const minus = el('button', { type: 'button', class: 'button button--plain', 'aria-label': 'Đổi dấu âm, dương', onclick: () => {
    input.value = /^\s*[-−]/.test(input.value) ? input.value.replace(/^\s*[-−]/, '') : `-${input.value}`;
    read(true);
    input.focus();
  } }, '−');
  return {
    // Đang gõ thì giữ nguyên chữ trong ô, chỉ điền lại khi mở câu hoặc khôi phục bài.
    draw: (choice) => { if (document.activeElement !== input && document.activeElement !== minus && choice && cleanNumber(input.value) !== choice) input.value = describeChoice(choice); },
    node: el('div', { class: 'number-answer' }, el('div', { class: 'number-answer__box' }, minus, input), error, el('small', { class: 'hint' }, 'Nhập số, dùng dấu phẩy cho phần thập phân.')),
  };
}

/** Ô trả lời theo dạng câu. draw(choice) vẽ lại lựa chọn, không làm mất con trỏ. */
export function answerInput(type, question, label, choice, onChoose, onFocus) {
  const input = { single_choice: singleInput, true_false: statementsInput, short_answer: numberInput }[type](question, label, onChoose, onFocus);
  input.draw(choice);
  return input;
}

// Xem lại ------------------------------------------------------------------------
const note = (isRight, ...text) => el('small', { class: 'option__note' }, icon(isRight ? 'check' : 'cross', 'icon icon--tiny'), ...text);
const LETTERS = { T: 'Đúng', F: 'Sai' };

/** Lựa chọn và đáp án. correct null: câu chưa có đáp án, chỉ hiện lựa chọn. */
export function answerReview(type, question, correct = question.correct ?? null, choice = question.choice ?? null) {
  if (type === 'short_answer') {
    return el('dl', { class: 'number-review' }, choice === null ? null : el('div', {}, el('dt', {}, 'Bạn trả lời'), el('dd', {}, describeChoice(choice))),
      correct === null ? null : el('div', {}, el('dt', {}, 'Đáp án'), el('dd', {}, describeChoice(correct))));
  }
  if (type === 'true_false') {
    return el('div', { class: 'statements' }, question.options.map((option, index) => {
      const mark = choice?.[index] ?? '-';
      const key = correct?.[index];
      return el('div', { class: 'truth-row', 'data-result': !key || mark === '-' ? null : mark === key ? 'right' : 'wrong' }, el('b', { class: 'option__key' }, `${option.id})`), optionView(question, option),
        el('div', { class: 'truth-row__review' }, key ? el('span', {}, 'Đáp án: ', el('b', {}, LETTERS[key])) : null,
          choice === null ? null : mark === '-' ? el('small', { class: 'option__note' }, 'Bạn bỏ trống') : key ? note(mark === key, `Bạn chọn ${LETTERS[mark]}`) : el('small', { class: 'option__note' }, `Bạn chọn ${LETTERS[mark]}`)));
    }));
  }
  return optionGrid(question.options, question.options.map((option) => {
    const isRight = option.id === correct;
    const isChosen = option.id === choice;
    return el('div', { class: 'option', 'data-result': isRight ? 'right' : isChosen && correct ? 'wrong' : isChosen ? 'chosen' : null }, el('b', { class: 'option__key' }, option.id),
      el('div', { class: 'option__body' }, optionView(question, option),
        isRight || (isChosen && correct) ? note(isRight, isRight && isChosen ? 'Bạn chọn đúng' : isRight ? 'Đáp án đúng' : 'Bạn chọn') : isChosen ? el('small', { class: 'option__note' }, 'Bạn chọn') : null));
  }), 'options--review');
}
