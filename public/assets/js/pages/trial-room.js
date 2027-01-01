/** Khung làm và xem kết quả của bài ngắn, dùng chung cho Làm thử, Kiểm tra đầu vào và Thách đấu. */
import { el, icon } from '../components/dom.js';
import { sizeControl } from '../components/text-size.js';
import { answerInput, questionContent, questionReview, RESULT_LABELS } from '../components/question-view.js';
import { optionInputs, optionReview, paragraphs, passageBody, questionStem, solution } from '../components/reading-view.js';
import { allParts, remarkBlock } from '../components/remark.js';
import { richText } from '../components/rich-text.js';
import { actionButton, askConfirm, breadcrumb, progress } from '../components/ui.js';
import { countTrial, submitTrial } from '../repositories/learning-repository.js';
import { correctText, formatClock } from '../services/format.js';
import { inOrder, isDone, listTrialQuestions, trialState } from '../services/trial-service.js';
import { section } from './shell.js';

const cardId = (question) => `cau-${question.position}`;
const goTo = (question) => {
  const card = document.getElementById(cardId(question));
  card.scrollIntoView({ block: 'start' });
  card.querySelector('h2, h3').focus({ preventScroll: true });
};

/** Khung một câu. Bài đọc và các câu của nó nằm cạnh nhau trên màn hình rộng. */
function layout(trial, drawCard, drawBlank) {
  if (trial.engine !== 'reading') return el('div', { class: 'trial__questions' }, trial.items.map((question) => drawCard(question)));
  return el('div', { class: 'trial__sections' }, trial.sections.map((part) => {
    const byNumber = new Map(part.questions.map((question) => [question.number, question]));
    const cards = el('div', { class: 'exam-room__questions' }, part.questions.map((question) => drawCard({ ...question, type: part.type })));
    if (!part.passage) return cards;
    return el('div', { class: 'exam-room' }, el('section', { class: 'exam-room__passage', 'aria-label': 'Bài đọc', tabindex: 0 },
      passageBody(part.passage, (number) => (byNumber.has(number) ? drawBlank(byNumber.get(number)) : '______')),
      part.passage.translation?.length > 0 ? el('details', { class: 'translation' }, el('summary', {}, 'Bản dịch bài đọc'), paragraphs(part.passage.translation)) : null), cards);
  }));
}

const cardHead = (question, extra = null) => el('div', { class: 'question-card__head' }, el('h2', { tabindex: '-1' }, `Câu ${question.position}`), extra);

/** title, crumbs: đầu trang. next: nút chính. others: nút phụ. summary: khối thay cho nhận xét. after: khối ngay dưới nút. tail: phần cuối trang. */
export function trialResult({ result: graded, remark = null, summary = null, title, crumbs, next, others = [], after = null, tail = null }) {
  const result = inOrder(graded);
  const questions = listTrialQuestions(result);
  const partial = questions.filter((question) => !question.is_correct && Number(question.points) > 0).length;
  const verdict = (question) => {
    const state = trialState(result.engine, question);
    return el('span', { class: `verdict verdict--${state}` }, icon(RESULT_LABELS[state].icon, 'icon icon--small'), ` ${RESULT_LABELS[state].label}`);
  };
  const card = (question) => el('article', { class: 'question-card', id: cardId(question) }, cardHead(question, verdict(question)), question.topic ? el('p', { class: 'hint' }, question.topic) : null,
    ...(result.engine === 'reading' ? [questionStem(question), optionReview(question, { type: question.type }),
      question.stem_vi ? el('details', {}, el('summary', {}, 'Dịch câu hỏi'), paragraphs([question.stem_vi])) : null,
      el('div', { class: 'solution' }, el('h3', {}, 'Lời giải'), solution(question))] : [questionReview(question, true, result.items, { withVerdict: false })]));
  const blank = (question) => el('button', { type: 'button', class: 'blank', 'data-filled': true, 'data-result': question.is_correct ? 'right' : 'wrong', onclick: () => goTo(question) }, `(${question.position}) `, richText(question.options.find((option) => option.id === question.correct).html));
  return [section(
    breadcrumb(crumbs),
    el('div', { class: 'trial-result' },
      el('div', { class: 'score' }, el('b', {}, `${result.correct}/${result.count}`), el('span', {}, 'câu đúng')),
      el('div', {}, el('h1', { class: 'page-title', tabindex: '-1' }, title),
        el('p', {}, `Trả lời ${result.answered}/${result.count} câu. ${correctText(result.correct, result.count, partial)}.`),
        remark || summary ? null : el('p', {}, result.correct === result.count ? 'Em làm đúng cả bài thử.' : 'Lời giải từng câu ở ngay bên dưới.'))),
    el('section', { class: 'panel next-up' }, remark ? remarkBlock(remark) : summary, el('div', { class: 'intro__actions' }, next, el('button', { type: 'button', class: 'button button--plain', onclick: () => goTo(questions.find((question) => !question.is_correct) ?? questions[0]) }, 'Xem lời giải'), others),
      allParts(result.topics.map((topic) => ({ title: topic.title, note: `đúng ${topic.correct}/${topic.total} câu` })))),
    after,
    el('div', { class: 'palette palette--result' }, el('div', { class: 'palette__grid' }, questions.map((question) => {
      const state = trialState(result.engine, question);
      return el('button', { type: 'button', class: 'palette__item', 'data-result': state, 'aria-label': `Câu ${question.position}, ${RESULT_LABELS[state].label}`, onclick: () => goTo(question) }, String(question.position), icon(RESULT_LABELS[state].icon, 'icon icon--tiny'));
    }))),
    layout(result, card, blank),
    tail)];
}

/** trial: nội dung từ trial_content. onDone(result, { answers, seconds, limit, id }) chạy khi máy chủ đã chấm. step: chữ "Môn 1/3" ở thanh trên. submit, onEvent: cách nộp và cách đếm lượt, mặc định là của bài thử. */
export function trialRoom({ subject, track, trial: content, draft, title, crumbs, step = null, onDone, submit: send = (answers) => submitTrial(subject.code, answers, track), onEvent = (event) => countTrial(subject.code, event) }) {
  const trial = inOrder(content);
  const { answers, startedAt } = draft.open(trial.version);
  if (draft.isNew) onEvent('start');
  const questions = listTrialQuestions(trial);

  const blanks = new Map();
  const count = el('div', { class: 'trial-bar__count' });
  const clock = el('span', { class: 'trial-bar__clock', 'aria-hidden': 'true' });
  const tick = () => { clock.textContent = `${formatClock((Date.now() - startedAt) / 1000)} / ${trial.minutes} phút`; };
  const timer = setInterval(tick, 1000);
  tick();
  const doneCount = () => questions.filter((question) => isDone(trial.engine, question, answers[question.id])).length;
  const refresh = () => {
    count.replaceChildren(progress(doneCount(), questions.length, 'câu đã làm'));
    for (const [id, node] of blanks) {
      const question = questions.find((item) => item.id === id);
      const chosen = question.options.find((option) => option.id === answers[id]);
      node.replaceChildren(`(${question.position}) `, ...[chosen ? richText(chosen.html) : '______'].flat());
      node.toggleAttribute('data-filled', Boolean(chosen));
    }
  };
  const answer = (question, value) => { draft.set(question.id, value); refresh(); };

  const card = (question) => {
    const body = el('div', {});
    if (trial.engine === 'reading') {
      const input = optionInputs(question, question.position, answers[question.id] ?? null, (choice) => { answer(question, choice); input.draw(choice); }, { type: question.type });
      body.append(...[questionStem(question), input.node].filter(Boolean));
    } else {
      const draw = () => {
        const current = { ...question, answer: answers[question.id] ?? {} };
        body.replaceChildren(questionContent(question, trial.items), answerInput(current, (value, options = {}) => {
          const isEmpty = !Object.values(value.statements ?? value).some((item) => item !== null && item !== '');
          answer(question, isEmpty ? null : value);
          if (options.redraw) draw();
        }));
      };
      draw();
    }
    return el('article', { class: 'question-card', id: cardId(question) }, cardHead(question), body);
  };
  const blank = (question) => {
    const node = el('button', { type: 'button', class: 'blank', 'aria-label': `Ô trống của câu ${question.position}`, onclick: () => goTo(question) });
    blanks.set(question.id, node);
    return node;
  };

  const submit = async () => {
    const missing = questions.length - doneCount();
    if (Object.keys(answers).length === 0) throw new Error('Bạn trả lời ít nhất một câu rồi hãy nộp nhé');
    if (missing > 0 && !(await askConfirm({ title: `Còn ${missing} câu chưa làm xong`, body: 'Nộp rồi thì đáp án và lời giải của cả bài sẽ hiện ra.', accept: 'Nộp bài', cancel: 'Làm tiếp' }))) return;
    const result = await send(answers);
    clearInterval(timer);
    onEvent('submit');
    await onDone(result, { answers: { ...answers }, seconds: Math.round((Date.now() - startedAt) / 1000), limit: trial.minutes * 60, id: `${trial.version}-${startedAt}` });
  };
  const body = layout(trial, card, blank);
  refresh();
  return [el('div', { class: 'trial-bar', role: 'region', 'aria-label': 'Tiến độ bài thử' }, el('div', { class: 'wrap trial-bar__inner' }, step ? el('b', { class: 'trial-bar__step' }, step) : null, count, clock)),
    section(breadcrumb(crumbs),
      el('div', { class: 'page-head' }, el('h1', { class: 'page-title' }, title), trial.engine === 'reading' && questions.some((question) => question.content) ? sizeControl() : null),
      el('p', { class: 'trial-intro' }, `${questions.length} câu, khoảng ${trial.minutes} phút, không bắt buộc đúng giờ. Bài đang làm được giữ trên máy này.`),
      body, el('div', { class: 'trial-submit' }, actionButton('Nộp bài và xem kết quả', submit)))];
}
