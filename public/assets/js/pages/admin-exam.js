/** Một bài hoặc đề: cài đặt, danh sách lỗi, phát hành. admin/bai.html?ma=<mã> */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, field, linkButton, selectBox } from '../components/ui.js';
import * as admin from '../repositories/admin-repository.js';
import { formatNumber } from '../services/format.js';
import { adminExamPath, examPath, reviewPath } from '../services/navigation.js';
import { adminHead, runAdminPage } from './admin-shell.js';
import { params, section, setTitle } from './shell.js';

const POLICIES = [['after_submit', 'Ngay sau khi nộp'], ['after_due', 'Sau hạn nộp của bài giao'], ['manual', 'Khi quản trị bấm mở']];

function settingsForm(exam) {
  const isDraft = exam.status === 'draft';
  const minutes = el('input', { type: 'number', min: 1, max: 600, value: exam.duration_seconds ? exam.duration_seconds / 60 : '', disabled: !isDraft });
  const attempts = el('input', { type: 'number', min: 1, value: exam.max_attempts ?? '' });
  const policy = selectBox({}, POLICIES, exam.answer_policy);
  const scores = exam.sections.map((part) => {
    const scale = part.type === 'true_false_group' ? part.scoring.true_false_scale : [part.scoring.points_per_question];
    return { part, inputs: scale.map((value, index) => el('input', { type: 'number', min: 0, step: 'any', value, disabled: !isDraft, 'aria-label': part.type === 'true_false_group' ? `${part.title}, đúng ${index + 1} ý` : `${part.title}, điểm mỗi câu` })) };
  });
  return el('section', { class: 'panel' }, el('h2', {}, 'Cài đặt'), el('div', { class: 'form' },
    field('Thời gian (phút)', minutes, 'Để trống là không giới hạn giờ.'), field('Số lượt làm tối đa', attempts, 'Để trống là không giới hạn.'), field('Mở đáp án', policy),
    scores.map(({ part, inputs }) => el('fieldset', { class: 'scores' }, el('legend', {}, `${part.title} (${part.questions} câu)`), el('span', {}, part.type === 'true_false_group' ? 'Điểm khi đúng 1, 2, 3, 4 ý' : 'Điểm mỗi câu đúng'), el('div', { class: 'scores__inputs' }, inputs))),
    isDraft ? null : el('p', { class: 'hint' }, 'Bài đang mở nên không đổi được thời gian và thang điểm.'),
    actionButton('Lưu cài đặt', async () => {
      const scoring = isDraft ? Object.fromEntries(scores.map(({ part, inputs }) => {
        const values = inputs.map((input) => Number(input.value));
        return [part.position, part.type === 'true_false_group' ? { points_per_question: values.at(-1), true_false_scale: values } : { points_per_question: values[0] }];
      })) : {};
      await admin.updateExam(exam.code, { durationSeconds: minutes.value ? Number(minutes.value) * 60 : null, maxAttempts: attempts.value ? Number(attempts.value) : null, answerPolicy: policy.value, scoring });
      location.reload();
    }, { variant: 'button--plain' })));
}

await runAdminPage(async () => {
  const exam = await admin.getAdminExam(params.get('ma'));
  setTitle(exam.title);
  const reload = () => location.reload();
  const questions = new Map();
  for (const { question, problem } of exam.problems) if (question) questions.set(question, [...(questions.get(question) ?? []), problem]);
  sessionStorage.setItem('on-thi-ds-cau', JSON.stringify([...questions.keys()]));
  const total = exam.sections.reduce((sum, part) => sum + part.questions * (part.type === 'true_false_group' ? part.scoring.true_false_scale.at(-1) : part.scoring.points_per_question), 0);
  const ready = exam.problems.length === 0;
  const summary = `${exam.sections.reduce((sum, part) => sum + part.questions, 0)} câu, ${exam.duration_seconds ? `${exam.duration_seconds / 60} phút` : 'không giới hạn giờ'}, thang điểm ${formatNumber(total)}`;
  return [section(adminHead(exam.title, linkButton(examPath(exam.code), 'Xem như học sinh', 'button--plain')),
    el('p', {}, badge({ published: 'Đang mở', draft: 'Chưa mở', archived: 'Đã cất' }[exam.status], exam.status === 'published' ? 'active' : ''), ` ${summary}. Phiên bản ${exam.version}.`),
    el('div', { class: 'admin-grid' },
      el('section', { class: 'panel' }, el('h2', {}, ready ? 'Đủ điều kiện mở' : `${questions.size} câu chưa sẵn sàng`),
        exam.problems.filter((item) => !item.question).map((item) => alertBox(item.problem)),
        el('div', { class: 'intro__actions' },
          exam.status === 'published' ? actionButton('Đóng bài', async () => { await admin.setExamStatus(exam.code, 'archived'); reload(); }, { variant: 'button--plain', confirm: { title: 'Đóng bài này?', body: 'Bài sẽ biến khỏi danh sách của học sinh. Kết quả đã làm vẫn xem được, và bạn mở lại được.' } })
            : ready ? actionButton('Mở cho học sinh', async () => { await admin.setExamStatus(exam.code, 'published', true); reload(); }, { confirm: { title: 'Mở bài cho học sinh?', accept: 'Xác nhận và mở', body: `Bạn xác nhận cài đặt này: ${summary}. Học sinh có quyền sẽ làm được khi khóa học đang mở.` } }) : null,
          exam.kind === 'practice' && !ready ? actionButton('Tạo bộ nhỏ từ các câu đã sẵn sàng', async () => location.assign(siteUrl(adminExamPath(await admin.createSubset(exam.code)))), { variant: 'button--plain' }) : null,
          exam.status === 'published' && exam.answer_policy !== 'after_submit' && !exam.answers_released_at ? actionButton('Mở đáp án ngay', async () => { await admin.releaseAnswers(exam.code); reload(); }, { variant: 'button--plain', confirm: { title: 'Mở đáp án cho mọi học sinh đã nộp?', body: 'Bước này không thu lại được.' } }) : null),
        questions.size > 0 ? el('ul', { class: 'problem-list' }, [...questions].map(([code, problems]) => el('li', {}, el('a', { href: siteUrl(reviewPath(code)) }, code), el('span', {}, problems.join('. '))))) : null),
      settingsForm(exam)))];
});
