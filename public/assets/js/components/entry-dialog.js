/** Hộp chọn khối và môn thi. accept: chữ trên nút chính khi chỉ đổi môn, không vào bài. Trả về lựa chọn { block, subjects, tracks }, hoặc null khi bấm "Để sau". */
import { EXAM_RULES } from '../config/exam-rules.js';
import { choiceProblem, electivesOf, findBlocks, fitsBlock, planOf, splitCode } from '../services/entry-service.js';
import { el } from './dom.js';
import { alertBox, field, selectBox } from './ui.js';

export function askEntryChoice({ groups, subjects, offers, current = null, accept = null }) {
  const bySubject = new Map(subjects.map((subject) => [subject.code, subject]));
  const nameOf = (code) => {
    const { subject, track } = splitCode(code);
    const item = bySubject.get(subject);
    return item ? [item.shortName ?? item.name, item.tracks?.find((one) => one.code === track)?.name].filter(Boolean).join(' ') : EXAM_RULES.offline[subject] ?? subject;
  };
  const blocks = new Map(groups.flatMap((group) => group.khoi).map((block) => [block.ma, block]));
  const electives = subjects.filter((subject) => subject.code !== EXAM_RULES.first);
  const state = { block: current?.block ?? null, subjects: [...(current?.subjects ?? ['', ''])], tracks: { ...current?.tracks } };
  let isNone = Boolean(current && !current.block);

  return new Promise((resolve) => {
    let answer = null;
    const dialog = el('dialog', { class: 'dialog entry-dialog', 'aria-labelledby': 'entry-title', onclose: () => { dialog.remove(); resolve(answer); } });
    const message = el('div', { 'aria-live': 'polite' });
    const picks = el('div', { class: 'entry-dialog__subjects' });
    const start = el('button', { type: 'button', class: 'button', onclick: () => {
      const problem = choiceProblem(state, bySubject);
      if (problem) return message.replaceChildren(alertBox(problem, 'error'));
      const tracks = Object.fromEntries(Object.entries(state.tracks).filter(([code]) => state.subjects.includes(code)));
      answer = { block: state.block, subjects: state.subjects, tracks };
      return dialog.close();
    } });
    const choose = (block) => {
      isNone = !block;
      state.block = block?.ma ?? null;
      if (block) Object.assign(state, electivesOf(block));
      draw();
    };
    const blockButton = (block) => el('button', { type: 'button', class: 'entry-block', 'data-block': block.ma, onclick: () => choose(block) }, el('b', {}, block.ma), el('span', {}, block.mon.map(nameOf).join(', ')));
    const none = el('button', { type: 'button', class: 'entry-block', 'data-block': '', onclick: () => choose(null) }, el('b', {}, 'Chưa chọn khối'), el('span', {}, 'Tự chọn hai môn'));

    const found = el('div', { class: 'entry-dialog__found' });
    const search = el('input', { type: 'search', autocomplete: 'off', placeholder: 'Ví dụ: X06 hoặc Tin học', oninput: () => drawFound() });
    const drawFound = () => {
      const list = findBlocks(groups.slice(1), search.value, nameOf);
      found.replaceChildren(...(list.length === 0 ? [el('p', {}, 'Không có khối nào khớp.')] : list.map((group) => el('section', {}, el('h4', {}, group.nhom), el('div', { class: 'entry-dialog__blocks' }, group.khoi.map(blockButton))))));
      mark();
    };
    const mark = () => { for (const node of dialog.querySelectorAll('.entry-block')) node.setAttribute('aria-pressed', String(node.dataset.block ? node.dataset.block === state.block : isNone)); };

    const picker = (index) => {
      const subject = bySubject.get(state.subjects[index]);
      const select = selectBox({ onchange: (event) => { state.subjects[index] = event.target.value; draw(`mon-${index}`); }, id: `mon-${index}` }, [['', 'Chọn môn'], ...electives.map((item) => [item.code, item.name])], state.subjects[index]);
      const track = subject?.tracks ? selectBox({ onchange: (event) => { state.tracks[subject.code] = event.target.value; draw(`dinh-huong-${index}`); }, id: `dinh-huong-${index}` }, [['', 'Chọn định hướng'], ...subject.tracks.map((item) => [item.code, item.name])], state.tracks[subject.code] ?? '') : null;
      return el('div', {}, field(`Môn tự chọn ${index + 1}`, select), track ? field(`Định hướng ${subject.name}`, track) : null);
    };
    const draw = (focus) => {
      const block = blocks.get(state.block);
      const isReady = state.subjects.every(Boolean);
      picks.replaceChildren(...[el('div', { class: 'entry-dialog__fixed' }, el('span', {}, bySubject.get(EXAM_RULES.first).name, el('small', {}, 'Bắt buộc')), Object.values(EXAM_RULES.offline).map((name) => el('span', {}, name, el('small', {}, 'Bắt buộc')))),
        picker(0), picker(1), block && isReady && !fitsBlock(block, state) ? el('p', { class: 'hint' }, `Khối ${block.ma} cần ${block.tu_chon.map(nameOf).join(' và ')}.`) : null].filter(Boolean));
      const plan = planOf({ subjects: state.subjects, tracks: state.tracks }, offers);
      start.textContent = accept ?? (isReady ? `Bắt đầu kiểm tra: ${plan.length} môn, ${plan.reduce((sum, item) => sum + item.trial.questions, 0)} câu, khoảng ${plan.reduce((sum, item) => sum + item.trial.minutes, 0)} phút` : 'Bắt đầu kiểm tra');
      message.replaceChildren();
      mark();
      if (focus) dialog.querySelector(`#${focus}`)?.focus();
    };

    dialog.append(el('div', { class: 'entry-dialog__body' },
      el('h2', { id: 'entry-title', tabindex: '-1', autofocus: true }, 'Bạn thi khối nào?'),
      el('div', { class: 'entry-dialog__blocks' }, groups[0].khoi.map(blockButton), none),
      el('details', { ontoggle: (event) => { if (event.target.open && found.children.length === 0) drawFound(); } }, el('summary', {}, 'Khối khác'), field('Tìm khối', search), found),
      el('h3', {}, 'Bốn môn thi của bạn'), picks, message),
    el('div', { class: 'dialog__actions' }, start, el('button', { type: 'button', class: 'button button--plain', onclick: () => dialog.close() }, accept ? 'Quay lại' : 'Để sau')));
    document.body.append(dialog);
    draw();
    dialog.showModal();
  });
}
