import { FEATURES } from '../config/site.js';
import { el, icon } from '../components/dom.js';
import { examFormat } from '../components/exam-format.js';
import { subjectCard } from '../components/subject-card.js';
import { getVisibleSubjects } from '../services/subject-service.js';
import { mountLayout } from './layout.js';

function renderFeatures(host) {
  host.replaceChildren(
    ...FEATURES.map((feature) =>
      el('li', { class: 'feature' }, icon(feature.icon), el('h3', {}, feature.title), el('p', {}, feature.text)),
    ),
  );
}

function renderExamPicker(picker, panel, subjects) {
  const select = (code) => {
    for (const button of picker.children) button.setAttribute('aria-pressed', String(button.dataset.code === code));
    panel.replaceChildren(examFormat(subjects.find((subject) => subject.code === code)));
  };
  picker.replaceChildren(
    ...subjects.map((subject) =>
      el('button', { type: 'button', 'data-code': subject.code, onclick: () => select(subject.code) }, subject.name),
    ),
  );
  if (subjects.length > 0) select(subjects[0].code);
}

const subjects = await getVisibleSubjects();
document.getElementById('subject-list').replaceChildren(...subjects.map(subjectCard));
renderFeatures(document.getElementById('feature-list'));
renderExamPicker(document.getElementById('exam-picker'), document.getElementById('exam-panel'), subjects);
await mountLayout();
