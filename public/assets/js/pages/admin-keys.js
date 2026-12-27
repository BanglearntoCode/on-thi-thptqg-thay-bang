/** Nhập nhanh đáp án một đề hoặc chuyên đề: admin/dap-an.html?de=<mã>. Đáp án nhập ở đây là của giáo viên, dùng để chấm ngay. */
import { el } from '../components/dom.js';
import { imageStem, questionBody, signImages } from '../components/image-question.js';
import { optionReview } from '../components/reading-view.js';
import { actionButton, alertBox, breadcrumb, emptyState, field, linkButton } from '../components/ui.js';
import { getAdminReadingExam, importKeys } from '../repositories/reading-repository.js';
import { ApiError } from '../repositories/supabase-client.js';
import { adminBankPath, adminReadingPath } from '../services/navigation.js';
import { checkKey, describeChoice, PART_NAMES, parseKeys } from '../services/reading-service.js';
import { getSubjectByBank } from '../services/subject-service.js';
import { runAdminPage } from './admin-shell.js';
import { params, section, setTitle } from './shell.js';

const HINTS = { single_choice: 'Gõ A, B, C hoặc D, con trỏ tự sang câu sau.', true_false: 'Gõ liền bốn ý, ví dụ ĐSSĐ. Gõ D cũng hiểu là Đ.', short_answer: 'Gõ số, ví dụ -4,41, rồi bấm Enter.' };
const LENGTH = { single_choice: 1, true_false: 4 };
const written = (key) => (key ? describeChoice(key) : '');

await runAdminPage(async () => {
  const id = params.get('de');
  const exam = await getAdminReadingExam(id);
  if (!exam) throw new ApiError('Không tìm thấy đề này.', 404);
  const subject = await getSubjectByBank(exam.subject);
  exam.questions ??= [];
  setTitle(`Nhập đáp án ${exam.title}`);
  await signImages(exam.questions);
  const typeOf = new Map((exam.sections ?? []).map((part) => [part.id, part.type]));
  const report = el('div', { role: 'status' });
  const preview = el('div', { class: 'question-card key-entry__preview' }, el('p', { class: 'hint' }, 'Bấm vào một ô để xem câu hỏi ở đây.'));

  const cells = exam.questions.map((question, index) => {
    const type = typeOf.get(question.section_id);
    const approved = question.review_status === 'ok' ? written(question.correct) : '';
    const cell = { question, type, saved: approved, get value() { return checkKey(type, input.value); }, get isChanged() { return input.value.trim() !== '' && this.value !== cell.saved; } };
    const message = el('small', {}, !approved && question.correct ? `Đề xuất: ${written(question.correct)}` : '');
    const input = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: 20, value: approved, 'aria-label': `Đáp án câu ${question.number}`,
      onfocus: () => { input.select(); show(cell); },
      oninput: () => { cell.draw(); if (input.value.replace(/\s/g, '').length === LENGTH[type] && cell.value) cells[index + 1]?.input.focus(); },
      onkeydown: (event) => { if (event.key === 'Enter') { event.preventDefault(); cells[index + 1]?.input.focus(); } } });
    const node = el('label', { class: 'key-cell' }, el('span', {}, `Câu ${question.number}`), input, message);
    cell.input = input;
    cell.node = node;
    cell.draw = () => { node.dataset.state = input.value.trim() === '' ? 'empty' : !cell.value ? 'wrong' : cell.isChanged ? 'changed' : 'saved'; };
    cell.draw();
    return cell;
  });

  function show({ question, type }) {
    preview.replaceChildren(el('h2', {}, `Câu ${question.number}`), ...questionBody(question, imageStem(question), type === 'short_answer' ? null : optionReview(question, { type, correct: null, choice: null })));
  }

  async function save() {
    const wrong = cells.filter((cell) => cell.node.dataset.state === 'wrong');
    if (wrong.length > 0) throw new Error(`Câu ${wrong.map((cell) => cell.question.number).join(', ')} chưa đúng dạng.`);
    const changed = cells.filter((cell) => cell.isChanged);
    if (changed.length === 0) throw new Error('Chưa có đáp án mới để lưu.');
    const result = await importKeys(id, Object.fromEntries(changed.map((cell) => [cell.question.number, cell.value])));
    const refused = new Set(result.loi.map((item) => Number(item.cau)));
    for (const cell of changed) if (!refused.has(cell.question.number)) { cell.saved = cell.value; cell.draw(); }
    report.replaceChildren(alertBox(`Đã lưu ${result.da_nhap} đáp án${result.bai_cham_lai > 0 ? `, chấm lại ${result.bai_cham_lai} bài` : ''}.${refused.size > 0 ? ` Máy chủ không nhận câu ${[...refused].join(', ')}.` : ''}`, refused.size > 0 ? 'error' : 'success'));
  }

  const pasted = el('textarea', { rows: 3, placeholder: '1A 2C 3B 13ĐSSĐ 17:4,41' });
  const fill = async () => {
    const { keys, rest } = parseKeys(pasted.value);
    const unknown = Object.keys(keys).filter((number) => !cells.some((cell) => cell.question.number === Number(number)));
    let count = 0;
    for (const cell of cells) {
      const key = keys[cell.question.number];
      if (key === undefined) continue;
      cell.input.value = cell.type === 'short_answer' ? key.replace('.', ',') : key;
      cell.draw();
      count += 1;
    }
    const problems = [rest ? `Không đọc được từ chỗ "${rest.slice(0, 30)}".` : null, unknown.length > 0 ? `Đề không có câu ${unknown.join(', ')}.` : null].filter(Boolean).join(' ');
    report.replaceChildren(alertBox(`Đã điền ${count} ô, chưa lưu. Thầy cô xem lại rồi bấm Lưu đáp án. ${problems}`, problems ? 'error' : 'success'));
  };
  addEventListener('beforeunload', (event) => { if (cells.some((cell) => cell.isChanged)) event.preventDefault(); });

  return [el('div', { class: 'result-reading' }, section(breadcrumb([['Quản trị', 'admin/'], ['Đề và đáp án', adminBankPath(subject.code)], [exam.title, adminReadingPath(id)], ['Nhập đáp án']]),
    el('div', { class: 'page-head' }, el('h1', {}, `Nhập đáp án: ${exam.title}`), linkButton(adminReadingPath(id), 'Xem cả đề', 'button--plain')),
    cells.length === 0 ? emptyState('Chuyên đề này chỉ có lý thuyết') : el('div', { class: 'key-entry' }, el('div', {},
      el('p', {}, 'Đáp án thầy cô nhập ở đây được dùng để chấm ngay, và bài đang chờ được chấm lại.'),
      el('details', {}, el('summary', {}, 'Dán cả bảng đáp án'), el('div', { class: 'form form--wide' }, field('Bảng đáp án', pasted, 'Mỗi câu gồm số câu rồi đáp án, cách nhau bằng dấu cách hoặc xuống dòng.'), actionButton('Điền vào các ô', fill, { variant: 'button--small button--plain' }))),
      ...[...Map.groupBy(cells, (cell) => cell.type)].map(([type, list]) => el('section', {}, el('h2', {}, PART_NAMES[type]), el('p', { class: 'hint' }, HINTS[type]), el('div', { class: 'key-grid' }, list.map((cell) => cell.node)))),
      report, actionButton('Lưu đáp án', save)), preview)))];
});
