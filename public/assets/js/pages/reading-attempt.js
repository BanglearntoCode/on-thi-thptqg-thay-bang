/** Phòng thi của bộ câu hỏi thpt_*: lam-de.html?luot=<id>. Cũng dùng cho bài luyện (không giới hạn giờ). */
import { el, icon, siteUrl } from '../components/dom.js';
import { preloadImages, questionBody, sizeControl } from '../components/image-question.js';
import { optionInputs, passageBody, questionStem } from '../components/reading-view.js';
import { richText } from '../components/rich-text.js';
import { alertBox, askConfirm } from '../components/ui.js';
import { getReadingAttempt } from '../repositories/reading-repository.js';
import { formatClock } from '../services/format.js';
import { readingListPath, readingPracticePath, readingResultPath, topicPath } from '../services/navigation.js';
import { isAnswered, isPartial, PART_NAMES, ReadingSession, topicOfSet } from '../services/reading-service.js';
import { getSubjectByBank } from '../services/subject-service.js';
import { loadReports, reportButton } from './report-panel.js';
import { failureNotice, params, runPage, setTitle } from './shell.js';

const SAVE_LABELS = { saved: 'Đã lưu', saving: 'Đang lưu…', offline: 'Chưa lưu, sẽ tự gửi lại', error: 'Chưa lưu được' };

await runPage(async () => {
  const id = params.get('luot');
  const [attempt, reports] = await Promise.all([getReadingAttempt(id), loadReports(id)]);
  if (attempt.submitted_at) {
    location.replace(siteUrl(readingResultPath(id)));
    return [];
  }
  const isExam = attempt.mode === 'exam';
  const subject = await getSubjectByBank(attempt.subject);
  const title = attempt.title ?? 'Bài luyện tập';
  const exitPath = attempt.set_key ? topicPath(topicOfSet(attempt.set_key)) : isExam ? readingListPath(subject.code) : readingPracticePath(subject.code);
  setTitle(title);
  document.body.classList.add('is-player');
  const session = new ReadingSession(attempt);
  const { items } = session;
  const hasImages = items.some((item) => item.question.content);
  if (hasImages) preloadImages(items.map((item) => item.question));
  let index = -1;
  let current = null; // phần đang hiện
  let leaving = false;

  const notice = el('div', { class: 'player__notice' });
  const saveState = el('span', { class: 'player__save', role: 'status' }, SAVE_LABELS[session.state]);
  const count = el('span', { class: 'player__count' });
  const clockText = el('span', {});
  const clock = el('span', { class: 'player__clock', role: 'timer' }, icon('clock', 'icon icon--small'), clockText);
  const announcer = el('span', { class: 'visually-hidden', role: 'status' });

  // Bảng số câu -----------------------------------------------------------------
  const sheet = el('aside', { class: 'player__side', 'aria-label': 'Danh sách câu', id: 'danh-sach-cau' });
  const sheetToggle = el('button', { type: 'button', class: 'button button--plain player__toggle', 'aria-expanded': 'false', 'aria-controls': 'danh-sach-cau', onclick: () => setSheet(!sheet.classList.contains('is-open')) }, icon('grid', 'icon icon--small'), count);
  const setSheet = (open) => {
    sheet.classList.toggle('is-open', open);
    sheetToggle.setAttribute('aria-expanded', String(open));
  };
  const buttons = items.map((item, position) => el('button', { type: 'button', class: 'palette__item', onclick: () => { setSheet(false); go(position); } }, item.label));
  const drawPalette = () => {
    items.forEach((item, position) => {
      const { choice, flagged } = item.answer;
      const button = buttons[position];
      button.dataset.state = isPartial(choice) ? 'part' : choice ? 'done' : 'empty';
      button.toggleAttribute('data-flagged', flagged);
      if (position === index) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
      button.setAttribute('aria-label', `Câu ${item.label}, ${isPartial(choice) ? 'làm dở' : choice ? 'đã làm' : 'chưa làm'}${flagged ? ', cần xem lại' : ''}`);
    });
    count.textContent = `${items.filter((item) => isAnswered(item.answer.choice)).length}/${items.length} câu`;
  };

  // Một phần thi: bài đọc bên trái, các câu bên phải ---------------------------------
  const stage = el('div', { class: 'exam-room' });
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
      el('div', { class: 'exam-room__next' }, move(-1, 'Phần trước'), move(1, 'Phần tiếp') ?? el('button', { type: 'button', class: 'button', onclick: finish }, 'Nộp bài')));
    stage.replaceChildren(...[passage, questions].filter(Boolean));
    stage.classList.toggle('exam-room--single', !passage);
    passageToggle.hidden = !passage;
    current = { part, cards };
  }

  function activate(position) {
    index = position;
    for (const [item, card] of current.cards) card.node.toggleAttribute('data-active', item === items[index]);
    history.replaceState(null, '', `#${index + 1}`);
    drawPalette();
  }

  function go(position, { focus = true } = {}) {
    const item = items[position];
    if (!item) return;
    const isNewPart = current?.part !== item.section;
    if (isNewPart) drawSection(item.section);
    activate(position);
    const { node, heading } = current.cards.get(item);
    // Vào phần mới từ câu đầu thì để ở đầu trang, cho học sinh thấy bài đọc trước.
    if (isNewPart && [...current.cards.keys()][0] === item) { setPassage(Boolean(item.section.passage) && matchMedia('(max-width: 960px)').matches); scrollTo({ top: 0, behavior: 'instant' }); }
    else node.scrollIntoView({ block: 'start', behavior: 'instant' });
    if (focus) heading.focus({ preventScroll: true });
  }

  // Nộp bài -----------------------------------------------------------------------
  const showResult = () => {
    leaving = true;
    location.replace(siteUrl(readingResultPath(id)));
  };
  const submit = async () => {
    notice.replaceChildren(alertBox('Đang nộp bài…'));
    try {
      await session.submit();
      showResult();
    } catch (error) {
      if (error.status === 401) { notice.replaceChildren(failureNotice(error)); return; }
      notice.replaceChildren(el('div', { class: 'alert alert--error', role: 'alert' }, `Chưa nộp được: ${error.message}. `, el('button', { type: 'button', class: 'link-button', onclick: submit }, 'Nộp lại')));
    }
  };
  async function finish() {
    setSheet(false);
    const empty = items.filter((item) => !isAnswered(item.answer.choice)).map((item) => item.label);
    const flagged = items.filter((item) => item.answer.flagged).length;
    if (await askConfirm({ title: 'Nộp bài?', accept: 'Nộp bài', cancel: 'Làm tiếp', body: el('ul', { class: 'rules' },
      el('li', {}, empty.length > 0 ? `Còn ${empty.length} câu ${hasImages ? 'chưa làm xong' : 'chưa làm'}: ${empty.slice(0, 12).join(', ')}${empty.length > 12 ? '…' : ''}.` : 'Bạn đã làm hết các câu.'),
      flagged > 0 ? el('li', {}, `Có ${flagged} câu đánh dấu xem lại.`) : null,
      session.secondsLeft === null ? null : el('li', {}, `Thời gian còn lại ${formatClock(session.secondsLeft)}.`),
      el('li', {}, 'Nộp rồi thì không sửa được nữa.')) })) await submit();
  }

  session.addEventListener('state', () => {
    saveState.textContent = SAVE_LABELS[session.state];
    saveState.dataset.state = session.state;
  });
  session.addEventListener('change', ({ detail }) => { current.cards.get(detail)?.draw(); drawPalette(); });
  session.addEventListener('failed', ({ detail }) => notice.replaceChildren(failureNotice(detail)));
  session.addEventListener('closed', showResult);
  addEventListener('online', () => session.flush());
  addEventListener('beforeunload', (event) => { if (!leaving && session.hasUnsaved) event.preventDefault(); });

  // Phím A đến D chọn phương án, mũi tên trái phải chuyển câu. Chặn mũi tên trên ô chọn vì trình duyệt sẽ đổi lựa chọn.
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]') || session.closed) return;
    if (event.key !== 'Escape' && event.target.matches('input:not([type=radio]), textarea')) return;
    const key = event.key.toUpperCase();
    const isLettered = items[index].question.options.some((option) => option.id === key);
    if (/^[A-D]$/.test(key)) { if (!isLettered) return; session.choose(items[index], key); }
    else if (event.key === 'ArrowRight' && index < items.length - 1) go(index + 1);
    else if (event.key === 'ArrowLeft' && index > 0) go(index - 1);
    else if (event.key === 'Escape') { setSheet(false); setPassage(false); return; } else if (!/^Arrow(Left|Right)$/.test(event.key)) return;
    event.preventDefault();
  });

  let timer = null;
  let lastAnnounced = Infinity;
  const tick = () => {
    const left = session.secondsLeft;
    clockText.textContent = formatClock(left);
    clock.classList.toggle('is-urgent', left <= 300);
    for (const minute of [1, 5]) if (left <= minute * 60 && left > 0 && lastAnnounced > minute) { lastAnnounced = minute; announcer.textContent = `Còn ${minute} phút`; break; }
    if (left > 0) return;
    clearInterval(timer);
    stage.inert = true;
    submit();
  };
  if (session.secondsLeft !== null) timer = setInterval(tick, 1000);

  sheet.append(el('div', { class: 'player__side-head' }, el('h2', {}, 'Danh sách câu'), el('button', { type: 'button', class: 'link-button player__close', onclick: () => setSheet(false) }, 'Đóng')),
    ...(hasImages ? Object.keys(PART_NAMES).filter((type) => items.some((item) => item.section.type === type)).map((type) => el('div', { class: 'palette__group' }, el('h3', {}, PART_NAMES[type]),
      el('div', { class: 'palette__grid' }, buttons.filter((button, position) => items[position].section.type === type)))) : [el('div', { class: 'palette__grid' }, buttons)]),
    el('ul', { class: 'legend' }, el('li', {}, el('span', { class: 'legend__mark', 'data-state': 'empty' }), 'Chưa làm'), el('li', {}, el('span', { class: 'legend__mark', 'data-state': 'done' }), 'Đã làm'), hasImages ? el('li', {}, el('span', { class: 'legend__mark', 'data-state': 'part' }), 'Làm dở') : null, el('li', {}, el('span', { class: 'legend__mark legend__mark--flag' }), 'Xem lại')),
    el('button', { type: 'button', class: 'button button--wide', onclick: finish }, 'Nộp bài'),
    el('p', { class: 'hint keyboard-hint' }, 'Phím A, B, C, D để chọn; mũi tên trái, phải để chuyển câu.'));

  const page = el('div', { class: 'player player--reading' },
    el('div', { class: 'player__bar' }, el('div', { class: 'player__bar-inner exam-bar' },
      el('a', { class: 'player__exit', href: siteUrl(exitPath) }, icon('previous', 'icon icon--small'), el('span', {}, 'Thoát')),
      el('h1', { class: 'player__title' }, title), hasImages ? sizeControl() : null, saveState, timer === null ? null : clock, passageToggle, sheetToggle)),
    notice, el('div', { class: 'exam-layout' }, stage, sheet), announcer);
  go(Math.min(Math.max(Number(location.hash.slice(1)) - 1 || 0, 0), items.length - 1), { focus: false });
  if (timer !== null) tick();
  // go() chạy trước khi trang được gắn vào tài liệu, nên cuộn lại tới câu đang mở sau khi gắn.
  if (index > 0) requestAnimationFrame(() => current.cards.get(items[index]).node.scrollIntoView({ block: 'start', behavior: 'instant' }));
  return [page];
});
