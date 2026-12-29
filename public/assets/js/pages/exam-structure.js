/** Trang cấu trúc đề thi của từng môn: cau-truc-de.html?mon=<mã môn>. */
import { el } from '../components/dom.js';
import { examFormat } from '../components/exam-format.js';
import { getVisibleSubjects } from '../services/subject-service.js';
import { mountLayout } from './layout.js';

const subjects = await getVisibleSubjects();
const picker = document.getElementById('exam-picker');
const panel = document.getElementById('exam-panel');
const select = (subject) => {
  for (const button of picker.children) button.setAttribute('aria-pressed', String(button.dataset.code === subject.code));
  panel.replaceChildren(examFormat(subject));
};
picker.replaceChildren(...subjects.map((subject) => el('button', { type: 'button', 'data-code': subject.code, onclick: () => select(subject) }, subject.name)));
const wanted = new URLSearchParams(location.search).get('mon');
select(subjects.find((subject) => subject.code === wanted) ?? subjects[0]);
await mountLayout();
