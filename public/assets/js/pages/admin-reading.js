/** Quản trị đề đọc hiểu: admin/de-anh.html (danh sách, duyệt đáp án) và ?de=<mã> (toàn bộ nội dung, sửa đáp án). */
import { el, siteUrl } from '../components/dom.js';
import { optionReview, paragraphs, passageBody, questionStem } from '../components/reading-view.js';
import { forbiddenTags, richText } from '../components/rich-text.js';
import { actionButton, alertBox, badge, breadcrumb, emptyState, field, hashTabs, linkButton, selectBox } from '../components/ui.js';
import * as reading from '../repositories/reading-repository.js';
import { adminReadingPath, readingListPath } from '../services/navigation.js';
import { adminHead, runAdminPage } from './admin-shell.js';
import { params, section, setTitle } from './shell.js';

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

/** Sửa đáp án và lời giải của một câu. links: các câu cùng nội dung ở đề khác. */
function answerForm(question, links, done) {
  const correct = selectBox({}, question.options.map(({ id }) => [id, id]), question.correct);
  const original = question.explanation.join('\n');
  const explanation = el('textarea', { rows: 6 });
  explanation.value = original;
  const save = async () => {
    const wrong = forbiddenTags(explanation.value);
    if (wrong.length > 0) throw new Error(`Thẻ không dùng được: ${wrong[0]}. Chỉ dùng b, i, u, sup, br.`);
    const lines = explanation.value === original ? null : explanation.value.split('\n').map((line) => line.trim()).filter(Boolean);
    await reading.setReadingAnswer(question.id, correct.value, lines);
    done();
  };
  return el('div', { class: 'form form--wide answer-form' },
    links.length > 0 ? el('p', { class: 'alert alert--warning' }, 'Câu này cũng có ở đề khác, sửa ở đây thì cần sửa cả ', links.flatMap((id, index) => [index > 0 ? ', ' : '', linkTo(id)]), '.') : null,
    field('Đáp án đúng', correct), field('Lời giải, mỗi dòng một đoạn', explanation, 'Dùng được thẻ b, i, u, sup, br.'),
    actionButton('Lưu', save, { variant: 'button--small', confirm: { title: `Lưu đáp án câu ${question.number}?`, body: 'Bài đã nộp và đang làm giữ nguyên điểm. Lượt làm mới dùng đáp án mới.' } }));
}

function questionCard(question, links, done) {
  const editor = el('div', {});
  return el('article', { class: 'question-card', id: question.id },
    el('div', { class: 'question-card__head' }, el('h3', { tabindex: '-1' }, `Câu ${question.number}`), question.review_status === 'can_duyet' ? badge('Cần duyệt', 'danger') : question.reviewed_at ? badge('Đã duyệt', 'active') : null),
    el('p', { class: 'hint' }, question.id, question.copied_from ? [', câu thay, lấy từ ', linkTo(question.copied_from)] : null, question.explanation_source === 'bien_soan' ? ', lời giải được biên soạn lại' : ''),
    question.review_note ? alertBox(question.review_note) : null, questionStem(question), optionReview(question, question.correct, null),
    question.stem_vi ? el('details', {}, el('summary', {}, 'Dịch câu hỏi'), paragraphs([question.stem_vi])) : null,
    el('details', {}, el('summary', {}, 'Lời giải'), paragraphs(question.explanation)),
    question.review_status === 'can_duyet' ? actionButton('Xác nhận đáp án này', async () => { await reading.setReadingAnswer(question.id, question.correct); done(); }, { variant: 'button--small' }) : null,
    el('button', { type: 'button', class: 'button button--small button--plain', onclick: () => editor.replaceChildren(...(editor.firstChild ? [] : [answerForm(question, links, done)])) }, 'Sửa đáp án'), editor);
}

async function examView(id) {
  const [exam, links] = await Promise.all([reading.getAdminReadingExam(id), reading.getLinkedQuestions(id)]);
  if (!exam) return [section(adminHead('Không tìm thấy đề này'))];
  setTitle(exam.title);
  const passages = new Map(exam.passages.map((passage) => [passage.id, passage]));
  const reload = (question) => () => { location.replace(siteUrl(adminReadingPath(id, question))); location.reload(); };
  if (location.hash) requestAnimationFrame(() => document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: 'start' }));
  return [el('div', { class: 'result-reading' }, section(breadcrumb([['Quản trị', 'admin/'], ['Đề đọc hiểu', adminReadingPath()], [exam.title]]),
    el('div', { class: 'page-head' }, el('h1', {}, exam.title), el('div', { class: 'page-head__actions' }, statusBadge(exam.status), statusButtons(exam, reload()))),
    el('p', { class: 'hint' }, `${exam.id}, phiên bản ${exam.version}, ${exam.duration_minutes} phút. Nguồn: ${exam.source_files.join('; ')}`),
    ...exam.sections.map((part) => {
      const questions = exam.questions.filter((question) => question.section_id === part.id);
      const passage = passages.get(part.passage_id);
      const answer = (number) => {
        const question = questions.find((item) => item.number === number);
        return el('a', { class: 'blank', 'data-filled': true, href: siteUrl(adminReadingPath(id, question.id)) }, `(${number}) `, richText(question.options.find((option) => option.id === question.correct).html));
      };
      return el('section', { class: 'result-part' }, el('h2', {}, `Phần ${part.position}`), el('p', { class: 'instruction', lang: 'en' }, part.instruction),
        el('div', { class: `exam-room ${passage ? '' : 'exam-room--single'}`.trim() },
          passage ? el('div', { class: 'exam-room__passage', tabindex: '0', role: 'region', 'aria-label': `Bài đọc phần ${part.position}` }, passageBody(passage, answer), passage.translation ? el('details', { class: 'translation' }, el('summary', {}, 'Bản dịch bài đọc'), paragraphs(passage.translation)) : null) : null,
          el('div', { class: 'exam-room__questions' }, questions.map((question) => questionCard(question, links[question.id] ?? [], reload(question.id))))));
    })))];
}

async function examsTab(redraw) {
  const exams = await reading.listReadingExams();
  if (exams.length === 0) return emptyState('Chưa có đề nào', 'Nhập gói đề bằng npm run import:english.');
  return el('ul', { class: 'row-list' }, exams.map((exam) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('h2', { class: 'row__title' }, el('a', { href: siteUrl(adminReadingPath(exam.id)) }, exam.title)), el('p', {}, `${exam.id}, ${exam.question_count} câu, ${exam.duration_minutes} phút`)),
    statusBadge(exam.status), statusButtons(exam, redraw))));
}

async function reviewTab(redraw) {
  const list = await reading.getAnswersToReview();
  if (list.length === 0) return emptyState('Không có câu nào chờ duyệt', 'Câu nhập về với trạng thái cần duyệt sẽ hiện ở đây.');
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
  setTitle('Đề đọc hiểu');
  const tabs = { de: examsTab, 'duyet-dap-an': reviewTab };
  return [el('div', { class: 'result-reading' }, section(adminHead('Đề đọc hiểu', linkButton(readingListPath, 'Làm thử đề')), ...hashTabs([['de', 'Quản lý đề'], ['duyet-dap-an', 'Duyệt đáp án']], async function draw(key, panel) {
    panel.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    try {
      panel.replaceChildren(...[await tabs[key](() => draw(key, panel))].flat());
    } catch (error) {
      if (error.status === undefined) console.error(error);
      panel.replaceChildren(alertBox(error.message, 'error'));
    }
  })))];
}

await runAdminPage(() => (params.get('de') ? examView(params.get('de')) : homeView()));
