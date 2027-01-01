/**
 * Phòng làm bài của kỳ thi riêng: một câu mỗi màn hình, ngữ liệu đứng yên khi chuyển câu trong cùng nhóm.
 * Thi có giờ: không có đáp án. Luyện tập: không đồng hồ, xem lời giải từng câu.
 */
import { preloadMedia } from '../components/content-view.js';
import { el, icon } from '../components/dom.js';
import { examTag } from '../components/exam-tag.js';
import { examFrame } from '../components/exam-frame.js';
import { passageView } from '../components/passage.js';
import { programQuestion, programReview } from '../components/program-question.js';
import { contextMembers } from '../components/question-view.js';
import { actionButton, alertBox } from '../components/ui.js';
import { programPart } from '../config/programs.js';
import { checkItem, saveActivity } from '../repositories/program-repository.js';
import { ActivityTracker } from '../services/activity-tracker.js';
import { AttemptSession } from '../services/attempt-session.js';
import { answeredParts } from '../services/format.js';
import { programPath, resultPath } from '../services/navigation.js';
import { loadReports, reportButton } from './report-panel.js';
import { failureNotice } from './shell.js';

const SEND_EVERY = 20; // giây

/** exitPath, words, onDone, guardWith: xem components/exam-frame.js. */
export async function programRoom(attempt, { exitPath, words = {}, onDone = null, guardWith = null, title = attempt.title } = {}) {
  const { program } = programPart(attempt.subject);
  const session = new AttemptSession(attempt);
  const { items } = session;
  for (const item of items) if (item.activity?.flagged) session.flags.add(item.id);
  const canCheck = attempt.mode === 'practice';
  const tracker = new ActivityTracker({ items, flags: session.flags, send: (rows) => saveActivity(attempt.id, rows) });
  let index = Math.min(Math.max(Number(location.hash.slice(1)) - 1 || 0, 0), items.length - 1);

  const heading = el('h1', { class: 'player__question', tabindex: '-1' });
  const body = el('div', { class: 'sheet program-sheet' });
  const passage = el('aside', { class: 'player__passage', 'aria-label': 'Ngữ liệu', hidden: true });
  const flag = el('button', { type: 'button', class: 'button button--plain', onclick: () => session.toggleFlag(items[index]) }, icon('flag', 'icon icon--small'), el('span', {}, 'Xem lại'));
  const reports = await loadReports(attempt.id);
  const report = el('span', {});
  const check = el('div', { class: 'program-check' });
  const main = el('div', { class: 'player__main' }, el('div', { class: 'player__head' }, heading, el('div', { class: 'player__tools' }, report, flag)), body, check);
  let shownContext = null;

  const answer = (item, value, { delayed, redraw } = {}) => {
    session.answer(item, value, { delayed });
    tracker.changed(item);
    if (redraw) drawQuestion(); else drawCheck();
    const clear = body.querySelector('.choices > .link-button');
    if (item.type === 'single_choice' && clear) clear.hidden = !item.answer.option;
  };
  const drawCheck = () => {
    const item = items[index];
    if (!canCheck || item.review) { check.replaceChildren(); return; }
    const { done } = answeredParts(item);
    if (check.dataset.item === item.id && check.dataset.done === String(done > 0) && check.children.length > 0) return;
    check.dataset.item = item.id;
    check.dataset.done = String(done > 0);
    check.replaceChildren(actionButton(done > 0 ? 'Kiểm tra câu này' : 'Bỏ qua, xem lời giải', async () => {
      if (!(await session.flush())) throw new Error('Câu trả lời chưa gửi được, bạn kiểm tra lại mạng');
      item.review = await checkItem(attempt.id, item.id);
      if (items[index] === item) drawQuestion();
      frame.draw();
    }), el('span', { class: 'hint' }, 'Xem lời giải rồi thì không đổi câu trả lời nữa.'));
  };
  const drawQuestion = () => {
    const item = items[index];
    body.replaceChildren(item.review ? programReview({ ...item, ...item.review, response: item.answer, media: { ...item.media, ...item.review.media } })
      : programQuestion(item, (value, options) => answer(item, value, options)));
    drawCheck();
  };
  const drawFlag = () => flag.setAttribute('aria-pressed', String(session.flags.has(items[index].id)));
  const drawPassage = () => {
    const item = items[index];
    const { context } = item;
    passage.hidden = !context;
    frame.stage.classList.toggle('player__stage--split', Boolean(context));
    if (context?.id === shownContext) return;
    shownContext = context?.id ?? null;
    passage.replaceChildren(...(context ? [passageView(context, item.media, { members: contextMembers(item, items), withTools: true })] : []));
    passage.scrollTop = 0;
  };

  const frame = examFrame({
    id: attempt.id, title: `${title}${attempt.is_preview ? ' (làm thử)' : ''}`, session, resultPath: resultPath(attempt.id), onFailure: failureNotice, guardWith, onDone, keepClock: true, tag: () => examTag(attempt.exam_code, { program: true }),
    words: { part: 'làm chưa đủ ý', partCount: 'làm chưa đủ ý', ...(canCheck ? { submit: 'Kết thúc', ask: 'Kết thúc bài luyện?', final: 'Kết thúc rồi thì không làm tiếp được bài này.' } : {}), ...words },
    exitPath: exitPath ?? programPath(program.code),
    questions: items.map((item) => ({ label: item.position, group: '' })),
    statusOf: (position) => {
      const { done, total } = answeredParts(items[position]);
      return { state: done === 0 ? 'empty' : done < total ? 'part' : 'done', flagged: session.flags.has(items[position].id) };
    },
    onGo: (position) => go(position), onFlag: () => session.toggleFlag(items[index]),
    onChoose: (letter) => {
      const item = items[index];
      const hasKey = item.parts.some((part) => part.kind === 'option' && part.key === letter);
      if (item.review || !hasKey || !['single_choice', 'multiple_choice'].includes(item.type)) return false;
      const chosen = new Set(item.answer.options ?? []);
      if (!chosen.delete(letter)) chosen.add(letter);
      answer(item, item.type === 'single_choice' ? { option: letter } : { options: [...chosen].sort() }, { redraw: true });
      return true;
    },
    onLock: () => { for (const control of body.querySelectorAll('input, button, select')) control.disabled = true; },
    onWarn: (minute) => {
      const note = alertBox(`Còn ${minute} phút.`);
      frame.notice.replaceChildren(note);
      setTimeout(() => note.remove(), 12_000);
    },
  });
  frame.stage.append(passage, main);

  const go = (position, { focus = true } = {}) => {
    session.flush();
    index = position;
    const item = items[index];
    history.replaceState(null, '', `#${index + 1}`);
    heading.textContent = `Câu ${item.position}`;
    report.replaceChildren(reportButton({ attempt: attempt.id, position: item.position, label: item.position, parts: item.parts.map(({ key }) => key), doing: true }, reports));
    drawPassage();
    drawQuestion();
    drawFlag();
    frame.setIndex(index);
    tracker.enter(item);
    for (const node of [frame.stage, main]) node.scrollTo({ top: 0, behavior: 'instant' });
    if (focus) heading.focus({ preventScroll: true });
    preloadMedia(items[index + 1]);
  };

  session.addEventListener('change', ({ detail }) => { tracker.flagged(detail); frame.draw(); drawFlag(); });
  session.addEventListener('conflict', ({ detail }) => {
    frame.notice.replaceChildren(alertBox(`Câu ${detail.position} vừa được đổi trên thiết bị khác. Trang đang hiện câu trả lời mới nhất.`));
    if (detail === items[index]) drawQuestion();
    frame.draw();
  });
  let beats = 0;
  const timer = setInterval(() => {
    if (session.closed) { clearInterval(timer); return; }
    tracker.tick(!document.hidden);
    beats += 1;
    if (beats % SEND_EVERY === 0) tracker.flush();
  }, 1000);
  document.addEventListener('visibilitychange', () => { tracker.tick(); if (document.hidden) tracker.flush(); });
  session.beforeSubmit = async () => { tracker.tick(!document.hidden); await tracker.flush(); };
  // Chưa vào phòng thì chưa tính giờ của câu đầu.
  return frame.mount(() => go(index, { focus: false }));
}
