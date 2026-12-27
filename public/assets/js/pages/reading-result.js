/** Kết quả đề đọc hiểu: ket-qua-anh.html?luot=<id>#<mã câu>. */
import { el, icon, siteUrl } from '../components/dom.js';
import { optionReview, paragraphs, passageBody, questionStem } from '../components/reading-view.js';
import { richText } from '../components/rich-text.js';
import { alertBox, breadcrumb, linkButton } from '../components/ui.js';
import { getReadingAttempt, listSkills } from '../repositories/reading-repository.js';
import { formatClock, formatDateTime, formatNumber } from '../services/format.js';
import { readingAttemptPath, readingListPath, readingPracticePath, readingResultPath } from '../services/navigation.js';
import { listQuestions, summarizeSkills } from '../services/reading-service.js';
import { params, runPage, section, setTitle } from './shell.js';

const STATES = { right: { label: 'Đúng', icon: 'check' }, wrong: { label: 'Sai', icon: 'cross' }, blank: { label: 'Bỏ trống', icon: 'dash' } };
const stateOf = (question) => (question.is_correct ? 'right' : question.choice ? 'wrong' : 'blank');

function questionReview(item, skillNames) {
  const { question } = item;
  const state = stateOf(question);
  return el('article', { class: 'question-card', id: item.id, 'data-state': state },
    el('div', { class: 'question-card__head' }, el('h3', { tabindex: '-1' }, `Câu ${item.label}`),
      el('span', { class: `verdict verdict--${state}` }, icon(STATES[state].icon, 'icon icon--small'), ` ${STATES[state].label}`)),
    el('p', { class: 'hint' }, skillNames.get(question.skill)),
    questionStem(question), optionReview(question),
    question.under_review ? alertBox('Câu này đang được giáo viên kiểm tra lại đáp án') : [
      question.stem_vi ? el('details', {}, el('summary', {}, 'Dịch câu hỏi'), paragraphs([question.stem_vi])) : null,
      question.explanation?.length > 0 ? el('div', { class: 'solution' }, el('h4', {}, 'Lời giải'), paragraphs(question.explanation)) : el('p', { class: 'hint' }, 'Câu này chưa có lời giải.')]);
}

function partReview(part, items, skillNames, go) {
  const byNumber = new Map(items.map((item) => [item.question.number, item]));
  const filled = (number) => {
    const item = byNumber.get(number);
    if (!item) return `(${number}) ______`;
    const { question } = item;
    return el('button', { type: 'button', class: 'blank', 'data-filled': true, 'data-result': stateOf(question), 'aria-label': `Câu ${item.label}, ${STATES[stateOf(question)].label}, đáp án ${question.correct}`, onclick: () => go(item) },
      `(${item.label}) `, richText(question.options.find((option) => option.id === question.correct).html));
  };
  return el('div', { class: `exam-room ${part.passage ? '' : 'exam-room--single'}`.trim() },
    part.passage ? el('section', { class: 'exam-room__passage', 'aria-label': 'Bài đọc', tabindex: '0' }, passageBody(part.passage, filled),
      part.passage.translation?.length > 0 ? el('details', { class: 'translation' }, el('summary', {}, 'Bản dịch bài đọc'), paragraphs(part.passage.translation)) : null) : null,
    el('section', { class: 'exam-room__questions', 'aria-label': 'Câu hỏi và lời giải' }, items.map((item) => questionReview(item, skillNames))));
}

await runPage(async () => {
  const id = params.get('luot');
  const [attempt, skills] = await Promise.all([getReadingAttempt(id), listSkills()]);
  const isExam = attempt.mode === 'exam';
  const items = listQuestions(attempt);
  const skillNames = new Map(skills.map((skill) => [skill.id, skill.name]));
  const title = attempt.title ?? `Luyện tập: ${skillNames.get(items[0].question.skill)}`;
  setTitle(`Kết quả ${title}`);
  if (!attempt.submitted_at) {
    return [section(el('h1', {}, 'Bài chưa nộp'), alertBox('Bài này vẫn đang mở nên chưa có kết quả.'), linkButton(readingAttemptPath(id), 'Làm tiếp'))];
  }

  const view = el('div', { class: 'result-part' });
  const buttons = items.map((item) => {
    const state = stateOf(item.question);
    return el('button', { type: 'button', class: 'palette__item', 'data-result': state, 'aria-label': `Câu ${item.label}, ${STATES[state].label}`, onclick: () => go(item) }, String(item.label), icon(STATES[state].icon, 'icon icon--tiny'));
  });
  let shown = null;
  const show = (item) => {
    if (shown !== item.section) {
      shown = item.section;
      const at = attempt.sections.indexOf(shown);
      const step = (offset, label) => el('button', { type: 'button', class: 'button button--plain', disabled: !attempt.sections[at + offset], onclick: () => go(items.find((entry) => entry.section === attempt.sections[at + offset])) }, label);
      view.replaceChildren(el('h2', {}, `Phần ${at + 1} trong ${attempt.sections.length}`), partReview(shown, items.filter((entry) => entry.section === shown), skillNames, go), el('div', { class: 'player__nav' }, step(-1, 'Phần trước'), step(1, 'Phần tiếp')));
    }
    buttons.forEach((button, index) => (items[index] === item ? button.setAttribute('aria-current', 'true') : button.removeAttribute('aria-current')));
  };
  function go(item) {
    show(item);
    history.replaceState(null, '', siteUrl(readingResultPath(id, item.id)));
    const card = document.getElementById(item.id);
    card.scrollIntoView({ block: 'start', behavior: 'instant' });
    card.querySelector('h3').focus({ preventScroll: true });
  }

  const target = items.find((item) => item.id === decodeURIComponent(location.hash.slice(1)));
  show(target ?? items[0]);
  if (target) requestAnimationFrame(() => go(target));
  const blank = items.filter((item) => !item.question.choice).length;
  const seconds = (Date.parse(attempt.submitted_at) - Date.parse(attempt.started_at)) / 1000;
  return [el('div', { class: 'result-reading' }, section(
    breadcrumb([isExam ? ['Danh sách đề', readingListPath] : ['Luyện tập', readingPracticePath()], ['Kết quả']]),
    el('div', { class: 'result__head' },
      el('div', { class: 'score' }, el('b', {}, formatNumber(attempt.score)), el('span', {}, 'trên 10 điểm')),
      el('div', {}, el('h1', { class: 'page-title' }, title),
        el('p', {}, `Đúng ${attempt.correct_count}/${attempt.question_count} câu${blank > 0 ? `, bỏ trống ${blank} câu` : ''}. Nộp lúc ${formatDateTime(attempt.submitted_at)}, làm trong ${formatClock(seconds)}.`),
        el('div', { class: 'intro__actions' }, linkButton(isExam ? readingListPath : readingPracticePath(), isExam ? 'Chọn đề khác' : 'Luyện dạng khác'), linkButton(readingPracticePath('cau-sai'), 'Sổ tay câu sai', 'button--plain')))),
    el('details', { class: 'panel skill-summary', open: true }, el('summary', {}, 'Kết quả theo dạng'), el('ul', { class: 'skill-bars' }, summarizeSkills(attempt, skills).map((skill) => el('li', {},
      el('span', {}, skill.name), el('span', { class: 'skill-bars__bar', 'aria-hidden': 'true', vars: { '--done': `${(skill.correct / skill.total) * 100}%` } }), el('b', {}, `${skill.correct}/${skill.total}`))))),
    el('div', { class: 'palette palette--result' }, el('div', { class: 'palette__grid' }, buttons)), view))];
});
