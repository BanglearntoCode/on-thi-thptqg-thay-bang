/** Trang chủ: các môn và hai lối vào của mỗi môn, rồi tới cấu trúc đề thi. */
import { el } from '../components/dom.js';
import { examFormat } from '../components/exam-format.js';
import { resumeLinks, subjectCard, subjectLink } from '../components/subject-card.js';
import { catalogError } from '../components/ui.js';
import { getStudyHome, getVisibleSubjects, isReady } from '../services/subject-service.js';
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

async function renderSubjects() {
  list.replaceChildren(...subjects.map((subject) => subjectCard(subject)));
  more.replaceChildren();
  try {
    const home = await getStudyHome();
    const of = (subject) => home.filter((entry) => entry.subject === subject.code);
    const ready = subjects.filter((subject) => isReady(of(subject)));
    const waiting = subjects.filter((subject) => !ready.includes(subject));
    list.replaceChildren(...ready.map((subject) => subjectCard(subject, of(subject))));
    more.replaceChildren(...[resumeLinks(home), waiting.length > 0 ? el('div', { class: 'subject-waiting' }, el('h3', {}, 'Đang chuẩn bị học liệu'), el('ul', { class: 'subject-links' }, waiting.map(subjectLink))) : null].filter(Boolean));
  } catch {
    more.replaceChildren(catalogError(renderSubjects));
  }
}

renderExamPicker(document.getElementById('exam-picker'), document.getElementById('exam-panel'), subjects);
await Promise.all([renderSubjects(), mountLayout()]);
