/** Góc học tập: mã học, bài gần đây, câu sai, tiến độ. */
import { el } from '../components/dom.js';
import { alertBox, emptyState, linkButton } from '../components/ui.js';
import { getMyLearning, getMyTasks, redeemCode } from '../repositories/learning-repository.js';
import { notebookPath, readingPracticePath } from '../services/navigation.js';
import { getExamSubjects, getStudyHome, getVisibleSubjects } from '../services/subject-service.js';
import { progressPanel } from './progress-panel.js';
import { loadReports, reportsPanel } from './report-panel.js';
import { openArea, runPage, section, setTitle } from './shell.js';
import { taskPanel } from './task-panel.js';

function codeForm() {
  const input = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'XXXX-XXXX-XXXX', required: true, 'aria-label': 'Mã học' });
  const message = el('div', {});
  return el('form', { class: 'inline-form', onsubmit: async (event) => {
    event.preventDefault();
    try {
      const name = await redeemCode(input.value);
      message.replaceChildren(alertBox(`Bạn đã vào lớp ${name}.`, 'success'));
      setTimeout(() => location.reload(), 1200);
    } catch (error) {
      message.replaceChildren(alertBox(error.message, 'error'));
    }
  } }, input, el('button', { class: 'button', type: 'submit' }, 'Dùng mã'), message);
}

await runPage(async () => {
  const [data, tasks, home, subjects, bankSubjects, reports] = await Promise.all([getMyLearning(), getMyTasks(), getStudyHome(), getVisibleSubjects(), getExamSubjects(), loadReports()]);
  openArea(data.roles);
  // Môn đang mở, cộng môn đã có bài làm: học liệu cất đi thì lịch sử vẫn xem được.
  const active = new Set([...home.filter((entry) => entry.state !== 'preparing').map((entry) => entry.subject), ...data.attempts.map((attempt) => attempt.subject)]);
  const studied = subjects.filter((subject) => active.has(subject.code));
  setTitle('Góc học tập');
  return [section(
    el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, data.name ? `Chào ${data.name}` : 'Góc học tập'),
      el('p', { class: 'lead' }, data.classes.length > 0 ? `Lớp: ${data.classes.join(', ')}` : 'Bạn chưa vào lớp nào.'))),
    taskPanel(tasks, new Map(subjects.map((subject) => [subject.code, subject.name]))),
    el('div', { class: 'dashboard', id: 'mon-dang-hoc' },
      el('section', { class: 'panel', id: 'ma-hoc' }, el('h2', {}, 'Mã học'), el('p', {}, 'Nhập mã thầy đưa để vào lớp và mở khóa học.'), codeForm()),
      el('section', { class: 'panel' }, el('h2', {}, 'Sổ câu sai'), el('p', {}, 'Xem lại câu sai, câu bỏ trống, câu bạn ghim và luyện lại theo chuyên đề.'), linkButton(notebookPath(), 'Mở sổ câu sai')),
      ...bankSubjects.map((subject) => el('section', { class: 'panel' }, el('h2', {}, subject.name), el('p', {}, 'Luyện theo dạng bài và xem lại câu sai.'), linkButton(readingPracticePath(subject.code), 'Vào luyện tập', 'button--plain')))),
    reportsPanel(reports),
    studied.length > 0 ? el('section', { class: 'panel progress-panel', id: 'tien-do' }, el('h2', {}, 'Tiến độ học tập'), progressPanel(studied))
      : el('section', { id: 'bai-da-lam' }, emptyState('Chưa có lượt làm', 'Chọn một môn để bắt đầu.', linkButton('index.html#mon-hoc', 'Chọn môn học'))))];
}, { area: { area: 'student', isHome: true } });
