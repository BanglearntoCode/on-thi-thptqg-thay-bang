/** Bài thử 12 câu cho khách: lam-thu.html?mon=<mã môn>. Không cần đăng nhập, bài đang làm chỉ giữ trên máy này. */
import { contactBox } from '../components/contact.js';
import { el, icon, siteUrl } from '../components/dom.js';
import { sizeControl } from '../components/image-question.js';
import { answerInput, questionContent, questionReview, RESULT_LABELS } from '../components/question-view.js';
import { allParts, remarkBlock } from '../components/remark.js';
import { optionInputs, optionReview, paragraphs, passageBody, questionStem, solution } from '../components/reading-view.js';
import { richText } from '../components/rich-text.js';
import { subjectIcon } from '../components/subject-card.js';
import { actionButton, alertBox, askConfirm, breadcrumb, emptyState, linkButton, progress } from '../components/ui.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { getTrial, submitTrial } from '../repositories/learning-repository.js';
import { freeView } from '../services/access-service.js';
import { formatClock } from '../services/format.js';
import { loginPath, trialPath } from '../services/navigation.js';
import { fromTrial, getRemark } from '../services/remark-service.js';
import { getSubject, getVisibleSubjects } from '../services/subject-service.js';
import { getOffers, isDone, listTrialQuestions, TrialDraft, trialState } from '../services/trial-service.js';
import { main, params, runPage, section, setTitle } from './shell.js';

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

/** Chọn môn khi địa chỉ chưa có môn, hoặc môn đó chưa có bài thử. */
async function chooser(message = null) {
  const [offers, subjects] = await Promise.all([getOffers(), getVisibleSubjects()]);
  const open = subjects.filter((subject) => offers.get(subject.code)?.trial);
  setTitle('Làm thử');
  return [section(el('h1', {}, 'Chọn môn làm thử'), message ? alertBox(message) : null, open.length === 0 ? emptyState('Bài thử đang được cập nhật', 'Bạn quay lại sau nhé.', linkButton('index.html', 'Về trang chủ'))
    : el('ul', { class: 'trial-picks' }, open.map((subject) => el('li', {}, el('a', { class: 'trial-pick', href: siteUrl(trialPath(subject.code)), vars: { '--subject': subject.color } }, subjectIcon(subject), el('span', {}, el('b', {}, subject.name), el('small', {}, '12 câu, khoảng 15 phút')))))))];
}

function resultPage(subject, result, offer, restart, remark) {
  const questions = listTrialQuestions(result);
  const free = offer?.free ? freeView(offer.free, subject.code) : null;
  const signedIn = looksSignedIn();
  const next = free ? linkButton(free.path, signedIn ? 'Làm 1 đề miễn phí' : 'Đăng nhập để làm 1 đề miễn phí') : signedIn ? null : linkButton(loginPath(), 'Đăng nhập');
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
    breadcrumb([['Trang chủ', 'index.html'], ['Làm thử', 'lam-thu.html'], ['Kết quả']]),
    el('div', { class: 'trial-result' },
      el('div', { class: 'score' }, el('b', {}, `${result.correct}/${result.count}`), el('span', {}, 'câu đúng')),
      el('div', {}, el('h1', { class: 'page-title', tabindex: '-1' }, `Kết quả làm thử môn ${subject.name}`),
        el('p', {}, `Bạn trả lời ${result.answered}/${result.count} câu, đúng ${result.correct} câu.`),
        remark ? null : el('p', {}, result.correct === result.count ? 'Bạn làm đúng cả bài thử.' : 'Lời giải từng câu ở ngay bên dưới.'))),
    el('section', { class: 'panel next-up' }, remark ? remarkBlock(remark) : null, el('div', { class: 'intro__actions' }, next, el('button', { type: 'button', class: 'button button--plain', onclick: () => goTo(questions.find((question) => !question.is_correct) ?? questions[0]) }, 'Xem lời giải')),
      allParts(result.topics.map((topic) => ({ title: topic.title, note: `đúng ${topic.correct}/${topic.total} câu` })))),
    el('div', { class: 'palette palette--result' }, el('div', { class: 'palette__grid' }, questions.map((question) => {
      const state = trialState(result.engine, question);
      return el('button', { type: 'button', class: 'palette__item', 'data-result': state, 'aria-label': `Câu ${question.position}, ${RESULT_LABELS[state].label}`, onclick: () => goTo(question) }, String(question.position), icon(RESULT_LABELS[state].icon, 'icon icon--tiny'));
    }))),
    layout(result, card, blank),
    el('section', { class: 'panel trial-next' }, el('h2', {}, 'Học tiếp'),
      free ? el('p', {}, `Đề miễn phí: ${offer.free.title}, ${offer.free.questions} câu trong ${offer.free.minutes} phút. Chỉ cần đăng nhập Google, không cần mã học.`) : null,
      el('div', { class: 'intro__actions' }, el('button', { type: 'button', class: 'button button--plain', onclick: restart }, 'Làm lại từ đầu'), linkButton('index.html', 'Chọn môn khác', 'button--plain')),
      contactBox('Muốn học cả khóa, bạn hỏi thầy Bằng để nhận mã học')))];
}

async function trialPage(subject) {
  const [trial, offers] = await Promise.all([getTrial(subject.code), getOffers()]);
  const draft = new TrialDraft(subject.code);
  const { answers, startedAt } = draft.open(trial.version);
  const questions = listTrialQuestions(trial);
  setTitle(`Làm thử môn ${subject.name}`);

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

  const restart = async () => {
    draft.clear();
    location.assign(siteUrl(trialPath(subject.code)));
    if (location.hash) location.reload();
  };
  const submit = async () => {
    const missing = questions.length - doneCount();
    if (Object.keys(answers).length === 0) throw new Error('Bạn trả lời ít nhất một câu rồi hãy nộp nhé');
    if (missing > 0 && !(await askConfirm({ title: `Còn ${missing} câu chưa làm xong`, body: 'Nộp rồi thì đáp án và lời giải của cả bài sẽ hiện ra.', accept: 'Nộp bài', cancel: 'Làm tiếp' }))) return;
    const result = await submitTrial(subject.code, answers);
    clearInterval(timer);
    const remark = await getRemark(fromTrial({ id: `${trial.version}-${startedAt}`, subjectName: subject.name, result, questions: listTrialQuestions(result), seconds: (Date.now() - startedAt) / 1000, limit: trial.minutes * 60 }), { subject: subject.code });
    setTitle(`Kết quả làm thử môn ${subject.name}`);
    main.replaceChildren(...resultPage(subject, result, offers.get(subject.code), restart, remark));
    scrollTo({ top: 0, behavior: 'instant' });
    main.querySelector('h1').focus({ preventScroll: true });
  };
  const content = layout(trial, card, blank);
  refresh();
  return [el('div', { class: 'trial-bar', role: 'region', 'aria-label': 'Tiến độ bài thử' }, el('div', { class: 'wrap trial-bar__inner' }, count, clock)),
    section(breadcrumb([['Trang chủ', 'index.html'], ['Làm thử', 'lam-thu.html'], [subject.name]]),
      el('div', { class: 'page-head' }, el('h1', { class: 'page-title' }, `Làm thử môn ${subject.name}`), trial.engine === 'reading' && questions.some((question) => question.content) ? sizeControl() : null),
      el('p', { class: 'trial-intro' }, `${questions.length} câu, khoảng ${trial.minutes} phút, không bắt buộc đúng giờ. Nộp xong bạn thấy ngay đáp án, lời giải và nhận xét. Bài đang làm chỉ giữ trên máy này.`),
      content, el('div', { class: 'trial-submit' }, actionButton('Nộp bài và xem kết quả', submit)))];
}

await runPage(async () => {
  const code = params.get('mon');
  if (!code) return chooser();
  const subject = await getSubject(code);
  if (!subject) return chooser('Không tìm thấy môn này, bạn chọn một môn bên dưới.');
  try {
    return await trialPage(subject);
  } catch (error) {
    if ([404, 409].includes(error.status)) return chooser(error.message);
    throw error;
  }
}, { needsLogin: false });
