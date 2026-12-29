/** Góc học tập: một việc nên làm tiếp, bài được giao, môn đang học, tiến độ, sổ câu sai. Chưa có mã thì ô nhập mã và đề miễn phí nằm trên cùng. */
import { el, siteUrl } from '../components/dom.js';
import { contactBox } from '../components/contact.js';
import { subjectEntries, subjectIcon, subjectOffers } from '../components/subject-card.js';
import { alertBox, emptyState, linkButton } from '../components/ui.js';
import { getMyLearning, getMyTasks, getStudyStats, redeemCode } from '../repositories/learning-repository.js';
import { loadEntry } from '../services/entry-service.js';
import { entryPath, notebookPath, readingPracticePath } from '../services/navigation.js';
import { adviceStep, newStep, urgentStep } from '../services/next-step.js';
import { getStudyHome, getSubjectPath, getVisibleSubjects } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';
import { progressPanel } from './progress-panel.js';
import { loadReports, reportsPanel } from './report-panel.js';
import { openArea, runPage, section, setTitle } from './shell.js';
import { taskAction, taskPanel } from './task-panel.js';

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

const stepCard = (step) => [el('div', { class: 'next-step__body' }, el('p', { class: 'next-step__label' }, step.label), el('h3', {}, step.title), el('p', {}, step.reason)), step.task ? taskAction(step.task) : linkButton(step.path, step.action)];

/** Bài dở và bài được giao hiện ngay. Gợi ý ôn phải hỏi thống kê từng môn, nên chỉ tải khi không có hai việc trên và không giữ cả trang chờ. */
function nextStep({ data, tasks, home, offers, names }) {
  const host = el('section', { class: 'panel next-step', id: 'hom-nay', 'aria-label': 'Nên làm tiếp', 'aria-live': 'polite' });
  const show = (step) => host.replaceChildren(el('h2', {}, 'Nên làm tiếp'), el('div', { class: 'next-step__row' }, step ? stepCard(step)
    : el('p', {}, 'Bạn chưa có bài nào để làm tiếp. Nhập mã học để mở thêm bài.')));
  const urgent = urgentStep({ attempts: data.attempts, tasks });
  if (urgent) { show(urgent); return host; }
  host.replaceChildren(el('h2', {}, 'Nên làm tiếp'), el('p', { class: 'loading', role: 'status' }, 'Đang tìm bài phù hợp…'));
  const studied = [...new Set(data.attempts.map((attempt) => attempt.subject).filter(Boolean))];
  Promise.all(studied.map((subject) => getStudyStats({ subject }).then((stats) => [subject, stats], () => [subject, {}])))
    .then((stats) => show(adviceStep(stats, names) ?? newStep({ attempts: data.attempts, home, offers, names })));
  return host;
}

const codePanel = () => el('section', { class: 'panel', id: 'ma-hoc' }, el('h2', {}, 'Nhập mã học'), el('p', {}, 'Nhập mã thầy đưa để vào lớp và mở khóa học.'), codeForm(), contactBox('Chưa có mã? Hỏi thầy Bằng để nhận mã học'));
/** Đã học rồi thì ô nhập mã gập lại ở cuối trang; tới bằng liên kết #ma-hoc thì tự mở. */
function foldedCode() {
  const box = el('details', { class: 'panel fold-code', id: 'ma-hoc' }, el('summary', {}, 'Nhập thêm mã học'), codeForm(), contactBox('Cần thêm mã? Hỏi thầy Bằng'));
  const open = () => { if (location.hash === '#ma-hoc') box.open = true; };
  addEventListener('hashchange', open);
  open();
  return box;
}

const freePanel = (subjects, offers) => {
  const list = subjects.filter((subject) => offers.get(subject.code)?.free);
  return list.length === 0 ? null : el('section', { class: 'panel', id: 'de-mien-phi' }, el('h2', {}, 'Đề miễn phí'), el('p', {}, 'Mỗi môn một đề đầy đủ, có lời giải, không cần mã học.'),
    el('div', { class: 'free-list' }, list.map((subject) => el('div', { class: 'free-list__item', vars: { '--subject': subject.color } }, subjectIcon(subject), el('h3', {}, subject.name), subjectOffers(subject, { free: offers.get(subject.code).free })))));
};

/** Kết quả đầu vào, hoặc lối vào bài kiểm tra khi chưa làm. */
const entryPanel = (entry, names) => (entry ? el('section', { class: 'panel', id: 'dau-vao' }, el('h2', {}, 'Kiểm tra đầu vào'),
  el('p', {}, entry.results.size > 0 ? [...entry.results.values()].map((item) => `${names.get(item.subject)} ${item.correct}/${item.count}`).join(', ') : 'Ba bài 12 câu, cho biết nên bắt đầu từ môn nào.'),
  linkButton(entryPath(), entry.results.size > 0 ? 'Xem kết quả' : 'Làm bài', 'button--plain')) : null);

const subjectPanel = (subject, home) => el('li', { class: 'subject-card', vars: { '--subject': subject.color } }, el('div', { class: 'subject-card__head' }, subjectIcon(subject), el('h3', {}, el('a', { href: siteUrl(getSubjectPath(subject.code)) }, subject.name))),
  subjectEntries(subject, home.filter((entry) => entry.subject === subject.code)), subject.examBank ? linkButton(readingPracticePath(subject.code), 'Luyện tập và tiến bộ', 'button--small button--plain') : null);

await runPage(async () => {
  const [data, tasks, home, subjects, reports, offers, entry] = await Promise.all([getMyLearning(), getMyTasks(), getStudyHome(), getVisibleSubjects(), loadReports(), getOffers(), loadEntry().catch(() => null)]);
  openArea(data.roles);
  const names = new Map(subjects.map((subject) => [subject.code, subject.name]));
  // Môn đang mở, cộng môn đã có bài làm: học liệu cất đi thì lịch sử vẫn xem được.
  const active = new Set([...home.filter((entry) => entry.state !== 'preparing').map((entry) => entry.subject), ...data.attempts.map((attempt) => attempt.subject)]);
  const studied = subjects.filter((subject) => active.has(subject.code));
  const learning = subjects.filter((subject) => home.some((entry) => entry.subject === subject.code && (entry.granted > 0 || entry.state === 'resume')));
  // Có lớp, hoặc được cấp quyền riêng, là đã học được.
  const hasJoined = data.classes.length > 0 || home.some((entry) => entry.granted > 0);
  const next = nextStep({ data, tasks, home, offers, names });
  const free = freePanel(subjects, offers);
  setTitle('Góc học tập');
  return [section(
    el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, data.name ? `Chào ${data.name}` : 'Góc học tập'),
      el('p', { class: 'lead' }, data.classes.length > 0 ? `Lớp: ${data.classes.join(', ')}` : 'Bạn chưa vào lớp nào.'))),
    el('div', { class: 'study-stack' },
      ...[hasJoined ? next : [el('div', { class: 'dashboard' }, codePanel(), free), data.attempts.length > 0 ? next : null],
      taskPanel(tasks, names) ?? el('section', { class: 'panel', id: 'bai-duoc-giao' }, el('h2', {}, 'Bài được giao'), el('p', {}, data.classes.length > 0 ? 'Lớp bạn chưa có bài nào được giao.' : 'Vào lớp bằng mã học thì bài thầy cô giao sẽ hiện ở đây.')),
      el('section', { id: 'mon-dang-hoc' }, el('h2', {}, 'Môn đang học'), learning.length === 0 ? el('p', {}, 'Bạn chưa mở khóa môn nào.') : el('ul', { class: 'subject-grid' }, learning.map((subject) => subjectPanel(subject, home))),
        el('p', {}, el('a', { class: 'more-link', href: siteUrl('index.html#mon-hoc') }, 'Xem tất cả môn học'))),
      data.attempts.length > 0 ? el('section', { class: 'panel progress-panel', id: 'tien-do' }, el('h2', {}, 'Tiến độ học tập'), progressPanel(studied))
        : el('section', { id: 'tien-do' }, el('h2', {}, 'Tiến độ học tập'), emptyState('Chưa có lượt làm', 'Làm bài đầu tiên thì tiến độ sẽ hiện ở đây.')),
      el('section', { class: 'panel', id: 'so-cau-sai' }, el('h2', {}, 'Sổ câu sai'), el('p', {}, 'Xem lại câu sai, câu bỏ trống, câu bạn ghim và luyện lại theo chuyên đề.'), linkButton(notebookPath(), 'Mở sổ câu sai', 'button--plain')),
      entryPanel(entry, names),
      reportsPanel(reports),
      hasJoined ? [free, foldedCode()] : null].flat().filter(Boolean)))];
}, { area: { area: 'student', isHome: true } });
