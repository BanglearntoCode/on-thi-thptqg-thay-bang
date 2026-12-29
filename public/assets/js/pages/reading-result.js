/** Kết quả của bộ câu hỏi thpt_*: ket-qua-de.html?luot=<id>#<mã câu>. */
import { el, icon, siteUrl } from '../components/dom.js';
import { questionBody, signImages, sizeControl } from '../components/image-question.js';
import { optionReview, paragraphs, passageBody, questionStem, solution } from '../components/reading-view.js';
import { richText } from '../components/rich-text.js';
import { alertBox, breadcrumb, linkButton } from '../components/ui.js';
import { getPinnedPositions } from '../repositories/learning-repository.js';
import { getReadingAttempt, listSkills } from '../repositories/reading-repository.js';
import { formatClock, formatDateTime, formatNumber } from '../services/format.js';
import { readingAttemptPath, readingListPath, readingPracticePath, readingResultPath, topicPath } from '../services/navigation.js';
import { listQuestions, PART_NAMES, partScores, resultOf, summarizeSkills, topicOfSet } from '../services/reading-service.js';
import { getSubjectByBank } from '../services/subject-service.js';
import { freeNext } from './free-next.js';
import { pinButton } from './notebook-panel.js';
import { resultReview } from './result-review.js';
import { loadReports, reportButton } from './report-panel.js';
import { params, runPage, section, setTitle } from './shell.js';

const STATES = { right: { label: 'Đúng', icon: 'check' }, wrong: { label: 'Sai', icon: 'cross' }, blank: { label: 'Bỏ trống', icon: 'dash' }, part: { label: 'Đúng một phần', icon: 'dash' }, wait: { label: 'Chờ đáp án', icon: 'clock' } };

function questionReview(item, skillNames, pins) {
  const { question, section: { type } } = item;
  const state = resultOf(question);
  return el('article', { class: 'question-card', id: item.id, 'data-state': state },
    el('div', { class: 'question-card__head' }, el('h3', { tabindex: '-1' }, `Câu ${item.label}`),
      el('span', { class: `verdict verdict--${state}` }, icon(STATES[state].icon, 'icon icon--small'), ` ${STATES[state].label}`, type === 'true_false' && state !== 'wait' ? `, ${formatNumber(question.points)}/${formatNumber(question.max_points)} điểm` : '')),
    el('p', { class: 'hint' }, skillNames.get(question.skill)),
    ...questionBody(question, questionStem(question), optionReview(question, { type })),
    question.pending ? el('p', { class: 'hint' }, 'Câu này chưa có đáp án. Thầy nhập xong thì bài được chấm lại.') : question.under_review ? alertBox('Câu này đang được giáo viên kiểm tra lại đáp án') : [
      question.stem_vi ? el('details', {}, el('summary', {}, 'Dịch câu hỏi'), paragraphs([question.stem_vi])) : null,
      question.explanation?.length > 0 ? el('div', { class: 'solution' }, el('h4', {}, 'Lời giải'), solution(question)) : el('p', { class: 'hint' }, 'Câu này chưa có lời giải.')],
    question.pending || pins.off ? null : pinButton({ attempt: pins.attempt, position: question.position, pinned: pins.positions.has(question.position), onChange: (on) => (on ? pins.positions.add(question.position) : pins.positions.delete(question.position)) }),
    pins.off ? null : reportButton({ attempt: pins.attempt, position: question.position, label: item.label, parts: question.options.map((option) => option.id), doing: false }, pins.reports));
}

function partReview(part, items, skillNames, pins, go) {
  const byNumber = new Map(items.map((item) => [item.question.number, item]));
  const filled = (number) => {
    const item = byNumber.get(number);
    if (!item) return `(${number}) ______`;
    const { question } = item;
    return el('button', { type: 'button', class: 'blank', 'data-filled': true, 'data-result': resultOf(question), 'aria-label': `Câu ${item.label}, ${STATES[resultOf(question)].label}, đáp án ${question.correct}`, onclick: () => go(item) },
      `(${item.label}) `, richText(question.options.find((option) => option.id === question.correct).html));
  };
  return el('div', { class: `exam-room ${part.passage ? '' : 'exam-room--single'}`.trim() },
    part.passage ? el('section', { class: 'exam-room__passage', 'aria-label': 'Bài đọc', tabindex: '0' }, passageBody(part.passage, filled),
      part.passage.translation?.length > 0 ? el('details', { class: 'translation' }, el('summary', {}, 'Bản dịch bài đọc'), paragraphs(part.passage.translation)) : null) : null,
    el('section', { class: 'exam-room__questions', 'aria-label': 'Câu hỏi và lời giải' }, items.map((item) => questionReview(item, skillNames, pins))));
}

await runPage(async () => {
  const id = params.get('luot');
  const [attempt, skills] = await Promise.all([getReadingAttempt(id), listSkills()]);
  const subject = await getSubjectByBank(attempt.subject);
  const isExam = attempt.mode === 'exam';
  const topic = attempt.set_key ? topicPath(topicOfSet(attempt.set_key)) : null;
  const items = listQuestions(attempt);
  const hasImages = items.some((item) => item.question.content);
  if (hasImages) await signImages(items.map((item) => item.question));
  const skillNames = new Map(skills.map((skill) => [skill.id, skill.name]));
  const title = attempt.title ?? `Luyện tập: ${skillNames.get(items[0].question.skill)}`;
  setTitle(`Kết quả ${title}`);
  if (!attempt.submitted_at) {
    return [section(el('h1', {}, 'Bài chưa nộp'), alertBox('Bài này vẫn đang mở nên chưa có kết quả.'), linkButton(readingAttemptPath(id), 'Làm tiếp'))];
  }

  const [positions, reports] = attempt.student ? [[], []] : await Promise.all([getPinnedPositions(id), loadReports(id)]);
  const pins = { attempt: id, positions: new Set(positions), reports, off: Boolean(attempt.student) };
  const view = el('div', { class: 'result-part' });
  const buttons = items.map((item) => {
    const state = resultOf(item.question);
    return el('button', { type: 'button', class: 'palette__item', 'data-result': state, 'aria-label': `Câu ${item.label}, ${STATES[state].label}`, onclick: () => go(item) }, String(item.label), icon(STATES[state].icon, 'icon icon--tiny'));
  });
  let shown = null;
  const show = (item) => {
    if (shown !== item.section) {
      shown = item.section;
      const at = attempt.sections.indexOf(shown);
      const step = (offset, label) => el('button', { type: 'button', class: 'button button--plain', disabled: !attempt.sections[at + offset], onclick: () => go(items.find((entry) => entry.section === attempt.sections[at + offset])) }, label);
      view.replaceChildren(el('h2', {}, `Phần ${at + 1} trong ${attempt.sections.length}`), partReview(shown, items.filter((entry) => entry.section === shown), skillNames, pins, go), el('div', { class: 'player__nav' }, step(-1, 'Phần trước'), step(1, 'Phần tiếp')));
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
  const bars = summarizeSkills(attempt, skills);
  const blank = items.filter((item) => !item.question.choice).length;
  const pending = attempt.pending_count ?? 0;
  const graded = attempt.question_count - pending;
  const back = topic ?? (isExam ? readingListPath(subject.code) : readingPracticePath(subject.code));
  const seconds = (Date.parse(attempt.submitted_at) - Date.parse(attempt.started_at)) / 1000;
  const palette = el('div', { class: 'palette palette--result' }, el('div', { class: 'palette__grid' }, buttons));
  const list = { text: topic ? 'Về chuyên đề' : isExam ? 'Chọn đề khác' : 'Luyện bài khác', path: back };
  const review = await resultReview({ attempt: id, subject: subject.code, student: Boolean(attempt.student), fallback: list,
    others: [pending === 0 ? el('button', { type: 'button', class: 'button button--plain', onclick: () => palette.scrollIntoView({ block: 'start' }) }, 'Xem lời giải') : null, linkButton(back, list.text, 'button--plain')] });
  if (target) requestAnimationFrame(() => go(target));
  return [el('div', { class: 'result-reading' }, section(
    breadcrumb([[topic ? 'Chuyên đề' : isExam ? 'Danh sách đề' : 'Luyện tập', back], ['Kết quả']]),
    el('div', { class: 'result__head' },
      pending > 0 ? null : el('div', { class: 'score' }, el('b', {}, formatNumber(attempt.score)), el('span', {}, 'trên 10 điểm')),
      el('div', {}, el('h1', { class: 'page-title' }, title),
        pending > 0 ? alertBox(`Bài đã nộp. Còn ${pending} câu chờ thầy nhập đáp án, điểm sẽ có sau.`) : null,
        el('p', {}, `${attempt.student ? `${attempt.student}. ` : ''}${pending === 0 ? `Đúng ${attempt.correct_count}/${attempt.question_count} câu` : graded === 0 ? `Đề có ${attempt.question_count} câu` : `Trong ${graded} câu đã có đáp án, bạn đúng ${attempt.correct_count} câu`}${blank > 0 ? `, bỏ trống ${blank} câu` : ''}. Nộp lúc ${formatDateTime(attempt.submitted_at)}, làm trong ${formatClock(seconds)}.`),
        attempt.credit ? el('p', { class: 'hint' }, `Tác giả tài liệu: ${attempt.credit}`) : null,
        hasImages && isExam && pending === 0 ? el('ul', { class: 'part-scores', 'aria-label': 'Điểm từng phần' }, partScores(attempt).map((part) => el('li', {}, `${PART_NAMES[part.type]}: `, el('b', {}, `${formatNumber(part.points)}/${formatNumber(part.max)}`)))) : null,
        hasImages ? el('div', { class: 'intro__actions' }, sizeControl()) : null)),
    review ?? '',
    bars.length === 0 ? '' : el('details', { class: 'panel skill-summary' }, el('summary', {}, hasImages ? 'Kết quả theo chuyên đề' : 'Kết quả theo dạng'),
      hasImages && isExam ? el('p', { class: 'hint' }, 'Chuyên đề của từng câu được phân loại tự động nên có thể lệch.') : null, el('ul', { class: 'skill-bars' }, bars.map((skill) => el('li', {},
      el('span', {}, skill.name), el('span', { class: 'skill-bars__bar', 'aria-hidden': 'true', vars: { '--done': `${(skill.correct / skill.total) * 100}%` } }), el('b', {}, `${skill.correct}/${skill.total}`))))),
    palette, view, attempt.student ? '' : freeNext(subject.code, attempt.exam_id)))];
});
