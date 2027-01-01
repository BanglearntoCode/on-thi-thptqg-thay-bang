/** Phòng thi của bộ câu hỏi thpt_*: lam-de.html?luot=<id>. Cũng dùng cho bài luyện (không giới hạn giờ). */
import { el, icon, siteUrl } from '../components/dom.js';
import { examTag } from '../components/exam-tag.js';
import { examFrame } from '../components/exam-frame.js';
import { preloadImages, questionBody } from '../components/image-question.js';
import { optionInputs, passageBody, questionStem } from '../components/reading-view.js';
import { richText } from '../components/rich-text.js';
import { getReadingAttempt } from '../repositories/reading-repository.js';
import { mockPath, readingListPath, readingPracticePath, readingResultPath, topicPath } from '../services/navigation.js';
import { isPartial, PART_NAMES, ReadingSession, topicOfSet } from '../services/reading-service.js';
import { getSubjectByBank } from '../services/subject-service.js';
import { mockGuard } from './mock-guard.js';
import { loadReports, reportButton } from './report-panel.js';
import { failureNotice, params, runPage, setTitle } from './shell.js';

await runPage(async () => {
  const id = params.get('luot');
  const [attempt, reports] = await Promise.all([getReadingAttempt(id), loadReports(id)]);
  if (attempt.submitted_at) {
    location.replace(siteUrl(readingResultPath(id)));
    return [];
  }
  if (attempt.mock_sent) {
    location.replace(siteUrl(mockPath(attempt.mock)));
    return [];
  }
  const isExam = attempt.mode === 'exam';
  const subject = await getSubjectByBank(attempt.subject);
  const title = attempt.title ?? 'Bài luyện tập';
  const exitPath = attempt.mock ? mockPath(attempt.mock) : attempt.set_key ? topicPath(topicOfSet(attempt.set_key)) : isExam ? readingListPath(subject.code) : readingPracticePath(subject.code);
  setTitle(title);
  const session = new ReadingSession(attempt);
  const { items } = session;
  const hasImages = items.some((item) => item.question.content);
  if (hasImages) preloadImages(items.map((item) => item.question));
  let index = -1;
  let current = null; // phần đang hiện

  // Một phần thi: bài đọc bên trái, các câu bên phải ---------------------------------
  const stage = el('div', { class: 'exam-room' });
  /** Câu đã cuộn tới giữa màn hình là đã xem. */
  const watcher = new IntersectionObserver((entries) => { for (const { isIntersecting, target } of entries) if (isIntersecting) frame.see(items.findIndex((item) => item.id === target.dataset.id)); }, { rootMargin: '-20% 0px' });
  const passageToggle = el('button', { type: 'button', class: 'button button--plain passage-toggle', onclick: () => setPassage(!document.body.classList.contains('is-passage-open')) }, 'Xem bài đọc');
  const setPassage = (open) => {
    document.body.classList.toggle('is-passage-open', open);
    passageToggle.textContent = open ? 'Về câu hỏi' : 'Xem bài đọc';
    passageToggle.setAttribute('aria-expanded', String(open));
  };

  function drawSection(part) {
    const list = items.filter((item) => item.section === part);
    const byNumber = new Map(list.map((item) => [item.question.number, item]));
    const blanks = new Map();
    const drawBlank = (item) => {
      if (!blanks.has(item)) return;
      const option = item.question.options.find(({ id: key }) => key === item.answer.choice);
      const node = blanks.get(item);
      node.replaceChildren(`(${item.label}) `, option ? richText(option.html) : '______');
      node.toggleAttribute('data-filled', Boolean(option));
    };
    const passage = part.passage ? el('section', { class: 'exam-room__passage', 'aria-label': 'Bài đọc', tabindex: '0' },
      el('p', { class: 'instruction', lang: 'en' }, isExam || !/\d+ to \d+/.test(part.instruction) ? part.instruction : ''),
      passageBody(part.passage, (number) => {
        const item = byNumber.get(number);
        const node = el('button', { type: 'button', class: 'blank', 'aria-label': `Ô trống câu ${item?.label ?? number}`, onclick: () => { setPassage(false); if (item) go(items.indexOf(item)); } });
        if (item) { blanks.set(item, node); drawBlank(item); } else node.textContent = `(${number}) ______`;
        return node;
      })) : null;
    const cards = new Map(list.map((item) => {
      const input = optionInputs(item.question, item.label, item.answer.choice, (choice, options) => { activate(items.indexOf(item)); session.choose(item, choice, options); },
        { type: part.type, onFocus: () => activate(items.indexOf(item)) });
      const flag = el('button', { type: 'button', class: 'link-button flag-button', onclick: () => session.toggleFlag(item) }, icon('flag', 'icon icon--small'), el('span', {}, 'Xem lại'));
      const heading = el('h2', { tabindex: '-1' }, `Câu ${item.label}`);
      const draw = () => {
        input.draw(item.answer.choice);
        flag.setAttribute('aria-pressed', String(item.answer.flagged));
        flag.setAttribute('aria-label', `Đánh dấu xem lại câu ${item.label}`);
        drawBlank(item);
      };
      draw();
      return [item, { draw, heading, node: el('article', { class: 'question-card', 'data-id': item.id }, el('div', { class: 'question-card__head' }, heading, el('div', { class: 'player__tools' }, reportButton({ attempt: id, position: item.question.position, label: item.label, parts: item.question.options.map((option) => option.id), doing: true }, reports), flag)), questionBody(item.question, questionStem(item.question), input.node)) }];
    }));
    const part_index = attempt.sections.indexOf(part);
    const move = (step, label) => (attempt.sections[part_index + step] ? el('button', { type: 'button', class: 'button button--plain', onclick: () => go(items.findIndex((item) => item.section === attempt.sections[part_index + step])) }, label) : null);
    const questions = el('section', { class: 'exam-room__questions', 'aria-label': 'Câu hỏi' },
      part.passage ? null : el('p', { class: 'instruction', lang: hasImages ? null : 'en' }, isExam || !/\d+ to \d+/.test(part.instruction) ? part.instruction : ''),
      [...cards.values()].map((card) => card.node),
      el('div', { class: 'exam-room__next' }, move(-1, 'Phần trước'), move(1, 'Phần tiếp')));
    stage.replaceChildren(...[passage, questions].filter(Boolean));
    stage.classList.toggle('exam-room--single', !passage);
    passageToggle.hidden = !passage;
    current = { part, cards };
    watcher.disconnect();
    for (const { node } of cards.values()) watcher.observe(node);
  }

  function activate(position) {
    index = position;
    for (const [item, card] of current.cards) card.node.toggleAttribute('data-active', item === items[index]);
    history.replaceState(null, '', `#${index + 1}`);
    frame.setIndex(index);
  }

  function go(position, { focus = true } = {}) {
    const item = items[position];
    if (!item) return;
    const isNewPart = current?.part !== item.section;
    if (isNewPart) drawSection(item.section);
    activate(position);
    const { node, heading } = current.cards.get(item);
    // Vào phần mới từ câu đầu thì để ở đầu trang, cho học sinh thấy bài đọc trước.
    if (isNewPart && [...current.cards.keys()][0] === item) { setPassage(Boolean(item.section.passage) && matchMedia('(max-width: 960px)').matches); for (const box of [frame.stage, ...stage.children]) box.scrollTo({ top: 0, behavior: 'instant' }); }
    else node.scrollIntoView({ block: 'start', behavior: 'instant' });
    if (focus) heading.focus({ preventScroll: true });
  }

  const frame = examFrame({
    id, title, exitPath, session, resultPath: attempt.mock ? mockPath(attempt.mock) : readingResultPath(id), guardWith: attempt.mock ? (room) => mockGuard({ id: attempt.mock, ...room }) : null, onFailure: failureNotice, tools: passageToggle, titleTag: 'h1', tag: () => (attempt.mock || !isExam ? null : examTag(attempt.exam_id)),
    questions: items.map((item) => ({ label: item.label, group: hasImages ? PART_NAMES[item.section.type] : '' })),
    statusOf: (position) => { const { choice, flagged } = items[position].answer; return { state: isPartial(choice) ? 'part' : choice ? 'done' : 'empty', flagged }; },
    onGo: (position) => go(position), onFlag: () => session.toggleFlag(items[index]), onEscape: () => setPassage(false), onLock: () => { stage.inert = true; },
    onChoose: (letter) => {
      if (!items[index].question.options.some((option) => option.id === letter)) return false;
      session.choose(items[index], letter);
      return true;
    },
  });
  frame.stage.append(stage);
  session.addEventListener('change', ({ detail }) => { current.cards.get(detail)?.draw(); frame.draw(); });
  go(Math.min(Math.max(Number(location.hash.slice(1)) - 1 || 0, 0), items.length - 1), { focus: false });
  // go() chạy trước khi trang được gắn vào tài liệu, nên cuộn lại tới câu đang mở khi phòng thi hiện ra.
  return frame.mount(() => { if (index > 0) current.cards.get(items[index]).node.scrollIntoView({ block: 'start', behavior: 'instant' }); });
}, { isStudy: true });
