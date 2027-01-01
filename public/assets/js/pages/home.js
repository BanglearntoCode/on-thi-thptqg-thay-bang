/** Trang chủ: khối đầu trang với một việc nên làm, lưới môn học, một dòng tin. Mỗi phần tải riêng, phần này lỗi thì phần khác vẫn dùng được. */
import { el, siteUrl } from '../components/dom.js';
import { embeddedNotice } from '../components/embedded-notice.js';
import { askEntryChoice } from '../components/entry-dialog.js';
import { openFreePicker } from '../components/free-zone.js';
import { subjectLink, subjectTiles } from '../components/subject-card.js';
import { actionButton, catalogError, linkButton } from '../components/ui.js';
import { getMyLearning, getMyTasks } from '../repositories/learning-repository.js';
import { getStudyHome, getVisibleSubjects, isReady } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';
import { embeddedBrowser } from '../services/browser.js';
import { examDay } from '../services/exam-day.js';
import { EXAM_RULES } from '../config/exam-rules.js';
import { loadBlocks, loadEntry, planOf, saveChoice } from '../services/entry-service.js';
import { programFree, visiblePrograms } from '../services/program-service.js';
import { SLOW_MS, within } from '../services/within.js';
import { splitSubjects } from '../services/my-subjects.js';
import { entryPath, learningPath, loginPath } from '../services/navigation.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { mountLayout } from './layout.js';
import { mockLine } from './mock-line.js';
import { newsLine } from './news-line.js';
import { weekStrip } from './plan-strip.js';
import { countdownNumber, nextStep } from './next-step-strip.js';

// Phần cấu trúc đề từng nằm ở #thi-thu của trang này.
const moveOldLink = () => { if (location.hash === '#thi-thu') location.replace(siteUrl('cau-truc-de.html')); };
moveOldLink();
addEventListener('hashchange', moveOldLink);

const place = (id) => document.getElementById(id);
const subjects = await getVisibleSubjects();
const signedIn = looksSignedIn();
const area = place('mon-hoc');
const list = place('subject-list');
const hint = place('subject-note');
const offersLoaded = getOffers();
const homeLoaded = getStudyHome();
homeLoaded.catch(() => {});
// Không đọc được lựa chọn thì vẫn có nút vào bài, không tự mở hộp.
const entryLoaded = loadEntry().catch(() => null);
const learnerLoaded = signedIn ? Promise.all([getMyLearning(), getMyTasks()]).then(([data, tasks]) => ({ data, tasks }), () => null) : null;

/** Hai nút lớn: đề THPTQG miễn phí của từng môn và đề TSA miễn phí. Nhãn "Miễn phí" chỉ hiện khi máy chủ xác nhận có đề. */
async function renderFree() {
  const [thpt, tsa] = [place('lam-de'), place('lam-tsa')];
  thpt.addEventListener('click', async () => { if (!openFreePicker(subjects, await within(offersLoaded, new Map()))) area.scrollIntoView(); });
  const show = (node) => node.querySelector('.badge').classList.remove('is-loading');
  await Promise.all([offersLoaded.then((offers) => { if (subjects.some(({ code }) => offers.get(code)?.free)) show(thpt); }),
    programFree(tsa.dataset.program).then(async (list) => {
      if (list.length > 0) show(tsa);
      else if (!(await visiblePrograms()).some(({ code }) => code === tsa.dataset.program)) tsa.hidden = true;
    })]);
}

/** Nút phụ, kiểm tra đầu vào: bắt đầu, làm tiếp môn dở, hoặc xem tổng kết. Chưa có bài thử nào mở thì không hiện nút chết. */
async function renderEntry(entry) {
  const offers = await offersLoaded;
  const trial = offers.get(EXAM_RULES.first)?.trial;
  if (!trial) return;
  const plan = entry?.choice ? planOf(entry.choice, offers) : [];
  const done = plan.filter((item) => entry.results.has(item.subject)).length;
  const next = plan.find((item) => !entry.results.has(item.subject));
  const label = plan.length === 0 ? `Kiểm tra đầu vào ${trial.questions} câu` : next ? `Làm tiếp môn ${subjects.find((subject) => subject.code === next.subject).name}` : 'Xem kết quả đầu vào';
  place('entry-actions').replaceChildren(plan.length === 0 ? actionButton(label, () => openChooser(entry), { variant: 'button--ghost' }) : linkButton(entryPath(next?.subject), label, 'button--ghost'),
    el('span', {}, done > 0 ? `Đã xong ${done}/${plan.length} môn đầu vào.` : 'Không cần đăng nhập, biết nên học gì trước.'));
}

async function openChooser(entry) {
  const choice = await askEntryChoice({ groups: await loadBlocks(), subjects, offers: await offersLoaded, current: entry?.choice });
  if (!choice) return;
  await saveChoice(choice, entry ?? { signedIn });
  location.assign(siteUrl(entryPath(EXAM_RULES.first)));
}

/** Đã có bài làm hoặc bài được giao: "Học tiếp" thay lời mời. Chưa làm bài nào thì vẫn mời kiểm tra đầu vào. */
async function renderLead() {
  const embedded = signedIn ? null : embeddedBrowser();
  if (embedded) place('dau-vao').after(embeddedNotice(embedded, siteUrl(loginPath(learningPath))));
  const learner = await learnerLoaded;
  if (learner && (learner.data.attempts.length > 0 || learner.tasks.length > 0)) {
    const names = new Map(subjects.map((subject) => [subject.code, subject.name]));
    place('entry-title').textContent = learner.data.name ? `Chào ${learner.data.name}` : 'Chào bạn';
    place('entry-text').remove();
    place('entry-actions').remove();
    place('lam-mien-phi').before(nextStep({ ...learner, home: homeLoaded.catch(() => []), offers: offersLoaded, names, tasksShown: false }));
    const week = weekStrip(names);
    place('dau-vao').append(week.host);
    await week.ready;
  } else {
    place('lam-mien-phi').after(place('entry-actions'));
    if (signedIn) { place('entry-title').textContent = 'Luyện thi tốt nghiệp THPT'; place('entry-text').hidden = false; }
    await renderEntry(await entryLoaded);
  }
}

/** Học sinh đã có môn của mình thì các môn đó thành ô lớn có tiến độ, môn khác thành nút nhỏ. Còn lại thấy lưới đủ môn. Lưới đủ môn đã hiện từ đầu, phần của riêng học sinh thay vào khi tải xong. */
async function renderSubjects() {
  const more = place('subject-more');
  try {
    const [home, entry, learner] = await Promise.all([homeLoaded.catch(() => getStudyHome()), entryLoaded, learnerLoaded]);
    const ready = subjects.filter((subject) => isReady(home.filter((item) => item.subject === subject.code)));
    const waiting = subjects.filter((subject) => !ready.includes(subject));
    const split = learner ? splitSubjects(subjects, { choice: entry?.choice, tasks: learner.tasks, attempts: learner.data.attempts, home, isStaff: entry?.isStaff }) : { mine: subjects, others: [] };
    const mine = ready.filter((subject) => split.mine.includes(subject));
    const others = ready.filter((subject) => !split.mine.includes(subject));
    const isMine = split.others.length > 0 && mine.length > 0;
    place('subject-title').textContent = isMine ? 'Môn của bạn' : 'Chọn môn để học';
    hint.hidden = isMine || ready.length === 0;
    offersLoaded.then((offers) => {
      if (!ready.every(({ code }) => offers.get(code)?.trial?.questions === 12 && offers.get(code).free)) hint.textContent = 'Bấm vào môn để xem chuyên đề và đề luyện.';
      hint.classList.remove('is-loading');
    });
    list.replaceChildren(isMine ? subjectTiles(mine, new Set(learner.data.attempts.map((attempt) => attempt.subject))) : subjectTiles(ready));
    const group = (title, items) => (items.length > 0 ? el('div', { class: 'subject-group' }, el('h3', {}, title), el('ul', { class: 'subject-links' }, items.map(subjectLink))) : null);
    more.replaceChildren(...[isMine ? group('Môn khác', others) : null, group('Đang chuẩn bị học liệu', waiting)].filter(Boolean));
  } catch {
    // Trang môn vẫn mở được dù trạng thái học liệu chưa tải xong.
    hint.hidden = true;
    list.replaceChildren(subjectTiles(subjects));
    more.replaceChildren(catalogError(renderSubjects));
  }
  area.removeAttribute('aria-busy');
}

const countLoaded = examDay((day) => {
  const count = countdownNumber(day);
  place('dem-ngay').hidden = !count;
  if (count) place('dem-ngay').replaceChildren(...count);
});
if (signedIn) {
  // Chưa biết là học sinh cũ hay mới: giữ chỗ, để nội dung không đổi trước mắt.
  place('entry-title').textContent = 'Chào bạn';
  place('entry-text').hidden = true;
  place('subject-title').textContent = 'Môn học';
  hint.hidden = true;
  place('dau-vao').classList.add('home-lead--student');
  place('lam-mien-phi').before(place('entry-actions'));
  area.setAttribute('aria-busy', 'true');
  // Máy chủ chậm: vẫn có một nút để đi tiếp. Tải xong thì phần đúng thay vào.
  setTimeout(() => { const actions = place('entry-actions'); if (actions?.childElementCount === 0) actions.replaceChildren(linkButton(learningPath, 'Vào Góc học tập')); }, SLOW_MS);
}
list.replaceChildren(subjectTiles(subjects));
place('tin').replaceWith(newsLine());
place('buoi-thi').replaceWith(mockLine(new Map(subjects.map((subject) => [subject.code, subject.name]))));
await Promise.all([countLoaded, renderFree(), renderLead(), renderSubjects(), mountLayout()]);
// Học sinh vào từ địa chỉ cũ #mon-hoc: lưới môn chỉ có chỗ đứng thật sau khi tải xong.
if (signedIn && location.hash === '#mon-hoc') area.scrollIntoView({ behavior: 'instant' });
