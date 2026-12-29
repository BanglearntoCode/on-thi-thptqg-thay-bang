/** Một bài hoặc đề: cài đặt, danh sách lỗi, phát hành. admin/bai.html?ma=<mã> */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, field, linkButton, selectBox } from '../components/ui.js';
import * as admin from '../repositories/admin-repository.js';
import { formatDateTime, formatNumber } from '../services/format.js';
import { contentView } from '../components/content-view.js';
import { textToBlocks } from '../services/question-text.js';
import { adminExamPath, examPath, reviewPath } from '../services/navigation.js';
import { adminHead, runAdminPage } from './admin-shell.js';
import { params, section, setTitle } from './shell.js';

const POLICIES = [['after_submit', 'Ngay sau khi nộp'], ['after_due', 'Sau hạn nộp của bài giao'], ['manual', 'Khi quản trị bấm mở']];

function settingsForm(exam) {
  const isDraft = exam.status === 'draft';
  const minutes = el('input', { type: 'number', min: 1, max: 600, value: exam.duration_seconds ? exam.duration_seconds / 60 : '', disabled: !isDraft });
  const attempts = el('input', { type: 'number', min: 1, max: 15, value: exam.max_attempts ?? '' });
  const policy = selectBox({}, POLICIES, exam.answer_policy);
  const scores = exam.sections.map((part) => {
    const scale = part.type === 'true_false_group' ? part.scoring.true_false_scale : [part.scoring.points_per_question];
    return { part, inputs: scale.map((value, index) => el('input', { type: 'number', min: 0, step: 'any', value, disabled: !isDraft, 'aria-label': part.type === 'true_false_group' ? `${part.title}, đúng ${index + 1} ý` : `${part.title}, điểm mỗi câu` })) };
  });
  return el('section', { class: 'panel' }, el('h2', {}, 'Cài đặt'), el('div', { class: 'form' },
    field('Thời gian (phút)', minutes, 'Để trống là không giới hạn giờ.'), field('Số lượt làm tối đa', attempts, 'Để trống là 15 lượt, mức cao nhất cho mỗi học sinh.'), field('Mở đáp án', policy),
    scores.map(({ part, inputs }) => el('fieldset', { class: 'scores' }, el('legend', {}, `${part.title} (${part.questions} câu)`), el('span', {}, part.type === 'true_false_group' ? 'Điểm khi đúng 1, 2, 3, 4 ý' : 'Điểm mỗi câu đúng'), el('div', { class: 'scores__inputs' }, inputs))),
    isDraft ? null : el('p', { class: 'hint' }, exam.status === 'admin_only' ? 'Muốn đổi thời gian và thang điểm, đóng đề về bản nháp ở Quản lý học liệu trước.' : 'Bài đang mở nên không đổi được thời gian và thang điểm.'),
    actionButton('Lưu cài đặt', async () => {
      const scoring = isDraft ? Object.fromEntries(scores.map(({ part, inputs }) => {
        const values = inputs.map((input) => Number(input.value));
        return [part.position, part.type === 'true_false_group' ? { points_per_question: values.at(-1), true_false_scale: values } : { points_per_question: values[0] }];
      })) : {};
      await admin.updateExam(exam.code, { durationSeconds: minutes.value ? Number(minutes.value) * 60 : null, maxAttempts: attempts.value ? Number(attempts.value) : null, answerPolicy: policy.value, scoring });
      location.reload();
    }, { variant: 'button--plain' })));
}

/** Hằng số in ở đầu đề. Bản tách từ PDF hay mất số mũ, nên quản trị sửa lại rồi mới xác nhận. */
function noteForm(exam) {
  if (!exam.note) return null;
  const text = el('textarea', { rows: 4 }, exam.note.text ?? exam.note.source_text);
  const preview = el('div', { class: 'preview' }, contentView(textToBlocks(text.value)));
  text.addEventListener('input', () => preview.replaceChildren(contentView(textToBlocks(text.value))));
  return el('section', { class: 'panel' }, el('h2', {}, 'Hằng số ở đầu đề'), exam.note.confirmed_at ? alertBox(`Đã xác nhận ${formatDateTime(exam.note.confirmed_at)}.`, 'success') : null,
    el('div', { class: 'form' }, field('Học sinh thấy ở mọi câu của đề', text, 'Sửa lại số mũ, đơn vị cho đúng. Công thức viết giữa hai dấu $.'), preview,
      actionButton(exam.note.confirmed_at ? 'Lưu lại' : 'Xác nhận', async () => { await admin.confirmExamNote(exam.code, text.value); location.reload(); }, { variant: 'button--plain' })));
}

function rightsBox(exam) {
  const waiting = (exam.rights ?? []).filter((item) => !item.confirmed_at);
  if (waiting.length === 0) return null;
  return el('section', { class: 'panel' }, el('h2', {}, 'Quyền sử dụng tài liệu'), waiting.map((item) => el('p', {}, el('b', {}, item.file_name), `. ${item.note}`)),
    actionButton('Tôi được phép dùng tài liệu này', async () => { await admin.confirmRights(exam.code); location.reload(); }, { variant: 'button--plain',
      confirm: { title: 'Xác nhận quyền sử dụng?', body: 'Bạn xác nhận được phép dùng đề và lời giải này cho học sinh. Việc xác nhận được lưu lại kèm tên bạn.' } }));
}

/** Đề tự tạo: mỗi phần lấy bao nhiêu câu ở chuyên đề nào. Tổng số câu của phần không đổi. */
function blueprintForm(exam) {
  const topics = exam.topics.map((topic) => [topic.code, topic.title]);
  return el('section', { class: 'panel' }, el('h2', {}, 'Phân bổ chuyên đề'), exam.sections.map((part) => {
    const rows = el('div', { class: 'blueprint' });
    const sum = el('p', { class: 'hint', role: 'status' });
    const read = () => [...rows.children].map((row) => ({ topic: row.querySelector('select').value || null, count: Number(row.querySelector('input').value) }));
    const count = () => { const total = read().reduce((all, row) => all + row.count, 0); sum.textContent = `Tổng ${total}/${part.questions} câu`; };
    const add = ({ topic, count: value }) => rows.append(el('div', { class: 'blueprint__row' }, selectBox({ 'aria-label': `${part.title}, chuyên đề` }, [['', 'Bất kỳ chuyên đề nào'], ...topics], topic ?? ''),
      el('input', { type: 'number', min: 1, max: 99, value, 'aria-label': `${part.title}, số câu` }), el('button', { type: 'button', class: 'link-button', onclick: (event) => { event.target.closest('.blueprint__row').remove(); count(); } }, 'Bỏ')));
    part.blueprint.forEach(add);
    count();
    return el('fieldset', { class: 'scores', oninput: count }, el('legend', {}, part.title), rows, sum, el('div', { class: 'intro__actions' },
      el('button', { type: 'button', class: 'button button--small button--plain', onclick: () => { add({ topic: null, count: 1 }); count(); } }, 'Thêm chuyên đề'),
      actionButton('Lưu phần này', async () => { await admin.setBlueprint(exam.code, part.position, read()); location.reload(); }, { variant: 'button--small button--plain' })));
  }));
}

await runAdminPage(async () => {
  const exam = await admin.getAdminExam(params.get('ma'));
  setTitle(exam.title);
  const reload = () => location.reload();
  const questions = new Map();
  for (const { question, problem } of exam.problems) if (question) questions.set(question, [...(questions.get(question) ?? []), problem]);
  sessionStorage.setItem('on-thi-ds-cau', JSON.stringify(questions.size > 0 ? [...questions.keys()].sort((a, b) => exam.items.indexOf(a) - exam.items.indexOf(b)) : exam.items));
  const total = exam.sections.reduce((sum, part) => sum + part.questions * (part.type === 'true_false_group' ? part.scoring.true_false_scale.at(-1) : part.scoring.points_per_question), 0);
  const ready = exam.problems.length === 0;
  // Database chưa có hàm này thì chỉ không hiện nút.
  const approvable = questions.size > 0 && !exam.is_generated ? (await admin.approveExam(exam.code, false).catch(() => null))?.count ?? 0 : 0;
  const undoable = exam.status === 'draft' && !exam.is_generated ? await admin.undoReplacements(exam.code, false).catch(() => []) : [];
  const summary = `${exam.sections.reduce((sum, part) => sum + part.questions, 0)} câu, ${exam.duration_seconds ? `${exam.duration_seconds / 60} phút` : 'không giới hạn giờ'}, thang điểm ${formatNumber(total)}`;
  return [section(adminHead(exam.title, linkButton(examPath(exam.code), 'Xem như học sinh', 'button--plain')),
    el('p', {}, badge({ published: 'Đang mở', admin_only: 'Chỉ quản trị viên', draft: 'Chưa mở', archived: 'Đã cất' }[exam.status], exam.status === 'published' ? 'active' : ''), ` ${summary}. Phiên bản ${exam.version}.`),
    exam.approval_note ? el('p', { class: 'hint' }, exam.approval_note) : null,
    el('div', { class: 'admin-grid' },
      el('section', { class: 'panel' }, el('h2', {}, ready ? (exam.status === 'admin_only' ? 'Chỉ quản trị viên thấy đề này' : 'Đủ điều kiện mở') : exam.is_generated ? 'Chưa mở được' : `${questions.size} câu chưa sẵn sàng`),
        exam.problems.filter((item) => !item.question).map((item) => alertBox(item.problem)),
        el('div', { class: 'intro__actions' },
          exam.status === 'published' ? actionButton('Đóng bài', async () => { await admin.setExamStatus(exam.code, 'archived'); reload(); }, { variant: 'button--plain', confirm: { title: 'Đóng bài này?', body: 'Bài sẽ biến khỏi danh sách của học sinh. Kết quả đã làm vẫn xem được, và bạn mở lại được.' } })
            : ready ? actionButton('Mở cho học sinh', async () => { await admin.setExamStatus(exam.code, 'published', true); reload(); }, { confirm: { title: 'Mở bài cho học sinh?', accept: 'Xác nhận và mở', body: `Bạn xác nhận cài đặt này: ${summary}. Học sinh có quyền sẽ làm được khi khóa học đang mở.` } }) : null,
          exam.status === 'draft' && ready ? actionButton('Chỉ quản trị viên', async () => { await admin.setExamStatus(exam.code, 'admin_only'); reload(); }, { variant: 'button--plain' }) : null,
          exam.kind === 'practice' && !ready ? actionButton('Tạo bộ nhỏ từ các câu đã sẵn sàng', async () => location.assign(siteUrl(adminExamPath(await admin.createSubset(exam.code)))), { variant: 'button--plain' }) : null,
          exam.status === 'published' && exam.answer_policy !== 'after_submit' && !exam.answers_released_at ? actionButton('Mở đáp án ngay', async () => { await admin.releaseAnswers(exam.code); reload(); }, { variant: 'button--plain', confirm: { title: 'Mở đáp án cho mọi học sinh đã nộp?', body: 'Bước này không thu lại được.' } }) : null),
        exam.items.length > 0 ? linkButton(reviewPath(questions.keys().next().value ?? exam.items[0]), questions.size > 0 ? 'Bắt đầu duyệt từ câu đầu tiên' : 'Xem lại từng câu', 'button--plain button--small') : null,
        undoable.length === 0 ? null : el('div', {}, el('p', {}, `Đề đang có ${undoable.length} câu đã thay.`), actionButton('Trả lại các câu cũ', async () => { await admin.undoReplacements(exam.code, true); reload(); },
          { variant: 'button--plain button--small', confirm: { title: 'Trả lại các câu cũ?', body: `Đề lấy lại ${undoable.length} câu ban đầu, đúng phiên bản lúc thay. Câu đã thay vào vẫn còn trong ngân hàng.` } })),
        approvable > 0 ? el('div', {}, el('p', {}, `${approvable} câu có đáp án trùng với tài liệu gốc và không có ghi chú nào cần xem.`),
          actionButton(`Duyệt ${approvable} câu này một lần`, async () => { await admin.approveExam(exam.code, true); reload(); }, { variant: 'button--plain', confirm: { title: `Duyệt ${approvable} câu cùng lúc?`,
            accept: 'Duyệt', body: 'Nội dung, đáp án và lời giải của các câu này được coi là bạn đã kiểm tra. Các câu còn lại vẫn duyệt từng câu. Đề chỉ tới học sinh khi bạn bấm mở.' } })) : null,
        questions.size > 0 ? el('ul', { class: 'problem-list' }, [...questions].map(([code, problems]) => el('li', {}, el('a', { href: siteUrl(reviewPath(code)) }, code), el('span', {}, problems.join('. '))))) : null),
      el('div', { class: 'admin-side' }, exam.is_generated ? blueprintForm(exam) : null, noteForm(exam), rightsBox(exam), settingsForm(exam))))];
});
