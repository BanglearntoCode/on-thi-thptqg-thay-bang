/** Duyệt một câu: so ảnh với nguồn, xử lý cờ, nhập và duyệt đáp án. admin/cau-hoi.html?ma=<mã> */
import { contentView } from '../components/content-view.js';
import { el, siteUrl } from '../components/dom.js';
import { answerInput, questionContent } from '../components/question-view.js';
import { actionButton, alertBox, badge, emptyState, field, linkButton } from '../components/ui.js';
import { QUESTION_TYPE_LABELS } from '../config/site.js';
import * as admin from '../repositories/admin-repository.js';
import { buildAnswer } from '../services/answer-import.js';
import { describeAnswer, formatDateTime } from '../services/format.js';
import { adminExamPath, reviewPath } from '../services/navigation.js';
import { adminHead, runAdminPage } from './admin-shell.js';
import { params, section, setTitle } from './shell.js';

const STATUS = { extracted: 'Chờ duyệt', normalized: 'Chờ duyệt', needs_review: 'Bị chặn', approved: 'Nội dung đã duyệt', rejected: 'Loại' };
const PROPOSAL = { draft: 'Nháp', verified: 'Đã kiểm tra', approved: 'Đã duyệt', rejected: 'Bỏ' };

function answerForm(question, reload) {
  const draft = { ...question, id: 'nhap', answer: {} };
  const latest = question.proposals[0]?.answer ?? question.key?.answer;
  if (latest) draft.answer = question.type === 'short_answer' ? {} : { option: latest.option, statements: latest.statements };
  let current = draft.answer;
  const text = el('textarea', { rows: 2, placeholder: '4,41' }, latest?.accepted?.join('\n') ?? '');
  const explanation = el('textarea', { rows: 5 }, question.proposals[0]?.explanation ?? '');
  const provenance = el('input', { type: 'text', maxlength: 500, placeholder: 'Ví dụ: Thầy Bằng giải' });
  const preview = el('div', { class: 'preview' });
  explanation.addEventListener('input', () => preview.replaceChildren(explanation.value ? contentView([{ kind: 'text', text: explanation.value }]) : ''));
  const parts = question.parts.map(({ kind, key }) => ({ kind, key, content: null }));
  const input = el('div', {});
  const draw = () => input.replaceChildren(answerInput({ ...draft, parts, answer: current }, (answer, { redraw } = {}) => { current = answer; if (redraw) draw(); }));
  if (question.type !== 'short_answer') draw();
  return el('div', { class: 'form form--wide' },
    question.type === 'short_answer' ? field('Đáp án', text, 'Mỗi dòng một cách viết được chấp nhận. 4,41 và 4.41 được coi là như nhau.') : input,
    field('Lời giải', explanation, 'Công thức viết giữa hai dấu $, ví dụ $x^2$.'), preview, field('Nguồn đáp án', provenance),
    actionButton('Lưu bản nháp', async () => {
      const statements = Object.fromEntries(parts.map(({ key }) => [key, current.statements?.[key] ?? null]));
      await admin.saveAnswer(question.code, buildAnswer(question.type, { option: current.option, statements, text: text.value }), explanation.value, provenance.value);
      reload();
    }, { variant: 'button--plain' }));
}

/** Thay ảnh cắt từ PDF bằng chữ và công thức, hoặc sửa nội dung chữ. Luôn tạo phiên bản mới. */
function contentForm(question, reload) {
  const toText = (blocks) => (blocks ?? []).map((block) => (block.kind === 'text' ? block.text : block.kind === 'formula' ? `$$${block.latex}$$` : block.kind === 'media' ? `[ảnh ${block.media_id}]` : '')).join('\n');
  const toBlocks = (value) => value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const media = /^\[ảnh ([\w.-]+)\]$/.exec(line.normalize('NFC'));
    if (media) return { kind: 'media', media_id: media[1] };
    const latex = /^\$\$(.+)\$\$$/.exec(line);
    return latex ? { kind: 'formula', latex: latex[1] } : { kind: 'text', text: line };
  });
  const hasTable = question.stem.some((block) => block.kind === 'table');
  if (hasTable) return el('p', {}, 'Câu có bảng, hiện chỉ sửa được bằng gói học liệu mới.');
  const stem = el('textarea', { rows: 6 }, toText(question.stem));
  const parts = question.parts.map((part) => ({ part, input: el('textarea', { rows: 2 }, toText(part.content)) }));
  const preview = el('div', { class: 'preview' });
  const read = () => ({ stem: toBlocks(stem.value), parts: parts.map(({ part, input }) => ({ kind: part.kind, key: part.key, content: input.value.trim() ? toBlocks(input.value) : null })) });
  return el('div', { class: 'form form--wide' }, el('p', { class: 'hint' }, 'Mỗi dòng là một đoạn. Công thức trong dòng viết $x^2$, công thức riêng dòng viết $$x^2$$. Dòng [ảnh …] giữ ảnh cắt từ PDF. Phương án để trống nghĩa là nằm sẵn trong ảnh.'),
    field('Đề bài', stem), parts.map(({ part, input }) => field(`${part.kind === 'option' ? 'Phương án' : 'Ý'} ${part.key}`, input)),
    actionButton('Xem trước', async () => { const value = read(); preview.replaceChildren(contentView(value.stem, question.media), ...value.parts.filter((part) => part.content).map((part) => el('div', { class: 'preview__part' }, el('b', {}, part.key), contentView(part.content, question.media)))); }, { variant: 'button--plain' }), preview,
    actionButton('Lưu thành phiên bản mới', async () => { const value = read(); if (value.stem.length === 0) throw new Error('Đề bài đang trống'); await admin.editQuestion(question.code, value.stem, value.parts); reload(); },
      { confirm: { title: 'Tạo phiên bản mới?', body: 'Nội dung và đáp án phải duyệt lại. Bài đang mở có câu này sẽ tạm ngừng nhận lượt mới cho tới khi duyệt xong. Bài đã nộp không đổi.' } }));
}

await runAdminPage(async () => {
  const code = params.get('ma');
  const question = await admin.getQuestion(code);
  setTitle(`Duyệt ${code}`);
  const reload = () => location.reload();
  const list = JSON.parse(sessionStorage.getItem('on-thi-ds-cau') ?? '[]');
  const position = list.indexOf(code);
  const [source] = question.sources;
  const openIssues = question.issues.filter((issue) => !issue.resolved_at);
  const note = el('input', { type: 'text', placeholder: 'Lý do chặn, ví dụ: thiếu hình', 'aria-label': 'Lý do chặn' });
  return [section(adminHead(code,
    position > 0 ? linkButton(reviewPath(list[position - 1]), 'Câu trước', 'button--plain') : null, position >= 0 && position < list.length - 1 ? linkButton(reviewPath(list[position + 1]), 'Câu sau', 'button--plain') : null),
  el('p', {}, badge(STATUS[question.status], { approved: 'active', needs_review: 'danger' }[question.status]), ' ', badge(question.key?.answer ? 'Đáp án đã duyệt' : 'Chưa có đáp án duyệt', question.key?.answer ? 'active' : ''), ` ${QUESTION_TYPE_LABELS[question.type]}, phiên bản ${question.version}.`),
  el('div', { class: 'admin-grid admin-grid--question' },
    el('div', {},
      el('div', { class: 'sheet' }, questionContent(question), question.parts.some((part) => part.content) ? el('ul', { class: 'review__parts' }, question.parts.map((part) => el('li', {}, el('b', {}, part.key), contentView(part.content, question.media)))) : null),
      el('dl', { class: 'facts' }, el('div', {}, el('dt', {}, 'Nguồn'), el('dd', {}, `${source.title}, ${source.author ?? ''}`)), el('div', {}, el('dt', {}, 'Vị trí'), el('dd', {}, `Trang PDF ${source.page_start === source.page_end ? source.page_start : `${source.page_start} đến ${source.page_end}`}, câu in số ${source.label}`)),
        el('div', {}, el('dt', {}, 'Dùng trong'), el('dd', {}, question.exams.map((exam) => el('a', { class: 'inline-link', href: siteUrl(adminExamPath(exam.code)) }, exam.title, exam.included ? '' : ' (không đưa vào bài làm)'))))),
      el('details', {}, el('summary', {}, 'Sửa nội dung câu'), contentForm(question, reload)),
      el('details', {}, el('summary', {}, 'Chữ trích từ PDF (chỉ để tra cứu, công thức có thể sai)'), el('pre', { class: 'raw' }, question.search_text)),
      el('details', {}, el('summary', {}, 'Lịch sử duyệt'), el('ul', {}, question.history.map((entry) => el('li', {}, `${formatDateTime(entry.at)}: ${STATUS[entry.to]}${entry.by ? `, ${entry.by}` : ''}`))))),
    el('div', { class: 'admin-side' },
      el('section', { class: 'panel' }, el('h2', {}, '1. Nội dung'),
        question.issues.length === 0 ? el('p', {}, 'Không có cờ kiểm tra.') : el('ul', { class: 'issue-list' }, question.issues.map((issue) => el('li', { class: issue.resolved_at ? 'is-resolved' : null }, el('p', {}, issue.detail),
          issue.resolved_at ? el('small', {}, `Đã xử lý ${formatDateTime(issue.resolved_at)}`) : actionButton('Đã kiểm tra, bỏ cờ', async () => { await admin.resolveIssue(issue.id); reload(); }, { variant: 'button--small button--plain' })))),
        question.status === 'approved' ? alertBox('Nội dung đã duyệt.', 'success') : openIssues.length > 0 ? el('p', { class: 'hint' }, 'Xử lý hết cờ rồi mới duyệt được.')
          : actionButton('Duyệt nội dung', async () => { await admin.reviewQuestion(code, 'approved'); reload(); }),
        question.status === 'needs_review' ? null : el('div', { class: 'inline-form' }, note, actionButton('Chặn câu', async () => { await admin.reviewQuestion(code, 'needs_review', note.value); reload(); }, { variant: 'button--small button--plain' }))),
      el('section', { class: 'panel' }, el('h2', {}, '2. Đáp án'), question.key?.answer ? el('p', {}, 'Đang dùng để chấm: ', el('b', {}, describeAnswer(question.type, question.key.answer))) : null,
        question.proposals.length === 0 ? emptyState('Chưa có bản đáp án nào') : el('ul', { class: 'proposals' }, question.proposals.map((item) => el('li', {},
          el('p', {}, badge(PROPOSAL[item.status], item.status === 'approved' ? 'active' : ''), ' ', el('b', {}, describeAnswer(question.type, item.answer))),
          item.explanation ? contentView([{ kind: 'text', text: item.explanation }]) : null, el('small', {}, `${item.provenance}, ${formatDateTime(item.created_at)}`),
          ['draft', 'verified'].includes(item.status) ? el('div', { class: 'intro__actions' },
            actionButton('Duyệt để chấm', async () => { await admin.setAnswerStatus(item.id, 'approved'); reload(); }, { variant: 'button--small' }),
            item.status === 'draft' ? actionButton('Đã kiểm tra', async () => { await admin.setAnswerStatus(item.id, 'verified'); reload(); }, { variant: 'button--small button--plain' }) : null,
            actionButton('Bỏ', async () => { await admin.setAnswerStatus(item.id, 'rejected'); reload(); }, { variant: 'button--small button--plain' })) : null))),
        el('details', { open: question.proposals.length === 0 }, el('summary', {}, 'Nhập đáp án mới'), answerForm(question, reload))))))];
});
