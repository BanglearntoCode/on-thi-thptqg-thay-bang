/** Góc học tập, theo #hash: Trang chủ, Môn học, Luyện đề, Chăm học, Trang cá nhân. Địa chỉ cũ của từng phần dẫn tới mục đang chứa nó (config/areas.js). */
import { viewOf } from '../config/areas.js';
import { PROGRAM_PARTS } from '../config/programs.js';
import { el, siteUrl } from '../components/dom.js';
import { askEntryChoice } from '../components/entry-dialog.js';
import { programBadge } from '../components/program-link.js';
import { subjectEntries, subjectIcon, subjectLink, subjectOffers, subjectTiles } from '../components/subject-card.js';
import { actionButton, emptyState, linkButton, progress } from '../components/ui.js';
import { getMyLearning, getMyTasks, getStudyStats } from '../repositories/learning-repository.js';
import { loadBlocks, loadEntry, planOf, saveChoice, shouldAsk, snooze } from '../services/entry-service.js';
import { examDay } from '../services/exam-day.js';
import { formatNumber } from '../services/format.js';
import { needsEntry, splitSubjects, suggestChoice } from '../services/my-subjects.js';
import { challengePath, entryPath, planPath, programPath, readingPracticePath } from '../services/navigation.js';
import { waitingTasks } from '../services/next-step.js';
import { watchPrograms } from '../services/program-service.js';
import { averageText } from '../services/stats-service.js';
import { getStudyHome, getSubjectPath, getVisibleSubjects, isReady } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';
import { countdownLine, nextStep } from './next-step-strip.js';
import { newsLine } from './news-line.js';
import { progressPanel } from './progress-panel.js';
import { loadReports } from './report-panel.js';
import { countTasks, openArea, runPage, section, setTitle } from './shell.js';
import { studentExams } from './student-exams.js';
import { codePanel, studentProfile } from './student-profile.js';
import { studyHabit } from './study-habit.js';
import { taskPanel } from './task-panel.js';

const freePanel = (subjects, offers) => {
  const list = subjects.filter((subject) => offers.get(subject.code)?.free);
  return list.length === 0 ? null : el('section', { class: 'panel', id: 'de-mien-phi' }, el('h2', {}, 'Đề miễn phí'), el('p', {}, 'Mỗi môn một đề đầy đủ, có lời giải, không cần mã học.'),
    el('div', { class: 'free-list' }, list.map((subject) => el('div', { class: 'free-list__item', vars: { '--subject': subject.color } }, subjectIcon(subject), el('h3', {}, subject.name), subjectOffers(subject, { free: offers.get(subject.code).free })))));
};

/** Dải nhắc học sinh chưa chọn môn. Không chặn việc học, bấm Để sau thì 7 ngày nữa mới nhắc lại. */
function choiceStrip(entry, changeChoice) {
  if (!entry || !shouldAsk(entry, true)) return null;
  const strip = el('section', { class: 'choice-strip', 'aria-label': 'Chọn môn thi' }, el('p', {}, el('b', {}, 'Bạn thi những môn nào?'), ' Chọn một lần, website chỉ hiện môn bạn cần.'),
    el('div', { class: 'choice-strip__actions' }, actionButton('Chọn môn thi', changeChoice, { variant: 'button--small button--plain' }), el('button', { type: 'button', class: 'link-button', onclick: () => { snooze(); strip.remove(); } }, 'Để sau')));
  return strip;
}

function homeView({ data, tasks, home, offers, names, entry, changeChoice, mine, others, hasJoined, news }) {
  const countdown = el('div', { class: 'countdown-place' });
  examDay((day) => { const line = countdownLine(day); countdown.replaceChildren(...[line, line && el('a', { class: 'more-link', href: siteUrl(planPath) }, 'Xem lộ trình')].filter(Boolean)); });
  const waiting = waitingTasks(tasks);
  const assigned = taskPanel(tasks, names);
  const next = nextStep({ data, tasks, home, offers, names, missionFirst: new URLSearchParams(location.search).get('tu') === 'nhac' });
  const free = freePanel(mine, offers);
  const ready = mine.filter((subject) => isReady(home.filter((item) => item.subject === subject.code)));
  // Chưa chọn môn và chưa học gì thì mọi môn đều hiện, ô nào cũng "Chưa bắt đầu" là thừa.
  const studied = others.length > 0 ? new Set(data.attempts.map((attempt) => attempt.subject)) : null;
  const tiles = ready.length > 0 ? el('section', {}, el('h2', {}, studied ? 'Môn của bạn' : 'Chọn môn để học'), subjectTiles(ready, studied)) : null;
  return [el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, data.name ? `Chào ${data.name}` : 'Trang chủ'),
    el('p', { class: 'lead' }, data.classes.length > 0 ? `Lớp: ${data.classes.join(', ')}` : 'Bạn chưa vào lớp nào.'), countdown)),
  el('div', { class: 'study-stack' }, ...[choiceStrip(entry, changeChoice), waiting.length > 0 ? assigned : null,
    ...(hasJoined ? [next] : [el('div', { class: 'dashboard' }, codePanel('nhap-ma'), free), data.attempts.length > 0 ? next : null]),
    waiting.length > 0 ? null : assigned, tiles, hasJoined ? free : null, news].filter(Boolean))];
}

/** Điểm thật cạnh điểm mục tiêu, và số chuyên đề đã xong. Tải sau, để thẻ môn hiện ngay. */
function subjectProgress(subject, goal, hasAttempts) {
  const host = el('div', { class: 'subject-progress' });
  const goalText = goal ? `Mục tiêu ${formatNumber(goal)}` : null;
  if (goalText) host.append(el('p', {}, goalText));
  if (hasAttempts) getStudyStats({ subject: subject.code }).then((stats) => host.replaceChildren(...[
    el('p', {}, ['Đề luyện: ', el('b', {}, averageText(stats.attempts.exam)), goalText ? `. ${goalText}` : '']),
    stats.topics.length > 0 ? progress(stats.topics.filter((topic) => topic.state === 'done').length, stats.topics.length, 'chuyên đề hoàn thành') : null,
    el('a', { class: 'more-link', href: siteUrl(`hoc-tap.html?mon=${subject.code}#cham-hoc`) }, 'Xem tiến độ')].filter(Boolean)), () => {});
  return host;
}

function subjectsView({ mine, others, home, offers, entry, data, changeChoice }) {
  const of = (subject) => home.filter((item) => item.subject === subject.code);
  const studied = new Set(data.attempts.map((attempt) => attempt.subject));
  const card = (subject) => el('li', { class: 'subject-card', 'data-subject': subject.code, vars: { '--subject': subject.color } },
    el('div', { class: 'subject-card__head' }, subjectIcon(subject), el('h2', {}, el('a', { href: siteUrl(getSubjectPath(subject.code)) }, subject.name))),
    subjectProgress(subject, entry?.choice?.goals?.[subject.code], studied.has(subject.code)), subjectEntries(subject, of(subject)),
    subject.examBank && isReady(of(subject)) ? linkButton(readingPracticePath(subject.code), 'Luyện tập và tiến bộ', 'button--small button--plain') : null);
  const ready = others.filter((subject) => isReady(of(subject)));
  const waiting = others.filter((subject) => !ready.includes(subject));
  return [el('div', { class: 'page-head' }, el('h1', {}, 'Môn học'), el('div', { class: 'intro__actions' }, linkButton(challengePath(), 'Thách bạn bè', 'button--small button--plain'), entry?.choice ? el('a', { class: 'more-link', href: '#ca-nhan' }, 'Đổi môn thi') : null)),
    el('div', { class: 'study-stack' }, ...[programTiles(), choiceStrip(entry, changeChoice), el('ul', { class: 'subject-grid' }, mine.map(card)),
      others.length > 0 ? el('details', { class: 'all-subjects' }, el('summary', {}, 'Xem tất cả môn'), ready.length > 0 ? el('ul', { class: 'subject-grid' }, ready.map((subject) => el('li', { class: 'subject-card', 'data-subject': subject.code, vars: { '--subject': subject.color } }, el('div', { class: 'subject-card__head' }, subjectIcon(subject), el('h2', {}, el('a', { href: siteUrl(getSubjectPath(subject.code)) }, subject.name))), subjectOffers(subject, offers.get(subject.code)), subjectEntries(subject, of(subject))))) : null,
        waiting.length > 0 ? el('ul', { class: 'subject-links' }, waiting.map(subjectLink)) : null) : null].filter(Boolean))];
}

function studyView({ data, subjects, home, names }) {
  // Môn đang mở, cộng môn đã có bài làm: học liệu cất đi thì lịch sử vẫn xem được.
  const active = new Set([...home.filter((entry) => entry.state !== 'preparing').map((entry) => entry.subject), ...data.attempts.map((attempt) => attempt.subject)]);
  return [el('h1', {}, 'Chăm học'), studyHabit(names), el('section', { class: 'panel progress-panel', id: 'tien-do' }, el('h2', {}, 'Tiến độ học tập'), data.attempts.length > 0 ? progressPanel([...subjects, ...PROGRAM_PARTS].filter((subject) => active.has(subject.code)))
    : emptyState('Chưa có lượt làm', 'Làm bài đầu tiên thì tiến độ sẽ hiện ở đây.'))];
}

/** Mỗi kỳ thi riêng một ô: chỉ trên điện thoại, vì thanh dưới đã đủ năm mục. Máy tính có mục ở thanh bên. */
function programTiles() {
  const host = el('div', { class: 'only-narrow' });
  watchPrograms((list) => host.replaceChildren(...(list.length === 0 ? [] : [el('ul', { class: 'subject-tiles' }, list.map((program) => el('li', {}, el('a', { class: 'subject-tile', href: siteUrl(programPath(program.code)), 'data-program': program.code, vars: { '--subject': program.color } }, subjectIcon(program), el('b', {}, program.name), programBadge(program)))))])));
  return host;
}

const VIEWS = { 'hom-nay': ['Trang chủ', homeView], 'mon-dang-hoc': ['Môn học', subjectsView], 'luyen-de': ['Luyện đề', studentExams], 'cham-hoc': ['Chăm học', studyView], 'ca-nhan': ['Trang cá nhân', studentProfile] };

await runPage(async () => {
  const [data, tasks, home, subjects, reports, offers, entry] = await Promise.all([getMyLearning(), getMyTasks(), getStudyHome(), getVisibleSubjects(), loadReports(), getOffers(), loadEntry().catch(() => null)]);
  openArea(data.roles, { name: data.name });
  countTasks(tasks);
  const bySubject = new Map(subjects.map((subject) => [subject.code, subject]));
  const base = { data, tasks, home, subjects, reports, offers, entry, bySubject, names: new Map([...subjects, ...PROGRAM_PARTS].map((subject) => [subject.code, subject.name])),
    // Có lớp, hoặc được cấp quyền riêng, là đã học được.
    hasJoined: data.classes.length > 0 || home.some((item) => item.granted > 0) };
  base.news = newsLine();
  const host = section();
  const place = host.firstElementChild;
  let notice = null;

  async function changeChoice() {
    const before = entry?.choice ?? null;
    const picked = await askEntryChoice({ groups: await loadBlocks(), subjects, offers, current: before ?? suggestChoice(data.attempts), accept: 'Lưu môn thi' });
    if (!picked) return;
    entry.choice = await saveChoice(picked, entry);
    const fresh = needsEntry(before, planOf(entry.choice, offers), entry.results);
    notice = el('div', { class: 'alert alert--success', role: 'status' }, 'Đã lưu môn thi. ', fresh.length > 0 ? 'Làm 12 câu để biết nên học từ đâu: ' : null, fresh.flatMap(({ subject }, index) => [index > 0 ? ', ' : null, el('a', { href: siteUrl(entryPath(subject)) }, bySubject.get(subject).name)]).filter(Boolean));
    if (viewOf('student', location.hash.slice(1)) === 'ca-nhan') draw(); else location.hash = 'ca-nhan';
  }
  const onGoals = (goals) => { entry.choice = { ...entry.choice, ...goals }; };

  const draw = (event) => {
    const key = location.hash.slice(1);
    const view = viewOf('student', key);
    const [title, render] = VIEWS[view];
    setTitle(title);
    place.replaceChildren(...render({ ...base, ...splitSubjects(subjects, { choice: entry?.choice, tasks, attempts: data.attempts, home, isStaff: entry?.isStaff }), changeChoice, onGoals, notice }).filter(Boolean));
    notice = null;
    if (!event) return;
    if (key !== view && document.getElementById(key)) document.getElementById(key).scrollIntoView();
    else scrollTo({ top: 0, behavior: 'instant' });
  };
  addEventListener('hashchange', draw);
  draw();
  return [host];
}, { area: { area: 'student', isHome: true } });
