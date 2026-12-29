/**
 * Duyệt một câu: admin/cau-hoi.html?ma=<mã>. Bên trái là ảnh cắt từ tài liệu gốc để so,
 * bên phải là nội dung học sinh sẽ thấy, phần sửa có xem trước và đáp án.
 */
import { contentView } from '../components/content-view.js';
import { el, siteUrl } from '../components/dom.js';
import { answerInput, partsList, questionContent } from '../components/question-view.js';
import { actionButton, alertBox, badge, emptyState, field, linkButton } from '../components/ui.js';
import { QUESTION_TYPE_LABELS, SITE } from '../config/site.js';
import * as admin from '../repositories/admin-repository.js';
import { buildAnswer } from '../services/answer-import.js';
import { describeAnswer, DIFFICULTY_LABELS, formatDateTime } from '../services/format.js';
import { adminExamPath, reviewPath } from '../services/navigation.js';
import { textToBlocks, blocksToText } from '../services/question-text.js';
import { adminHead, runAdminPage } from './admin-shell.js';
import { params, section, setTitle } from './shell.js';

const STATUS = { extracted: 'Chờ duyệt', normalized: 'Chờ duyệt', needs_review: 'Bị chặn', approved: 'Nội dung đã duyệt', rejected: 'Loại' };
const PROPOSAL = { draft: 'Nháp', verified: 'Đã kiểm tra', approved: 'Đã duyệt', rejected: 'Bỏ' };
const REFERENCES = [['prompt', 'Ảnh đề gốc'], ['solution', 'Ảnh lời giải gốc']];
const HINT = 'Mỗi dòng là một đoạn. Công thức trong dòng viết $x^2$, công thức riêng dòng viết $$x^2$$. Dòng [ảnh …] là một ảnh. Bảng viết mỗi hàng một dòng dạng | ô | ô |, dòng |---|---| ngay dưới hàng tiêu đề. Phương án để trống nghĩa là nằm sẵn trong ảnh.';
const SHORTCUTS = [['J', 'câu sau'], ['K', 'câu trước'], ['E', 'sửa nội dung'], ['O', 'dùng ảnh đề gốc thay chữ'], ['Ctrl + S', 'lưu nội dung đang sửa'], ['Ctrl + Enter', 'duyệt xong câu này']];

const reload = () => location.reload();
const latestProposal = (question) => question.proposals.find((item) => ['draft', 'verified'].includes(item.status));

function answerForm(question) {
  const latest = question.proposals[0]?.answer ?? question.key?.answer;
  let current = latest && question.type !== 'short_answer' ? { option: latest.option, statements: latest.statements } : {};
  const text = el('textarea', { rows: 2, placeholder: '4,41' }, latest?.accepted?.join('\n') ?? '');
  const explanation = el('textarea', { rows: 5 }, question.proposals[0]?.explanation ?? '');
  const provenance = el('input', { type: 'text', maxlength: 500, placeholder: `Ví dụ: ${SITE.shortName} giải` });
  const preview = el('div', { class: 'preview' });
  explanation.addEventListener('input', () => preview.replaceChildren(explanation.value ? contentView(textToBlocks(explanation.value), question.media) : ''));
  const parts = question.parts.map(({ kind, key }) => ({ kind, key, content: null }));
  const input = el('div', {});
  const draw = () => input.replaceChildren(answerInput({ ...question, id: 'nhap', parts, answer: current }, (answer, { redraw } = {}) => { current = answer; if (redraw) draw(); }));
  if (question.type !== 'short_answer') draw();
  return el('div', { class: 'form form--wide' },
    question.type === 'short_answer' ? field('Đáp án', text, 'Mỗi dòng một cách viết được chấp nhận. 4,41 và 4.41 được coi là như nhau.') : input,
    field('Lời giải', explanation, 'Công thức viết giữa hai dấu $, ví dụ $x^2$. Dòng [ảnh …] là ảnh lời giải của câu.'), preview, field('Nguồn đáp án', provenance),
    actionButton('Lưu bản nháp', async () => {
      const statements = Object.fromEntries(parts.map(({ key }) => [key, current.statements?.[key] ?? null]));
      await admin.saveAnswer(question.code, buildAnswer(question.type, { option: current.option, statements, text: text.value }), explanation.value, provenance.value);
      reload();
    }, { variant: 'button--plain' }));
}

/** Sửa nội dung câu, xem trước ngay khi gõ. Luôn tạo phiên bản mới. */
function contentEditor(question) {
  const stem = el('textarea', { rows: 6 }, blocksToText(question.stem));
  const parts = question.parts.map((part) => ({ part, input: el('textarea', { rows: 2 }, blocksToText(part.content)) }));
  const preview = el('div', { class: 'preview' });
  const read = () => ({ stem: textToBlocks(stem.value), parts: parts.map(({ part, input }) => ({ kind: part.kind, key: part.key, content: input.value.trim() ? textToBlocks(input.value) : null })) });
  const draw = () => { const value = read(); preview.replaceChildren(contentView(value.stem, question.media), partsList(value.parts, question.media) ?? ''); };
  const save = async () => {
    const value = read();
    if (value.stem.length === 0) throw new Error('Đề bài đang trống');
    await admin.editQuestion(question.code, value.stem, value.parts);
    reload();
  };
  const useOriginal = () => {
    stem.value = `[ảnh ${question.references.prompt.media}]`;
    for (const { input } of parts) input.value = '';
    draw();
  };
  const inserts = Object.keys(question.media).filter((code) => code !== question.references.solution?.media);
  let timer;
  const button = actionButton('Lưu thành phiên bản mới', save, question.exams.some((exam) => exam.status === 'published')
    ? { confirm: { title: 'Tạo phiên bản mới?', body: 'Nội dung và đáp án phải duyệt lại. Bài đang mở có câu này sẽ tạm ngừng nhận lượt mới cho tới khi duyệt xong. Bài đã nộp không đổi.' } } : {});
  const view = el('div', { class: 'form form--wide', oninput: () => { clearTimeout(timer); timer = setTimeout(draw, 300); } }, el('p', { class: 'hint' }, HINT),
    question.references.prompt?.media ? el('button', { type: 'button', class: 'button button--small button--plain', onclick: useOriginal }, 'Dùng ảnh đề gốc thay chữ') : null,
    field('Đề bài', stem),
    inserts.length > 0 ? el('div', { class: 'inserts' }, el('span', {}, 'Chèn ảnh:'), inserts.map((code) => el('button', { type: 'button', class: 'link-button', onclick: () => { stem.value = `${stem.value.trimEnd()}\n[ảnh ${code}]`; draw(); } }, code.split('.').at(-1)))) : null,
    parts.map(({ part, input }) => field(`${part.kind === 'option' ? 'Phương án' : 'Ý'} ${part.key}`, input)),
    el('p', { class: 'preview__label' }, 'Xem trước'), preview, button);
  draw();
  return { view, useOriginal, save: () => button.querySelector('button').click() };
}

function contextForm(question) {
  const text = el('textarea', { rows: 5 }, blocksToText(question.context.content));
  const preview = el('div', { class: 'preview' }, contentView(question.context.content, question.media));
  text.addEventListener('input', () => preview.replaceChildren(contentView(textToBlocks(text.value), question.media)));
  return el('div', { class: 'form form--wide' }, field('Dữ kiện dùng chung', text, `Dùng cho ${question.context_members.join(', ')}. Sửa ở đây thì mọi câu trong nhóm phải duyệt lại.`), preview,
    actionButton('Lưu dữ kiện', async () => { await admin.editContext(question.code, textToBlocks(text.value)); reload(); }, { variant: 'button--plain' }));
}

/** Một bản đáp án. Câu đúng sai có ô đánh dấu riêng cho từng ý. */
function proposalItem(question, item, checks) {
  const waiting = ['draft', 'verified'].includes(item.status);
  const checked = () => (checks ? [...checks].filter(([, input]) => input.checked).map(([key]) => key) : null);
  return el('li', {},
    el('p', {}, badge(PROPOSAL[item.status], item.status === 'approved' ? 'active' : ''), ' ', checks ? null : el('b', {}, describeAnswer(question.type, item.answer))),
    checks ? el('fieldset', { class: 'checks' }, el('legend', {}, 'Đánh dấu từng ý sau khi đã đối chiếu'), [...checks].map(([key, input]) => el('label', { class: 'check' }, input, el('span', {}, `Ý ${key}: `, el('b', {}, item.answer.statements[key] ? 'Đúng' : 'Sai'))))) : null,
    item.explanation_blocks ? el('details', { open: !question.references.solution }, el('summary', {}, 'Lời giải học sinh sẽ thấy'), contentView(item.explanation_blocks, question.media)) : null,
    el('small', {}, `${item.provenance}, ${formatDateTime(item.created_at)}`),
    waiting ? el('div', { class: 'intro__actions' },
      actionButton('Duyệt để chấm', async () => { await admin.setAnswerStatus(item.id, 'approved', checked()); reload(); }, { variant: 'button--small button--plain' }),
      item.status === 'draft' ? actionButton('Đã kiểm tra', async () => { await admin.setAnswerStatus(item.id, 'verified', checked()); reload(); }, { variant: 'button--small button--plain' }) : null,
      actionButton('Bỏ', async () => { await admin.setAnswerStatus(item.id, 'rejected'); reload(); }, { variant: 'button--small button--plain' })) : null);
}

function references(question) {
  const [source] = question.sources;
  const shown = REFERENCES.filter(([role]) => question.references[role]);
  if (shown.length === 0) return null;
  return el('section', { class: 'compare', 'aria-label': 'Ảnh cắt từ tài liệu gốc' }, shown.map(([role, title]) => {
    const item = question.references[role];
    return el('figure', { class: 'sheet is-reference' }, el('figcaption', {}, el('b', {}, title), ` trang ${item.position?.page ?? source.page_start}`),
      item.media ? contentView([{ kind: 'media', media_id: item.media }], question.media) : el('p', {}, 'Không có ảnh.'),
      el('details', {}, el('summary', {}, 'Chữ máy tách được, chỉ để tra cứu'), el('pre', { class: 'raw' }, item.text)));
  }));
}

const facts = (question) => {
  const [source] = question.sources;
  const pages = source.page_start === source.page_end ? source.page_start : `${source.page_start} đến ${source.page_end}`;
  return el('dl', { class: 'facts' }, [
    ['Nguồn', [source.title, source.author].filter(Boolean).join(', ')], ['Vị trí', `${source.unit ? `${source.unit}, ` : ''}câu in số ${source.label}, trang PDF ${pages}`],
    question.topic ? ['Chuyên đề', question.topic] : null, question.difficulty ? ['Độ khó', `${DIFFICULTY_LABELS[question.difficulty]}, dự kiến ${question.expected_seconds} giây`] : null,
    ['Dùng trong', question.exams.length === 0 ? 'Chưa nằm trong đề nào' : question.exams.map((exam) => el('a', { class: 'inline-link', href: siteUrl(adminExamPath(exam.code)) }, exam.title, exam.included ? '' : ' (không đưa vào bài làm)'))],
    question.duplicates.length > 0 ? ['Gần giống', question.duplicates.map((item) => el('a', { class: 'inline-link', href: siteUrl(reviewPath(item.code)) }, `${item.code} (${Math.round(item.score * 100)}%)`))] : null,
  ].filter(Boolean).map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value))));
};

/** Thay câu trong một đề nháp: chỉ nêu câu cùng dạng, cùng chuyên đề mà máy chủ xác nhận là hợp lệ. */
function replaceBox(question, exam) {
  const body = el('div', {});
  const open = async (event) => {
    if (!event.target.open || body.firstChild) return;
    body.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tìm câu phù hợp…'));
    try {
      const { slot, old, old_version: oldVersion, options } = await admin.getReplacements(exam.code, question.code);
      if (options.length === 0) { body.replaceChildren(el('p', {}, 'Ngân hàng chưa có câu nào cùng dạng, cùng chuyên đề mà đủ điều kiện.')); return; }
      const reason = el('input', { type: 'text', maxlength: 300, placeholder: 'Ví dụ: đề thiếu dữ kiện' });
      const picks = options.map((option) => [option, el('input', { type: 'radio', name: `thay-${exam.code}`, value: option.code })]);
      body.replaceChildren(el('ul', { class: 'units' }, picks.map(([option, input]) => el('li', { class: 'unit' }, el('label', { class: 'check' }, input, el('span', {}, el('b', {}, option.code), ` ${DIFFICULTY_LABELS[option.difficulty] ?? 'chưa có mức'}, ${STATUS[option.status].toLowerCase()}. `, option.text)),
        el('a', { href: siteUrl(reviewPath(option.code)), target: '_blank' }, 'Xem câu')))), field('Lý do thay', reason),
      actionButton('Thay câu', async () => {
        const chosen = picks.find(([, input]) => input.checked)?.[0];
        if (!chosen) throw new Error('Bạn chọn một câu để thay vào');
        const row = { slot, old, old_version: oldVersion, new: chosen.code, new_version: chosen.version, reason: reason.value };
        const checked = await admin.replaceQuestion(exam.code, row, false);
        if (checked.action === 'error') throw new Error(checked.message);
        await admin.replaceQuestion(exam.code, row, true);
        location.assign(siteUrl(reviewPath(chosen.code)));
      }, { variant: 'button--small', confirm: { title: 'Thay câu trong đề?', body: `Chỉ đổi vị trí ${slot} của đề này. Câu cũ vẫn còn trong ngân hàng, và bạn trả lại được ở trang của đề.` } }));
    } catch (error) {
      body.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  return el('details', { ontoggle: open }, el('summary', {}, `Thay câu này trong đề ${exam.title}`), body);
}

const history = (question) => el('details', {}, el('summary', {}, 'Phiên bản và nhật ký'),
  el('ul', { class: 'issue-list' }, question.versions.map((item) => el('li', {}, el('p', {}, `Phiên bản ${item.version}, ${item.origin === 'teacher' ? 'sửa tay' : 'từ gói học liệu'}, ${formatDateTime(item.created_at)}`),
    item.version === question.version ? el('small', {}, 'Đang dùng') : actionButton('Lấy lại bản này', async () => { await admin.restoreVersion(question.code, item.version); reload(); }, { variant: 'button--small button--plain' })))),
  el('ul', {}, question.history.map((entry) => el('li', {}, `${formatDateTime(entry.at)}: ${STATUS[entry.to]}${entry.by ? `, ${entry.by}` : ''}`))));

await runAdminPage(async () => {
  const code = params.get('ma');
  const question = await admin.getQuestion(code);
  setTitle(`Duyệt ${code}`);
  const list = JSON.parse(sessionStorage.getItem('on-thi-ds-cau') ?? '[]');
  const position = list.indexOf(code);
  const [before, after] = [list[position - 1], position >= 0 ? list[position + 1] : undefined];
  const openIssues = question.issues.filter((issue) => !issue.resolved_at);
  const proposal = latestProposal(question);
  const checks = question.type === 'true_false_group' && proposal
    ? new Map(Object.keys(proposal.answer.statements).sort().map((key) => [key, el('input', { type: 'checkbox', checked: proposal.checked_parts.includes(key) })])) : null;
  const note = el('input', { type: 'text', placeholder: 'Lý do chặn, ví dụ: thiếu hình', 'aria-label': 'Lý do chặn' });
  const compare = references(question);
  const editor = contentEditor(question);
  const editorBox = el('details', {}, el('summary', {}, 'Sửa nội dung câu'), editor.view);
  const openEditor = () => { editorBox.open = true; editorBox.scrollIntoView({ block: 'start' }); editorBox.querySelector('textarea')?.focus({ preventScroll: true }); };
  const isDone = question.status === 'approved' && question.key?.answer && !proposal;
  const canFinish = question.status !== 'needs_review' && !isDone && Boolean(proposal || question.key?.answer);
  const finish = actionButton(after ? 'Duyệt xong, sang câu sau' : 'Duyệt xong câu này', async () => {
    await admin.finishReview(code, proposal?.id ?? null, checks ? [...checks].filter(([, input]) => input.checked).map(([key]) => key) : null);
    if (after) location.assign(siteUrl(reviewPath(after)));
    else reload();
  });

  addEventListener('keydown', (event) => {
    if (document.querySelector('dialog[open]')) return;
    const typing = event.target.closest?.('input:not([type=checkbox]):not([type=radio]), textarea, select');
    const key = event.key.toLowerCase();
    const command = event.ctrlKey || event.metaKey;
    const run = command && key === 'enter' ? canFinish && (() => finish.querySelector('button').click())
      : command && key === 's' ? editorBox.open && editor.save
        : typing || command || event.altKey ? null
          : { j: after && (() => location.assign(siteUrl(reviewPath(after)))), k: before && (() => location.assign(siteUrl(reviewPath(before)))), e: openEditor,
            o: question.references.prompt?.media && editor.useOriginal && (() => { openEditor(); editor.useOriginal(); }) }[key];
    if (!run) return;
    event.preventDefault();
    run();
  });

  const current = [el('div', { class: 'sheet' }, questionContent(question), partsList(question.parts, question.media)),
    editorBox, question.context ? el('details', {}, el('summary', {}, 'Sửa dữ kiện dùng chung'), contextForm(question)) : null];
  const more = [facts(question), ...question.exams.filter((exam) => exam.status === 'draft' && exam.included).map((exam) => replaceBox(question, exam)), compare ? null : el('details', {}, el('summary', {}, 'Chữ trích từ PDF (chỉ để tra cứu, công thức có thể sai)'), el('pre', { class: 'raw' }, question.search_text)), history(question)];
  const checking = [
    el('section', { class: 'panel' }, el('h2', {}, '1. Nội dung'),
      question.issues.length === 0 ? el('p', {}, 'Không có cờ kiểm tra.') : el('ul', { class: 'issue-list' }, question.issues.map((issue) => el('li', { class: issue.resolved_at ? 'is-resolved' : null }, el('p', {}, issue.detail),
        issue.resolved_at ? el('small', {}, `Đã xử lý ${formatDateTime(issue.resolved_at)}`) : actionButton('Đã kiểm tra, bỏ cờ', async () => { await admin.resolveIssue(issue.id); reload(); }, { variant: 'button--small button--plain' })))),
      question.status === 'approved' ? alertBox('Nội dung đã duyệt.', 'success') : openIssues.length > 0 ? el('p', { class: 'hint' }, 'Xử lý hết cờ, hoặc bấm nút duyệt xong ở phần 3 để xử lý cùng lúc.')
        : actionButton('Duyệt nội dung', async () => { await admin.reviewQuestion(code, 'approved'); reload(); }, { variant: 'button--plain' }),
      question.status === 'needs_review' ? null : el('div', { class: 'inline-form' }, note, actionButton('Chặn câu', async () => { await admin.reviewQuestion(code, 'needs_review', note.value); reload(); }, { variant: 'button--small button--plain' }))),
    el('section', { class: 'panel' }, el('h2', {}, '2. Đáp án'), question.key?.answer ? el('p', {}, 'Đang dùng để chấm: ', el('b', {}, describeAnswer(question.type, question.key.answer))) : null,
      question.proposals.length === 0 ? emptyState('Chưa có bản đáp án nào') : el('ul', { class: 'proposals' }, question.proposals.map((item) => proposalItem(question, item, item === proposal ? checks : null))),
      el('details', { open: question.proposals.length === 0 }, el('summary', {}, 'Nhập đáp án mới'), answerForm(question))),
    el('section', { class: 'panel' }, el('h2', {}, '3. Duyệt xong'),
      isDone ? (question.approval_note ? alertBox(question.approval_note) : alertBox('Câu này đã duyệt cả nội dung và đáp án.', 'success'))
        : question.status === 'needs_review' ? alertBox('Câu đang bị chặn. Bạn sửa nội dung cho đủ dữ kiện, câu sẽ về trạng thái chờ duyệt.')
          : canFinish ? [el('p', {}, 'Bấm khi bạn đã so với tài liệu gốc: số liệu, đơn vị, số mũ, hình, dữ kiện, quy tắc làm tròn và đáp án. Mọi cờ còn lại được coi là đã kiểm tra.'), finish]
            : el('p', {}, 'Cần có đáp án trước khi duyệt xong.')),
  ];

  return [section(adminHead(code, before ? linkButton(reviewPath(before), 'Câu trước', 'button--plain') : null, after ? linkButton(reviewPath(after), 'Câu sau', 'button--plain') : null),
    el('p', {}, badge(STATUS[question.status], { approved: 'active', needs_review: 'danger' }[question.status]), ' ', badge(question.key?.answer ? 'Đáp án đã duyệt' : 'Chưa có đáp án duyệt', question.key?.answer ? 'active' : ''),
      ` ${QUESTION_TYPE_LABELS[question.type]}, phiên bản ${question.version}${position >= 0 ? `. Câu ${position + 1}/${list.length} trong danh sách đang duyệt` : ''}.`),
    el('details', { class: 'shortcuts' }, el('summary', {}, 'Phím tắt'), el('ul', {}, SHORTCUTS.map(([key, label]) => el('li', {}, el('kbd', {}, key), ` ${label}`)))),
    el('div', { class: `admin-grid${compare ? ' admin-grid--compare' : ''}` },
      compare ?? el('div', {}, current, more),
      el('div', { class: 'admin-side' }, compare ? el('div', {}, el('h2', { class: 'admin-side__title' }, 'Nội dung học sinh sẽ thấy'), current) : null, checking, compare ? el('section', { class: 'panel' }, el('h2', {}, 'Thông tin câu'), more) : null)))];
});
