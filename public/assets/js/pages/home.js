/** Trang chủ: bài thử không cần đăng nhập, các môn và hai lối vào của mỗi môn, rồi tới cấu trúc đề thi. */
import { el, siteUrl } from '../components/dom.js';
import { embeddedNotice } from '../components/embedded-notice.js';
import { examFormat } from '../components/exam-format.js';
import { resumeLinks, subjectCard, subjectIcon, subjectLink } from '../components/subject-card.js';
import { catalogError } from '../components/ui.js';
import { getStudyHome, getVisibleSubjects, isReady } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';
import { embeddedBrowser } from '../services/browser.js';
import { learningPath, loginPath, trialPath } from '../services/navigation.js';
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

/** Đầu trang chủ: chọn một môn để làm thử. Chưa có bài thử nào mở thì đổi lời chào, không hiện nút chết. */
async function renderTrial() {
  const offers = await offersLoaded;
  const open = subjects.filter((subject) => offers.get(subject.code)?.trial);
  const signedIn = looksSignedIn();
  if (open.length === 0) {
    document.getElementById('trial-title').textContent = 'Luyện thi tốt nghiệp THPT cùng thầy Bằng';
    document.getElementById('trial-text').textContent = 'Học theo chuyên đề, luyện đề có giờ và xem lại câu sai.';
  } else {
    document.getElementById('trial-picks').replaceChildren(el('ul', { class: 'trial-picks', 'aria-label': 'Chọn môn để làm thử' }, open.map((subject) => el('li', {},
      el('a', { class: 'trial-pick', href: siteUrl(trialPath(subject.code)), vars: { '--subject': subject.color } }, subjectIcon(subject), el('span', {}, el('b', {}, `Làm thử ${subject.name}`), el('small', {}, `${offers.get(subject.code).trial.questions} câu, khoảng ${offers.get(subject.code).trial.minutes} phút`)))))));
  }
  const embedded = signedIn ? null : embeddedBrowser();
  if (embedded) document.getElementById('trial-picks').append(embeddedNotice(embedded, siteUrl(loginPath(learningPath))));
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
await Promise.all([renderTrial(), renderSubjects(), mountLayout()]);
