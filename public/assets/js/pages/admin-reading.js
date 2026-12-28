/** Quản trị bộ câu hỏi thpt_*: admin/de-thi.html?mon=<mã môn> (danh sách, duyệt đáp án) và ?de=<mã> (toàn bộ nội dung, sửa đáp án). */
import { el, siteUrl } from '../components/dom.js';
import { sourceImage } from '../components/content-view.js';
import { isText, questionBody, signImages } from '../components/image-question.js';
import { optionReview, paragraphs, passageBody, questionStem, solution } from '../components/reading-view.js';
import { forbiddenTags, richText } from '../components/rich-text.js';
import { actionButton, alertBox, badge, breadcrumb, emptyState, field, hashTabs, linkButton, selectBox } from '../components/ui.js';
import * as reading from '../repositories/reading-repository.js';
import { formatNumber } from '../services/format.js';
import { adminBankPath, adminKeysPath, adminReadingPath, readingListPath, topicListPath } from '../services/navigation.js';
import { checkKey, describeChoice, PART_NAMES } from '../services/reading-service.js';
import { getExamSubject, getSubjectByBank } from '../services/subject-service.js';
import { adminHead, runAdminPage } from './admin-shell.js';
import { params, section, setTitle } from './shell.js';
import { textEditor } from './admin-text-editor.js';

const STATUS_LABELS = { draft: 'Bản nháp', published: 'Đang mở', archived: 'Đã cất' };
const STATUS_HELP = {
  draft: ['Đóng đề?', 'Học sinh sẽ không bắt đầu được đề này. Bài đang làm và đã nộp không đổi.'],
  published: ['Mở đề?', 'Học sinh có quyền học khóa sẽ làm được đề này ngay.'],
  archived: ['Cất đề?', 'Đề không còn trong danh sách của học sinh và danh sách này. Mở lại bằng địa chỉ của đề.'],
};
const statusBadge = (status) => badge(STATUS_LABELS[status], status === 'published' ? 'active' : '');
const examOf = (question) => question.replace(/-Q\d+$/, '');
const linkTo = (question) => el('a', { href: siteUrl(adminReadingPath(examOf(question), question)) }, question);

const statusButtons = (exam, done) => Object.keys(STATUS_LABELS).filter((status) => status !== exam.status).map((status) => actionButton({ draft: 'Đóng đề', published: 'Mở đề', archived: 'Cất đề' }[status],
  async () => { await reading.setReadingExamStatus(exam.id, status); done(); }, { variant: 'button--small button--plain', confirm: { title: STATUS_HELP[status][0], body: STATUS_HELP[status][1] } }));

const KEY_HINTS = { true_false: 'Viết liền bốn ý, ví dụ ĐSSĐ.', short_answer: 'Viết số, ví dụ -4,41.' };
/** Ô nhập đáp án: chọn chữ cái, hoặc gõ với câu đúng sai và câu trả lời ngắn. */
const keyControl = (question) => (KEY_HINTS[question.type] ? el('input', { type: 'text', autocomplete: 'off', value: question.correct ? describeChoice(question.correct) : '' })
  : selectBox({}, [...(question.correct ? [] : [['', 'Chưa có']]), ...question.options.map(({ id }) => [id, id])], question.correct ?? ''));

/** Sửa đáp án và lời giải của một câu. links: các câu cùng nội dung ở đề khác. */
function answerForm(question, links, done) {
  const correct = keyControl(question);
  const original = question.explanation.join('\n');
  const explanation = el('textarea', { rows: 6 });
  explanation.value = original;
  const save = async () => {
    const wrong = forbiddenTags(explanation.value);
    if (wrong.length > 0) throw new Error(`Thẻ không dùng được: ${wrong[0]}. Chỉ dùng b, i, u, sup, br.`);
    const lines = explanation.value === original ? null : explanation.value.split('\n').map((line) => line.trim()).filter(Boolean);
    if (!checkKey(question.type ?? 'single_choice', correct.value)) throw new Error(`Đáp án chưa đúng dạng. ${KEY_HINTS[question.type] ?? 'Chọn một phương án.'}`);
    await reading.setReadingAnswer(question.id, correct.value, lines);
    done();
  };
  return el('div', { class: 'form form--wide answer-form' },
    links.length > 0 ? el('p', { class: 'alert alert--warning' }, 'Câu này cũng có ở đề khác, sửa ở đây thì cần sửa cả ', links.flatMap((id, index) => [index > 0 ? ', ' : '', linkTo(id)]), '.') : null,
    field('Đáp án đúng', correct, KEY_HINTS[question.type]), field('Lời giải, mỗi dòng một đoạn', explanation, question.content ? 'Công thức viết giữa hai dấu $, ví dụ $x^2$. Dấu nhỏ hơn viết \\lt, lớn hơn viết \\gt.' : 'Dùng được thẻ b, i, u, sup, br.'),
    actionButton('Lưu', save, { variant: 'button--small', confirm: { title: `Lưu đáp án câu ${question.number}?`, body: question.content ? 'Bài đang chờ đáp án câu này sẽ được chấm ngay. Câu đã chấm rồi thì giữ nguyên điểm.' : 'Bài đã nộp và đang làm giữ nguyên điểm. Lượt làm mới dùng đáp án mới.' } }));
}

function questionCard(question, links, done) {
  const editor = el('div', {});
  return el('article', { class: 'question-card', id: question.id },
    el('div', { class: 'question-card__head' }, el('h3', { tabindex: '-1' }, `Câu ${question.number}`), !question.correct ? badge('Chưa có đáp án') : question.review_status === 'can_duyet' ? badge('Cần duyệt', 'danger') : question.reviewed_at ? badge('Đã duyệt', 'active') : null),
    el('p', { class: 'hint' }, question.id, question.copied_from ? [', câu thay, lấy từ ', linkTo(question.copied_from)] : null, question.explanation_source === 'bien_soan' ? ', lời giải được biên soạn lại' : ''),
    question.review_note ? alertBox(question.review_note) : null,
    question.content && question.correct && question.review_status === 'can_duyet' ? alertBox('Đáp án đề xuất, chưa được giáo viên kiểm tra.') : null,
    ...questionBody(question, questionStem(question), optionReview(question, { type: question.type, choice: null })),
    isText(question) && question.content.img ? el('details', { ontoggle: (event) => { if (event.target.open && event.target.children.length === 1) event.target.append(sourceImage(question)); } }, el('summary', {}, 'Ảnh gốc để đối chiếu')) : null,
    question.stem_vi ? el('details', {}, el('summary', {}, 'Dịch câu hỏi'), paragraphs([question.stem_vi])) : null,
    question.explanation.length > 0 ? el('details', { open: Boolean(question.content) }, el('summary', {}, 'Lời giải'), solution(question)) : null,
    question.correct && question.review_status === 'can_duyet' ? actionButton('Xác nhận đáp án này', async () => { await reading.setReadingAnswer(question.id, question.correct); done(); }, { variant: 'button--small' }) : null,
    el('button', { type: 'button', class: 'button button--small button--plain', onclick: () => editor.replaceChildren(...(editor.firstChild ? [] : [answerForm(question, links, done)])) }, question.correct ? 'Sửa đáp án' : 'Nhập đáp án'),
    isText(question) ? actionButton('Sửa nội dung', async () => { editor.replaceChildren(await textEditor(question.id, done)); }, { variant: 'button--small button--plain' }) : null, editor);
}

async function examView(id) {
  const [exam, links] = await Promise.all([reading.getAdminReadingExam(id), reading.getLinkedQuestions(id)]);
  if (!exam) return [section(adminHead('Không tìm thấy đề này'))];
  setTitle(exam.title);
  exam.passages ??= [];
  exam.questions ??= [];
  const subject = await getSubjectByBank(exam.subject);
  const hasImages = exam.questions.some((question) => question.content);
  if (hasImages) await signImages(exam.questions);
  const waiting = hasImages ? exam.questions.filter((question) => question.correct && question.review_status === 'can_duyet').length : 0;
  const passages = new Map(exam.passages.map((passage) => [passage.id, passage]));
  const reload = (question) => () => { location.replace(siteUrl(adminReadingPath(id, question))); location.reload(); };
  if (location.hash) requestAnimationFrame(() => document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: 'start' }));
  return [el('div', { class: 'result-reading' }, section(breadcrumb([['Quản trị', 'admin/'], ['Đề và đáp án', adminBankPath(subject.code)], [exam.title]]),
    el('div', { class: 'page-head' }, el('h1', {}, exam.title), el('div', { class: 'page-head__actions' }, hasImages ? linkButton(adminKeysPath(id), 'Nhập nhanh đáp án', 'button--small') : null, waiting === 0 ? null : actionButton(`Duyệt cả ${waiting} đáp án`, async () => { await reading.approveExamKeys(id); reload()(); },
        { variant: 'button--small', confirm: { title: `Duyệt ${waiting} đáp án?`, body: 'Chỉ bấm khi thầy cô đã xem hết các câu. Bài đang chờ sẽ được chấm ngay.' } }), statusBadge(exam.status), statusButtons(exam, reload()))),
    el('p', { class: 'hint' }, `${exam.id}, phiên bản ${exam.version}, ${exam.duration_minutes ? `${exam.duration_minutes} phút` : 'chuyên đề'}. Nguồn: ${exam.source_files.join('; ')}`),
    ...(exam.sections ?? []).map((part) => {
      const questions = exam.questions.filter((question) => question.section_id === part.id).map((question) => ({ ...question, type: part.type }));
      const passage = passages.get(part.passage_id);
      const answer = (number) => {
        const question = questions.find((item) => item.number === number);
        return el('a', { class: 'blank', 'data-filled': true, href: siteUrl(adminReadingPath(id, question.id)) }, `(${number}) `, richText(question.options.find((option) => option.id === question.correct).html));
      };
      return el('section', { class: 'result-part' }, el('h2', {}, `Phần ${part.position}${PART_NAMES[part.type] ? `: ${PART_NAMES[part.type]}` : ''}`), el('p', { class: 'instruction', lang: hasImages ? null : 'en' }, part.instruction),
        el('div', { class: `exam-room ${passage ? '' : 'exam-room--single'}`.trim() },
          passage ? el('div', { class: 'exam-room__passage', tabindex: '0', role: 'region', 'aria-label': `Bài đọc phần ${part.position}` }, passageBody(passage, answer), passage.translation ? el('details', { class: 'translation' }, el('summary', {}, 'Bản dịch bài đọc'), paragraphs(passage.translation)) : null) : null,
          el('div', { class: 'exam-room__questions' }, questions.map((question) => questionCard(question, links[question.id] ?? [], reload(question.id))))));
    })))];
}

/** Tình trạng đáp án của một đề, một dòng. */
const keySummary = (exam) => (exam.question_count === 0 ? 'chỉ có lý thuyết' : exam.co_dap_an === exam.question_count ? 'đủ đáp án'
  : [`có ${exam.co_dap_an}/${exam.question_count} đáp án`, exam.cho_duyet > 0 ? `${exam.cho_duyet} chờ duyệt` : null, exam.bai_dang_cho > 0 ? `${exam.bai_dang_cho} bài đang chờ điểm` : null].filter(Boolean).join(', '));

async function examsTab(redraw, subject) {
  const all = (await reading.getKeyProgress(subject.examBank)) ?? [];
  const exams = all.filter((exam) => exam.status !== 'archived');
  const hidden = all.filter((exam) => exam.status === 'archived');
  if (all.length === 0) return emptyState('Chưa có đề nào', 'Nhập gói đề bằng công cụ dòng lệnh.');
  // Đề có học sinh đang chờ điểm lên đầu.
  const rows = (list) => el('ul', { class: 'row-list' }, list.toSorted((a, b) => b.bai_dang_cho - a.bai_dang_cho).map((exam) => el('li', { class: 'row' },
    el('div', { class: 'row__body' }, el('h3', { class: 'row__title' }, el('a', { href: siteUrl(adminReadingPath(exam.id)) }, exam.title)), el('p', {}, `${exam.id}, ${exam.question_count} câu, ${keySummary(exam)}`)),
    statusBadge(exam.status), exam.co_dap_an < exam.question_count ? linkButton(adminKeysPath(exam.id), 'Nhập đáp án', 'button--small') : null, statusButtons(exam, redraw))));
  const total = (key) => exams.reduce((sum, exam) => sum + exam[key], 0);
  const topics = exams.filter((exam) => exam.kind === 'topic');
  return [total('thieu') + total('cho_duyet') === 0 ? null : el('p', { class: 'lead' }, `Đã có ${formatNumber(total('co_dap_an'))} đáp án dùng để chấm, ${formatNumber(total('cho_duyet'))} đáp án chờ duyệt, còn thiếu ${formatNumber(total('thieu'))}.`),
    topics.length > 0 ? el('section', { class: 'exam-group' }, el('div', { class: 'page-head' }, el('h2', {}, `Chuyên đề (${topics.length})`), linkButton(topicListPath(subject.code), 'Làm thử chuyên đề', 'button--small button--plain')), rows(topics)) : null,
    el('section', { class: 'exam-group' }, el('h2', {}, `Đề thi (${exams.length - topics.length})`), rows(exams.filter((exam) => exam.kind === 'exam'))),
    hidden.length > 0 ? el('details', { class: 'exam-group' }, el('summary', {}, `Đang ẩn (${hidden.length})`), el('p', { class: 'hint' }, 'Học sinh không thấy các đề này. Nội dung và bài làm cũ vẫn còn.'), rows(hidden)) : null].filter(Boolean);
}

/** Duyệt đáp án đề xuất của câu dạng ảnh, gom theo đề. */
async function proposalsView(list, redraw) {
  await signImages(list);
  return [alertBox(`${list.length} đáp án đề xuất, chưa được giáo viên kiểm tra. Đáp án chỉ dùng để chấm sau khi thầy cô duyệt.`),
    ...[...Map.groupBy(list, (item) => item.exam_id)].map(([id, items]) => el('section', { class: 'result-part' },
      el('div', { class: 'page-head' }, el('h2', {}, `${items[0].exam_title} (${items.length})`), actionButton('Duyệt cả nhóm này', async () => { await reading.approveExamKeys(id); redraw(); },
        { variant: 'button--small button--plain', confirm: { title: `Duyệt ${items.length} đáp án?`, body: 'Chỉ bấm khi thầy cô đã xem hết các câu trong nhóm. Bài đang chờ sẽ được chấm ngay.' } })),
      el('div', { class: 'exam-room exam-room--single' }, el('div', { class: 'exam-room__questions' }, items.map((item) => {
        const question = { ...item, id: item.question_id, review_status: 'can_duyet' };
        // Duyệt xong một câu thì chỉ cất câu đó, để không phải cuộn lại từ đầu.
        const card = questionCard(question, [], () => card.replaceWith(el('p', { class: 'alert alert--success', role: 'status' }, `Câu ${item.number}: đã lưu đáp án.`)));
        return card;
      })))))];
}

const REVIEW_BY_EXAM = 200; // nhiều hơn mức này thì duyệt theo từng đề, không tải mọi câu vào một trang

async function reviewTab(redraw, subject) {
  const waiting = ((await reading.getKeyProgress(subject.examBank)) ?? []).filter((exam) => exam.status !== 'archived' && exam.cho_duyet > 0);
  const total = waiting.reduce((sum, exam) => sum + exam.cho_duyet, 0);
  if (total > REVIEW_BY_EXAM) {
    return [alertBox(`${formatNumber(total)} đáp án đề xuất, chưa được giáo viên kiểm tra. Mở từng đề để xem và duyệt. Đáp án chỉ dùng để chấm sau khi thầy cô duyệt.`),
      el('ul', { class: 'row-list' }, waiting.map((exam) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('h3', { class: 'row__title' }, exam.title), el('p', {}, `${exam.id}, ${exam.cho_duyet} đáp án chờ duyệt`)),
        linkButton(adminReadingPath(exam.id), 'Xem và duyệt', 'button--small'))))];
  }
  const list = (await reading.getAnswersToReview()).filter((item) => item.subject === subject.examBank);
  if (list.length === 0) return emptyState('Không có câu nào chờ duyệt', 'Câu nhập về với trạng thái cần duyệt sẽ hiện ở đây.');
  if (list[0].content) return proposalsView(list, redraw);
  const exams = new Map(await Promise.all([...new Set(list.map((item) => item.exam_id))].map(async (id) => [id, await Promise.all([reading.getAdminReadingExam(id), reading.getLinkedQuestions(id)])])));
  return list.map((item) => {
    const [exam, links] = exams.get(item.exam_id);
    const question = exam.questions.find((entry) => entry.id === item.question_id);
    const passage = exam.passages.find((entry) => entry.id === exam.sections.find((part) => part.id === question.section_id).passage_id);
    return el('section', { class: 'result-part' }, el('h2', {}, item.exam_title), el('div', { class: `exam-room ${passage ? '' : 'exam-room--single'}`.trim() },
      passage ? el('div', { class: 'exam-room__passage', tabindex: '0', role: 'region', 'aria-label': 'Bài đọc' }, passageBody(passage, (number) => el('span', { class: 'blank' }, `(${number}) ______`))) : null,
      el('div', { class: 'exam-room__questions' }, questionCard(question, links[question.id] ?? [], redraw))));
  });
}

async function homeView() {
  const subject = await getExamSubject(params.get('mon'));
  const title = `Đề và đáp án môn ${subject.name}`;
  setTitle(title);
  const tabs = { de: examsTab, 'duyet-dap-an': reviewTab };
  return [el('div', { class: 'result-reading' }, section(adminHead(title, linkButton(readingListPath(subject.code), 'Làm thử đề')), ...hashTabs([['de', 'Quản lý đề'], ['duyet-dap-an', 'Duyệt đáp án']], async function draw(key, panel) {
    panel.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    try {
      panel.replaceChildren(...[await tabs[key](() => draw(key, panel), subject)].flat());
    } catch (error) {
      if (error.status === undefined) console.error(error);
      panel.replaceChildren(alertBox(error.message, 'error'));
    }
  })))];
}

await runAdminPage(() => (params.get('de') ? examView(params.get('de')) : homeView()));
