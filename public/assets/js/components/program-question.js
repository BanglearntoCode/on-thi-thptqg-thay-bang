/**
 * Câu hỏi của kỳ thi riêng, năm dạng: một đáp án, nhiều đáp án, đúng sai, điền ô, kéo thả.
 * Ô trống nằm ngay trong đề bài. Kéo thả bằng chuột, bằng ngón tay, hoặc chọn thẻ rồi chọn ô (chạm hoặc bàn phím).
 */
import { answeredParts, describeAnswer } from '../services/format.js';
import { answerInput } from './question-view.js';
import { contentView } from './content-view.js';
import { el, icon } from './dom.js';

const DRAG_START = 6; // nhích quá ngần này điểm ảnh mới tính là kéo, ít hơn là bấm
const optionsOf = (question, blank = null) => question.parts.filter((part) => part.kind === 'option' && (part.parent ?? null) === blank);
const plainText = (blocks) => (blocks ?? []).map((block) => block.text ?? '').join(' ');

function multipleInput(question, onAnswer) {
  const chosen = new Set(question.answer.options ?? []);
  const toggle = (key, on) => { if (on) chosen.add(key); else chosen.delete(key); onAnswer({ options: [...chosen].sort() }); };
  return el('fieldset', { class: 'choices' }, el('legend', {}, 'Chọn tất cả phương án đúng'),
    el('div', { class: 'choices__list choices__list--long' }, optionsOf(question).map((part) => el('label', { class: 'choice' },
      el('input', { type: 'checkbox', value: part.key, checked: chosen.has(part.key), onchange: (event) => toggle(part.key, event.target.checked) }), el('span', { class: 'choice__key' }, part.key), contentView(part.content, question.media)))));
}

/** Ô tự điền, hoặc ô chọn khi ô có phương án riêng. */
function blankInput(question, key, onAnswer, current) {
  const change = (value, options) => { current[key] = value; onAnswer({ blanks: { ...current } }, options); };
  const own = optionsOf(question, key);
  const label = `Ô trống ${key}`;
  if (own.length > 0) return el('select', { class: 'blank', 'aria-label': label, onchange: (event) => change(event.target.value) }, el('option', { value: '' }, 'Chọn'), own.map((part) => el('option', { value: part.key, selected: current[key] === part.key }, plainText(part.content))));
  return el('input', { class: 'blank', type: 'text', maxlength: 100, size: 10, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': label, value: current[key] ?? '', oninput: (event) => change(event.target.value, { delayed: true }) });
}

/** Trả về { slot(số ô), tray }: ô thả nằm trong đề bài, khay thẻ nằm dưới. */
function dragInput(question, onAnswer) {
  const current = { ...question.answer.blanks };
  const slots = new Map();
  const tiles = new Map();
  const say = el('p', { class: 'visually-hidden', role: 'status' });
  let picked = null;
  const cards = optionsOf(question);
  const nameOf = (key) => plainText(cards.find((part) => part.key === key)?.content) || `thẻ ${key}`;

  const draw = () => {
    for (const [key, slot] of slots) {
      const card = cards.find((part) => part.key === current[key]);
      slot.replaceChildren(card ? contentView(card.content, question.media) : el('span', { class: 'slot__number' }, key));
      slot.classList.toggle('is-filled', Boolean(card));
      slot.classList.toggle('is-waiting', picked !== null);
      slot.setAttribute('aria-label', `Ô ${key}, ${card ? `đang có ${nameOf(card.key)}` : 'đang trống'}`);
    }
    for (const [key, tile] of tiles) {
      const isUsed = !question.reuse_options && Object.values(current).includes(key);
      tile.disabled = isUsed;
      tile.setAttribute('aria-pressed', String(picked === key));
    }
  };
  const put = (blank, card) => {
    if (!question.reuse_options) for (const key of Object.keys(current)) if (current[key] === card) delete current[key];
    if (card) current[blank] = card; else delete current[blank];
    picked = null;
    onAnswer({ blanks: { ...current } });
    say.textContent = card ? `Đã đặt ${nameOf(card)} vào ô ${blank}` : `Đã bỏ thẻ khỏi ô ${blank}`;
    draw();
  };
  const pick = (key) => { picked = picked === key ? null : key; say.textContent = picked ? `Đã chọn ${nameOf(key)}, bấm vào một ô để đặt` : ''; draw(); };

  /** Kéo từ thẻ trong khay hoặc từ ô đã có thẻ. from: ô đang giữ thẻ. */
  const dragFrom = (node, cardOf, from = null) => node.addEventListener('pointerdown', (event) => {
    const card = cardOf();
    if (!card || event.button !== 0 || node.disabled) return;
    const [x, y] = [event.clientX, event.clientY];
    let ghost = null;
    let over = null;
    const move = (moved) => {
      if (moved.pointerId !== event.pointerId) return;
      if (!ghost) {
        if (Math.hypot(moved.clientX - x, moved.clientY - y) < DRAG_START) return;
        ghost = el('div', { class: 'tile tile--ghost', 'aria-hidden': 'true' }, contentView(cards.find((part) => part.key === card).content, question.media));
        document.body.append(ghost);
      }
      moved.preventDefault();
      ghost.style.setProperty('transform', `translate(${moved.clientX}px, ${moved.clientY}px) translate(-50%, -60%)`);
      const target = document.elementFromPoint(moved.clientX, moved.clientY)?.closest('.slot, .tray') ?? null;
      if (target !== over) { over?.classList.remove('is-over'); over = target; over?.classList.add('is-over'); }
    };
    const stop = (ended) => {
      if (ended.pointerId !== event.pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', stop);
      removeEventListener('pointercancel', stop);
      over?.classList.remove('is-over');
      if (!ghost) return;
      ghost.remove();
      // Thả xong trình duyệt còn bắn một lần bấm vào chỗ vừa thả: bỏ qua lần đó.
      addEventListener('click', (click) => { click.stopPropagation(); click.preventDefault(); }, { capture: true, once: true, signal: AbortSignal.timeout(50) });
      if (ended.type === 'pointercancel') return;
      const [blank] = [...slots].find(([, slot]) => slot === over) ?? [];
      if (blank && blank !== from) { if (from && question.reuse_options) delete current[from]; put(blank, card); } else if (from && over?.classList.contains('tray')) put(from, null);
    };
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
  });

  // touch-action trong CSS chưa đủ: chữ bên trong thẻ vẫn làm trang cuộn và trình duyệt hủy lần kéo.
  const holdScroll = (node, cardOf) => node.addEventListener('touchmove', (event) => { if (cardOf() && event.cancelable) event.preventDefault(); }, { passive: false });

  const slot = (key) => {
    const node = el('button', { type: 'button', class: 'slot', onclick: () => { if (picked) put(key, picked); else if (current[key]) put(key, null); else say.textContent = 'Chọn một thẻ trước'; } });
    slots.set(key, node);
    dragFrom(node, () => current[key], key);
    holdScroll(node, () => current[key]);
    return node;
  };
  const tray = el('div', { class: 'tray', role: 'group', 'aria-label': 'Các thẻ' }, cards.map((part) => {
    const tile = el('button', { type: 'button', class: 'tile', 'aria-label': nameOf(part.key), onclick: () => pick(part.key) }, contentView(part.content, question.media));
    tiles.set(part.key, tile);
    dragFrom(tile, () => part.key);
    holdScroll(tile, () => !tile.disabled);
    return tile;
  }));
  return { slot, draw, tray: el('div', { class: 'drag' }, el('p', { class: 'hint' }, `Kéo thẻ vào ô, hoặc bấm thẻ rồi bấm ô. Bấm lại vào ô để bỏ thẻ.${question.reuse_options ? ' Một thẻ dùng được nhiều lần.' : ''}`), tray, say) };
}

/** Đề bài kèm chỗ trả lời. onAnswer(answer, { delayed, redraw }). */
export function programQuestion(question, onAnswer) {
  const stem = (blank) => contentView(question.stem, question.media, { blank });
  if (question.type === 'drag_drop') {
    const drag = dragInput(question, onAnswer);
    const node = el('div', { class: 'program-question' }, stem(drag.slot), drag.tray);
    drag.draw();
    return node;
  }
  if (question.type === 'fill_blank') {
    const current = { ...question.answer.blanks };
    return el('div', { class: 'program-question' }, stem((key) => blankInput(question, key, onAnswer, current)), el('p', { class: 'hint' }, 'Số thập phân viết dấu phẩy hay dấu chấm đều được. Không cần ghi đơn vị nếu đề đã ghi.'));
  }
  return el('div', { class: 'program-question' }, stem(null), question.type === 'multiple_choice' ? multipleInput(question, onAnswer) : answerInput(question, onAnswer));
}

// Xem lại ------------------------------------------------------------------------------

const mark = (isRight, text) => el('span', { class: isRight ? 'is-right' : 'is-wrong' }, icon(isRight ? 'check' : 'cross', 'icon icon--small'), ` ${text}`);

/** Ô trong đề bài: điều em điền, đúng hay sai, và đáp án khi sai. */
function reviewedBlank(item, key) {
  const given = item.response.blanks?.[key];
  const accepted = item.answer.blanks[key] ?? [];
  const show = (value) => { const card = item.parts.find((part) => part.kind === 'option' && part.key === value); return card ? contentView(card.content, item.media) : value; };
  const isRight = item.detail?.blanks?.[key] === true;
  return el('span', { class: 'blank-review', 'data-right': String(isRight) }, given ? show(given) : el('i', {}, 'trống'), icon(isRight ? 'check' : 'cross', 'icon icon--tiny'), el('span', { class: 'visually-hidden' }, isRight ? 'đúng' : 'sai'),
    isRight ? null : el('b', { class: 'blank-review__key' }, el('span', { class: 'visually-hidden' }, 'đáp án '), ...accepted.flatMap((value, index) => [index > 0 ? ' hoặc ' : null, show(value)]).filter(Boolean)));
}

function optionReview(item) {
  const chosen = new Set(item.response.options ?? [item.response.option].filter(Boolean));
  const right = new Set(item.answer.options ?? [item.answer.option]);
  const list = (keys) => keys.sort().join(', ');
  const missed = [...right].filter((key) => !chosen.has(key));
  const extra = [...chosen].filter((key) => !right.has(key));
  return [el('ul', { class: 'option-review' }, optionsOf(item).map(({ key, content }) => el('li', { 'data-state': right.has(key) ? (chosen.has(key) ? 'right' : 'missed') : chosen.has(key) ? 'extra' : 'none' },
    el('b', {}, key), contentView(content, item.media), chosen.has(key) ? mark(right.has(key), 'Em chọn') : right.has(key) ? mark(true, 'Đáp án') : null))),
  item.type === 'multiple_choice' && chosen.size > 0 && missed.length + extra.length > 0 ? el('p', {}, missed.length > 0 ? `Chọn thiếu: ${list(missed)}. ` : '', extra.length > 0 ? `Chọn thừa: ${list(extra)}.` : '') : null];
}

const statementReview = (item) => el('div', { class: 'table-scroll' }, el('table', { class: 'table statement-review' }, el('thead', {}, el('tr', {}, ['Ý', 'Em chọn', 'Đáp án', 'Kết quả'].map((cell) => el('th', { scope: 'col' }, cell)))),
  el('tbody', {}, item.parts.map(({ key, content }) => {
    const word = (value) => (value === true ? 'Đúng' : value === false ? 'Sai' : 'Bỏ trống');
    const given = item.response.statements?.[key];
    return el('tr', {}, el('th', { scope: 'row' }, el('span', {}, `${key})`), contentView(content, item.media)), el('td', {}, word(given)), el('td', {}, word(item.answer.statements[key])), el('td', {}, mark(item.detail?.statements?.[key] === true, item.detail?.statements?.[key] === true ? 'Đúng' : 'Chưa đúng')));
  }))));

/** Câu đã chấm: từng ý, từng ô, từng thẻ đúng hay sai; đáp án và lời giải. item: { type, stem, parts, media, response, answer, detail, is_correct, solution }. */
export function programReview(item) {
  const { done, total } = answeredParts(item, item.response);
  const state = item.is_correct ? 'right' : done === 0 ? 'blank' : 'wrong';
  return el('div', { class: 'program-review' },
    contentView(item.stem, item.media, { blank: ['fill_blank', 'drag_drop'].includes(item.type) ? (key) => reviewedBlank(item, key) : null }),
    item.type === 'true_false_group' ? statementReview(item) : ['single_choice', 'multiple_choice'].includes(item.type) ? optionReview(item) : null,
    el('p', { class: `verdict verdict--${state}` }, icon({ right: 'check', wrong: 'cross', blank: 'dash' }[state], 'icon icon--small'), { right: ' Em làm đúng câu này', wrong: total > 1 && done < total ? ` Chưa đúng, mới làm ${done}/${total} ý` : ' Chưa đúng', blank: ' Em bỏ trống câu này' }[state]),
    item.type === 'short_answer' ? el('p', {}, `Em trả lời: ${describeAnswer(item.type, item.response)}. Đáp án: ${describeAnswer(item.type, item.answer)}.`) : null,
    el('div', { class: 'solution' }, el('h3', {}, 'Lời giải'), item.solution ? contentView(item.solution, item.media) : el('p', {}, 'Câu này chưa có lời giải.')));
}
