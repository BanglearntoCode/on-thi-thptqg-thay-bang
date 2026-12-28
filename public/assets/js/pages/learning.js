/** Góc học tập: mã học, bài gần đây, câu sai, tiến độ. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, emptyState, linkButton } from '../components/ui.js';
import { signOut } from '../repositories/auth-repository.js';
import { getMyLearning, getMyTasks, redeemCode } from '../repositories/learning-repository.js';
import { clearDrafts } from '../services/attempt-session.js';
import { notebookPath, readingPracticePath } from '../services/navigation.js';
import { getExamSubjects, getStudyHome, getVisibleSubjects } from '../services/subject-service.js';
import { progressPanel } from './progress-panel.js';
import { loadReports, reportsPanel } from './report-panel.js';
import { runPage, section, setTitle } from './shell.js';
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
  // Môn đang mở, cộng môn đã có bài làm: học liệu cất đi thì lịch sử vẫn xem được.
  const active = new Set([...home.filter((entry) => entry.state !== 'preparing').map((entry) => entry.subject), ...data.attempts.map((attempt) => attempt.subject)]);
  const studied = subjects.filter((subject) => active.has(subject.code));
  setTitle('Góc học tập');
  return [section(
    el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, data.name ? `Chào ${data.name}` : 'Góc học tập'),
      el('p', { class: 'lead' }, data.classes.length > 0 ? `Lớp: ${data.classes.join(', ')}` : 'Bạn chưa vào lớp nào.')),
    el('div', { class: 'page-head__actions' },
      data.roles?.includes('admin') ? linkButton('admin/', 'Quản trị', 'button--plain') : null,
      data.roles?.some((role) => role !== 'student') ? linkButton('teacher/', 'Lớp của tôi', 'button--plain') : null,
      actionButton('Đăng xuất', async () => { clearDrafts(); await signOut(); location.replace(siteUrl('index.html')); }, { variant: 'button--plain' }))),
    taskPanel(tasks, new Map(subjects.map((subject) => [subject.code, subject.name]))),
    el('div', { class: 'dashboard' },
      el('section', { class: 'panel', id: 'ma-hoc' }, el('h2', {}, 'Mã học'), el('p', {}, 'Nhập mã thầy đưa để vào lớp và mở khóa học.'), codeForm()),
      el('section', { class: 'panel' }, el('h2', {}, 'Sổ câu sai'), el('p', {}, 'Xem lại câu sai, câu bỏ trống, câu bạn ghim và luyện lại theo chuyên đề.'), linkButton(notebookPath(), 'Mở sổ câu sai')),
      ...bankSubjects.map((subject) => el('section', { class: 'panel' }, el('h2', {}, subject.name), el('p', {}, 'Luyện theo dạng bài và xem lại câu sai.'), linkButton(readingPracticePath(subject.code), 'Vào luyện tập', 'button--plain')))),
    reportsPanel(reports),
    studied.length > 0 ? el('section', { class: 'panel progress-panel' }, el('h2', {}, 'Tiến độ học tập'), progressPanel(studied))
      : el('section', { id: 'bai-da-lam' }, emptyState('Chưa có lượt làm', 'Chọn một môn để bắt đầu.', linkButton('index.html#mon-hoc', 'Chọn môn học'))))];
});
