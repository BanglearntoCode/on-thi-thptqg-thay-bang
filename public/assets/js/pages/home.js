/** Trang chủ: kiểm tra đầu vào, các môn và hai lối vào của mỗi môn, rồi tới cấu trúc đề thi. */
import { el, siteUrl } from '../components/dom.js';
import { embeddedNotice } from '../components/embedded-notice.js';
import { examFormat } from '../components/exam-format.js';
import { askEntryChoice } from '../components/entry-dialog.js';
import { resumeLinks, subjectCard, subjectLink } from '../components/subject-card.js';
import { actionButton, catalogError, linkButton } from '../components/ui.js';
import { getStudyHome, getVisibleSubjects, isReady } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';
import { embeddedBrowser } from '../services/browser.js';
import { EXAM_RULES } from '../config/exam-rules.js';
import { SITE } from '../config/site.js';
import { loadBlocks, loadEntry, planOf, saveChoice, shouldAsk, snooze } from '../services/entry-service.js';
import { entryPath, learningPath, loginPath, trialPath } from '../services/navigation.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { mountLayout } from './layout.js';

function renderExamPicker(picker, panel, subjects) {
  const select = (code) => {
    for (const button of picker.children) button.setAttribute('aria-pressed', String(button.dataset.code === code));
    panel.replaceChildren(examFormat(subjects.find((subject) => subject.code === code)));
  };
  picker.replaceChildren(...subjects.map((subject) => el('button', { type: 'button', 'data-code': subject.code, onclick: () => select(subject.code) }, subject.name)));
  if (subjects.length > 0) select(subjects[0].code);
}

const subjects = await getVisibleSubjects();
const list = document.getElementById('subject-list');
const more = document.getElementById('subject-more');
const offersLoaded = getOffers();

/** Đầu trang chủ: kiểm tra đầu vào, làm tiếp môn dở, hoặc xem tổng kết. Chưa có bài thử nào mở thì đổi lời chào, không hiện nút chết. */
async function renderEntry() {
  const host = document.getElementById('entry-actions');
  const offers = await offersLoaded;
  const embedded = looksSignedIn() ? null : embeddedBrowser();
  if (!offers.get(EXAM_RULES.first)?.trial) {
    document.getElementById('entry-title').textContent = `Luyện thi tốt nghiệp THPT cùng ${SITE.teacher}`;
    document.getElementById('entry-text').textContent = 'Học theo chuyên đề, luyện đề có giờ và xem lại câu sai.';
  } else {
    // Không đọc được lựa chọn thì vẫn có nút vào bài, không tự mở hộp.
    const entry = await loadEntry().catch(() => null);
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

async function renderSubjects() {
  list.replaceChildren(...subjects.map((subject) => subjectCard(subject)));
  more.replaceChildren();
  try {
    const [home, offers] = await Promise.all([getStudyHome(), offersLoaded]);
    const of = (subject) => home.filter((entry) => entry.subject === subject.code);
    const ready = subjects.filter((subject) => isReady(of(subject)));
    const waiting = subjects.filter((subject) => !ready.includes(subject));
    list.replaceChildren(...ready.map((subject) => subjectCard(subject, of(subject), offers.get(subject.code))));
    more.replaceChildren(...[resumeLinks(home), waiting.length > 0 ? el('div', { class: 'subject-waiting' }, el('h3', {}, 'Đang chuẩn bị học liệu'), el('ul', { class: 'subject-links' }, waiting.map(subjectLink))) : null].filter(Boolean));
  } catch {
    more.replaceChildren(catalogError(renderSubjects));
  }
}

renderExamPicker(document.getElementById('exam-picker'), document.getElementById('exam-panel'), subjects);
await Promise.all([renderEntry(), renderSubjects(), mountLayout()]);
