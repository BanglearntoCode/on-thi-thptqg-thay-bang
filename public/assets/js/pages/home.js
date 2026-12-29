/** Trang chủ: môn học luôn trong tầm mắt, dải "Học tiếp" hoặc lời mời kiểm tra đầu vào, rồi tới tin thi và tuyển sinh. Mỗi phần tải riêng, phần này lỗi thì phần khác vẫn dùng được. */
import { el, siteUrl } from '../components/dom.js';
import { embeddedNotice } from '../components/embedded-notice.js';
import { askEntryChoice } from '../components/entry-dialog.js';
import { subjectCard, subjectLink } from '../components/subject-card.js';
import { railItems } from '../components/subject-rail.js';
import { actionButton, catalogError, linkButton } from '../components/ui.js';
import { getMyLearning, getMyTasks } from '../repositories/learning-repository.js';
import { getStudyHome, getVisibleSubjects, isReady } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';
import { embeddedBrowser } from '../services/browser.js';
import { EXAM_RULES } from '../config/exam-rules.js';
import { loadBlocks, loadEntry, planOf, saveChoice, shouldAsk, snooze } from '../services/entry-service.js';
import { splitSubjects } from '../services/my-subjects.js';
import { entryPath, learningPath, loginPath, trialPath } from '../services/navigation.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { mountLayout } from './layout.js';
import { newsFeed } from './news-feed.js';
import { countdownLine, nextStep } from './next-step-strip.js';

// Phần cấu trúc đề từng nằm ở #thi-thu của trang này.
const moveOldLink = () => { if (location.hash === '#thi-thu') location.replace(siteUrl('cau-truc-de.html')); };
moveOldLink();
addEventListener('hashchange', moveOldLink);

const subjects = await getVisibleSubjects();
const rail = document.getElementById('mon-hoc');
const lead = document.getElementById('dau-vao');
const list = document.getElementById('subject-list');
const more = document.getElementById('subject-more');
const offersLoaded = getOffers();
const homeLoaded = getStudyHome();
homeLoaded.catch(() => {});

/** Lời mời kiểm tra đầu vào: bắt đầu, làm tiếp môn dở, hoặc xem tổng kết. Chưa có bài thử nào mở thì đổi lời chào, không hiện nút chết. */
async function renderEntry(entry) {
  const host = document.getElementById('entry-actions');
  const offers = await offersLoaded;
  const embedded = looksSignedIn() ? null : embeddedBrowser();
  if (!offers.get(EXAM_RULES.first)?.trial) {
    document.getElementById('entry-title').textContent = 'Luyện thi tốt nghiệp THPT';
    document.getElementById('entry-text').textContent = 'Học theo chuyên đề, luyện đề có giờ và xem lại câu sai.';
  } else {
    const plan = entry?.choice ? planOf(entry.choice, offers) : [];
    const done = plan.filter((item) => entry.results.has(item.subject)).length;
    const next = plan.find((item) => !entry.results.has(item.subject));
    const label = plan.length === 0 ? 'Kiểm tra đầu vào' : next ? `Làm tiếp môn ${subjects.find((subject) => subject.code === next.subject).name}` : 'Xem kết quả đầu vào';
    if (done > 0) document.getElementById('entry-text').textContent = `Bạn đã xong ${done}/${plan.length} môn.`;
    host.replaceChildren(plan.length === 0 ? actionButton(label, () => openChooser(entry)) : linkButton(entryPath(next?.subject), label), linkButton(trialPath(), 'Làm thử một môn', 'button--plain'));
    if (entry && !location.hash && shouldAsk(entry, true)) openChooser(entry).catch(() => {});
  }
  if (embedded) host.after(embeddedNotice(embedded, siteUrl(loginPath(learningPath))));
}

async function openChooser(entry) {
  const choice = await askEntryChoice({ groups: await loadBlocks(), subjects, offers: await offersLoaded, current: entry?.choice });
  if (!choice) { snooze(); return; }
  await saveChoice(choice, entry ?? { signedIn: looksSignedIn() });
  location.assign(siteUrl(entryPath(EXAM_RULES.first)));
}

/** Đã đăng nhập và đã học: dải "Học tiếp" thay lời mời, cột môn chỉ còn môn của mình. Chưa làm bài nào thì vẫn mời kiểm tra đầu vào. */
async function renderLead() {
  // Không đọc được lựa chọn thì vẫn có nút vào bài, không tự mở hộp.
  const entry = await loadEntry().catch(() => null);
  const mine = looksSignedIn() ? await Promise.all([getMyLearning(), getMyTasks(), homeLoaded, offersLoaded]).catch(() => null) : null;
  if (mine) {
    const [data, tasks, home, offers] = mine;
    const shown = splitSubjects(subjects, { choice: entry?.choice, tasks, attempts: data.attempts, home, isStaff: entry?.isStaff }).mine;
    renderRail(shown.filter((subject) => isReady(home.filter((item) => item.subject === subject.code))), new Set(shown.length === subjects.length ? [] : data.attempts.map((attempt) => attempt.subject)));
    if (data.attempts.length > 0 || tasks.length > 0) {
      const names = new Map(subjects.map((subject) => [subject.code, subject.name]));
      lead.replaceWith(el('div', { class: 'home__head' }, el('h1', {}, data.name ? `Chào ${data.name}` : 'Trang chủ'), nextStep({ data, tasks, home, offers, names, tasksShown: false }), countdownLine()));
      return;
    }
  }
  const countdown = countdownLine();
  if (countdown) lead.append(countdown);
  await renderEntry(entry);
}

const renderRail = (shown, studied) => { if (shown.length > 0) rail.replaceChildren(railItems(shown, studied)); };

async function renderSubjects() {
  more.replaceChildren();
  try {
    const [home, offers] = await Promise.all([homeLoaded.catch(() => getStudyHome()), offersLoaded]);
    const of = (subject) => home.filter((entry) => entry.subject === subject.code);
    const ready = subjects.filter((subject) => isReady(of(subject)));
    const waiting = subjects.filter((subject) => !ready.includes(subject));
    if (!looksSignedIn()) renderRail(ready);
    list.replaceChildren(...ready.map((subject) => subjectCard(subject, of(subject), offers.get(subject.code))));
    more.replaceChildren(...[waiting.length > 0 ? el('div', { class: 'subject-waiting' }, el('h3', {}, 'Đang chuẩn bị học liệu'), el('ul', { class: 'subject-links' }, waiting.map(subjectLink))) : null].filter(Boolean));
  } catch {
    more.replaceChildren(catalogError(renderSubjects));
  }
}

renderRail(subjects);
list.replaceChildren(...subjects.map((subject) => subjectCard(subject)));
document.getElementById('tin').replaceWith(newsFeed());
await Promise.all([renderLead(), renderSubjects(), mountLayout()]);
