/** Góc học tập: mã học, bài gần đây, câu sai, tiến độ. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, emptyState, linkButton, progress } from '../components/ui.js';
import { signOut } from '../repositories/auth-repository.js';
import { getMyLearning, redeemCode } from '../repositories/learning-repository.js';
import { attemptUrl } from '../services/access-service.js';
import { clearDrafts } from '../services/attempt-session.js';
import { formatDateTime, formatScore, tidyTitle } from '../services/format.js';
import { readingPracticePath, readingResultPath, resultPath } from '../services/navigation.js';
import { getExamSubjects } from '../services/subject-service.js';
import { mistakeButton } from './mistake-practice.js';
import { runPage, section, setTitle } from './shell.js';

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
  const [data, subjects] = await Promise.all([getMyLearning(), getExamSubjects()]);
  setTitle('Góc học tập');
  return [section(
    el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, data.name ? `Chào ${data.name}` : 'Góc học tập'),
      el('p', { class: 'lead' }, data.classes.length > 0 ? `Lớp: ${data.classes.join(', ')}` : 'Bạn chưa vào lớp nào.')),
    el('div', { class: 'page-head__actions' },
      data.roles?.includes('admin') ? linkButton('admin/', 'Quản trị', 'button--plain') : null,
      data.roles?.some((role) => role !== 'student') ? linkButton('teacher/', 'Kết quả lớp', 'button--plain') : null,
      actionButton('Đăng xuất', async () => { clearDrafts(); await signOut(); location.replace(siteUrl('index.html')); }, { variant: 'button--plain' }))),
    el('div', { class: 'dashboard' },
      el('section', { class: 'panel panel--wide', id: 'bai-da-lam' }, el('h2', {}, 'Bài gần đây'), data.attempts.length === 0
        ? emptyState('Chưa có lượt làm', 'Chọn một môn để bắt đầu.', linkButton('index.html#mon-hoc', 'Chọn môn học'))
        : el('ul', { class: 'row-list' }, data.attempts.map((attempt) => el('li', { class: 'row' },
          el('div', { class: 'row__body' }, el('h3', {}, el('a', { href: siteUrl(attempt.status === 'in_progress' ? attemptUrl(attempt) : attempt.engine === 'reading' ? readingResultPath(attempt.id) : resultPath(attempt.id)) }, attempt.title)),
            el('p', {}, formatDateTime(attempt.submitted_at ?? attempt.started_at))),
          attempt.status === 'in_progress' ? badge('Đang làm dở', 'doing') : attempt.pending > 0 ? badge('Chờ điểm', 'doing') : badge(formatScore(attempt.score, attempt.max_score), 'active'))))),
      el('section', { class: 'panel', id: 'ma-hoc' }, el('h2', {}, 'Mã học'), el('p', {}, 'Nhập mã thầy đưa để vào lớp và mở khóa học.'), codeForm()),
      el('section', { class: 'panel' }, el('h2', {}, 'Sổ tay câu sai'), data.mistakes.length === 0 ? el('p', {}, 'Chưa có câu sai nào được ghi lại.')
        : data.mistakes.map((item) => el('div', { class: 'mistake' }, el('p', {}, el('b', {}, item.name), `: còn ${item.remaining} câu cần luyện, đã làm đúng lại ${item.mastered} câu`),
          item.remaining > 0 ? mistakeButton(item.subject) : null))),
      ...subjects.map((subject) => el('section', { class: 'panel' }, el('h2', {}, subject.name), el('p', {}, 'Bài đã làm, câu sai và điểm mạnh, điểm yếu của môn này ở trang riêng.'), linkButton(readingPracticePath(subject.code), 'Luyện tập và tiến bộ', 'button--plain'))),
      data.topics.length > 0 ? el('section', { class: 'panel panel--wide' }, el('h2', {}, 'Theo chuyên đề'), el('ul', { class: 'topic-progress' },
        data.topics.map((topic) => el('li', {}, el('span', {}, tidyTitle(topic.title)), progress(topic.correct, topic.answered, 'câu trả lời đúng'))))) : null))];
});
