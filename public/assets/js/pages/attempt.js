/** Làm bài. lam-bai.html?de=<mã> là trang thông tin trước khi làm; ?luot=<id> là màn hình làm bài. */
import { accessNote } from '../components/access-note.js';
import { preloadMedia } from '../components/content-view.js';
import { el, icon, siteUrl } from '../components/dom.js';
import { examTag } from '../components/exam-tag.js';
import { examFrame } from '../components/exam-frame.js';
import { answerInput, questionContent } from '../components/question-view.js';
import { actionButton, alertBox, breadcrumb, linkButton } from '../components/ui.js';
import { programPart } from '../config/programs.js';
import { QUESTION_TYPE_LABELS } from '../config/site.js';
import { getAttempt, getExam, startAttempt } from '../repositories/learning-repository.js';
import { attemptsText } from '../services/access-service.js';
import { AttemptSession } from '../services/attempt-session.js';
import { answeredParts, formatDateTime, formatMinutes, formatNumber, formatScore, hasScale, tidyTitle } from '../services/format.js';
import { attemptPath, coursePath, examPath, learningPath, mockPath, modulePath, resultPath, setAttemptPath, topicPracticePath } from '../services/navigation.js';
import { mockGuard } from './mock-guard.js';
import { loadReports, reportButton } from './report-panel.js';
import { failureNotice, params, runPage, section, setTitle } from './shell.js';

// Trước khi làm ---------------------------------------------------------------

const scoringText = ({ type, scoring }) => (hasScale({ type, scoring })
  ? `đúng 1, 2, 3, 4 ý được ${scoring.true_false_scale.map(formatNumber).join('; ')} điểm`
  : `mỗi câu đúng ${formatNumber(scoring.points_per_question)} điểm`);

async function introPage() {
  const exam = await getExam(params.get('de'));
  if (programPart(exam.course?.subject)) return (await import('./program-intro.js')).partIntro(exam);
  setTitle(exam.title);
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một lượt
  const begin = (preview) => async () => location.assign(siteUrl(attemptPath(await startAttempt(exam.code, clientId, preview))));
  const back = exam.course.kind === 'exam' ? coursePath(exam.course.code, exam.module.code) : modulePath(exam.module.code, 'luyen-tap');
  const canStart = exam.access.allowed_actions.includes('start');
  return [section(
    breadcrumb([[exam.course.title, coursePath(exam.course.code)], [tidyTitle(exam.module.title), back], [exam.title]]),
    el('div', { class: 'intro' },
      el('div', { class: 'panel' },
        exam.admin_only ? null : examTag(exam.code),
        el('h1', { class: 'page-title' }, exam.title),
        el('dl', { class: 'facts' },
          el('div', {}, el('dt', {}, 'Số câu'), el('dd', {}, exam.questions)),
          el('div', {}, el('dt', {}, 'Thời gian'), el('dd', {}, formatMinutes(exam.duration_seconds))),
          el('div', {}, el('dt', {}, 'Thang điểm'), el('dd', {}, formatNumber(exam.total_points))),
          exam.is_generated ? el('div', {}, el('dt', {}, 'Kiểu đề'), el('dd', {}, 'Ngẫu nhiên')) : null,
          el('div', {}, el('dt', {}, 'Lượt còn lại'), el('dd', {}, `${exam.access.remaining}/${exam.access.limit}`))),
        el('ol', { class: 'sections' }, exam.sections.map((item) => el('li', {}, el('b', {}, item.title), el('span', {}, `${item.questions} câu ${QUESTION_TYPE_LABELS[item.type].toLowerCase()}, ${scoringText(item)}`)))),
        el('ul', { class: 'rules' },
          exam.is_generated ? el('li', {}, 'Mỗi lượt là một đề mới, lấy từ các câu đã duyệt theo đúng cấu trúc trên.') : null,
          exam.duration_seconds ? el('li', {}, 'Đồng hồ do máy chủ giữ và vẫn chạy khi bạn đóng trang. Hết giờ, bài được tính với các câu đã lưu.') : el('li', {}, 'Không giới hạn giờ. Bạn có thể dừng rồi quay lại làm tiếp.'),
          el('li', {}, 'Câu trả lời tự lưu sau mỗi lần chọn.'),
          el('li', {}, { after_submit: 'Đáp án mở sau khi nộp bài.', after_due: 'Đáp án mở sau hạn nộp.', manual: 'Đáp án mở khi thầy cho phép.' }[exam.answer_policy])),
        exam.open_attempt ? null : exam.admin_only ? alertBox('Chỉ quản trị viên thấy đề này. Học sinh không mở được, kể cả khi có đường dẫn.') : canStart ? el('p', { class: 'hint' }, attemptsText(exam.access, exam.course.kind === 'exam' ? 'đề này' : 'chuyên đề này, tính chung mọi bài luyện'), ' Mỗi lần bấm bắt đầu là dùng một lượt.') : accessNote(exam.access, { history: exam.history.length > 0 ? `${examPath(exam.code)}#bai-da-lam` : undefined }),
        el('div', { class: 'intro__actions' },
          exam.open_attempt ? linkButton(attemptPath(exam.open_attempt), 'Làm tiếp bài dở')
            : canStart ? actionButton(exam.attempts > 0 ? 'Làm lại từ đầu' : 'Bắt đầu làm bài', begin(false)) : null,
          exam.can_preview && !exam.open_attempt ? actionButton('Làm thử (quản trị)', begin(true), { variant: 'button--plain' }) : null)),
      exam.history.length > 0 ? el('div', { class: 'panel', id: 'bai-da-lam' }, el('h2', {}, 'Lượt đã làm'), el('ul', { class: 'row-list' }, exam.history.map((item) => el('li', { class: 'row' },
        el('div', { class: 'row__body' }, el('a', { href: siteUrl(resultPath(item.id)) }, formatDateTime(item.submitted_at))), el('b', {}, formatScore(item.score, item.max_score)))))) : null))];
}

// Đang làm -----------------------------------------------------------------------

async function playerPage() {
  const id = params.get('luot');
  const attempt = await getAttempt(id);
  if (attempt.mock_sent && attempt.status === 'in_progress') {
    location.replace(siteUrl(mockPath(attempt.mock)));
    return [];
  }
  if (attempt.status !== 'in_progress') {
    location.replace(siteUrl(resultPath(id)));
    return [];
  }
  setTitle(attempt.title);
  if (programPart(attempt.subject)) {
    if (attempt.set) { location.replace(siteUrl(setAttemptPath(attempt.set.id))); return []; }
    return (await import('./program-room.js')).programRoom(attempt, { exitPath: attempt.exam_code ? examPath(attempt.exam_code) : undefined });
  }
  const session = new AttemptSession(attempt);
  const { items } = session;
  let index = Math.min(Math.max(Number(location.hash.slice(1)) - 1 || 0, 0), items.length - 1);

  const heading = el('h1', { class: 'player__question', tabindex: '-1' });
  const sectionName = el('p', { class: 'player__section' });
  const body = el('div', { class: 'sheet' });
  const answers = el('div', { class: 'player__answer' });
  const flag = el('button', { type: 'button', class: 'button button--plain', onclick: () => session.toggleFlag(items[index]) }, icon('flag', 'icon icon--small'), el('span', {}, 'Xem lại'));
  const reports = await loadReports(id);
  const report = el('span', {});
  const main = el('div', { class: 'player__main' }, el('div', { class: 'player__head' }, el('div', {}, sectionName, heading), el('div', { class: 'player__tools' }, report, flag)), body, answers);

  const answer = (item, value, { delayed, redraw } = {}) => {
    session.answer(item, value, { delayed });
    const clear = answers.querySelector('.choices > .link-button');
    if (redraw) drawAnswer();
    else if (item.type === 'single_choice' && clear) clear.hidden = false;
  };
  const drawAnswer = () => { const item = items[index]; answers.replaceChildren(answerInput(item, (value, options) => answer(item, value, options))); };
  const drawFlag = () => flag.setAttribute('aria-pressed', String(session.flags.has(items[index].id)));

  const frame = examFrame({
    id, title: `${attempt.title}${attempt.is_preview ? ' (làm thử)' : ''}`, session, resultPath: attempt.mock ? mockPath(attempt.mock) : resultPath(id), onFailure: failureNotice,
    tag: () => (attempt.mock ? null : examTag(attempt.exam_code)),
    guardWith: attempt.mock ? (room) => mockGuard({ id: attempt.mock, ...room }) : null,
    exitPath: attempt.mock ? mockPath(attempt.mock) : attempt.exam_code ? examPath(attempt.exam_code) : attempt.practice_course ? topicPracticePath(attempt.practice_course) : learningPath,
    questions: items.map((item) => ({ label: item.position, group: item.section })),
    statusOf: (position) => {
      const { done, total } = answeredParts(items[position]);
      return { state: done === 0 ? 'empty' : done < total ? 'part' : 'done', flagged: session.flags.has(items[position].id) };
    },
    onGo: (position) => go(position), onFlag: () => session.toggleFlag(items[index]),
    onChoose: (letter) => {
      const item = items[index];
      if (item.type !== 'single_choice' || !item.parts.some(({ key }) => key === letter)) return false;
      answer(item, { option: letter }, { redraw: true });
      return true;
    },
    onLock: () => { for (const control of answers.querySelectorAll('input, button')) control.disabled = true; },
  });
  frame.stage.append(main);

  const go = (position, { focus = true } = {}) => {
    session.flush();
    index = position;
    const item = items[index];
    history.replaceState(null, '', `#${index + 1}`);
    heading.textContent = `Câu ${item.position}`;
    sectionName.textContent = item.section;
    report.replaceChildren(reportButton({ attempt: id, position: item.position, label: item.position, parts: item.parts.map(({ key }) => key), doing: true }, reports));
    body.replaceChildren(questionContent(item, items));
    drawAnswer();
    drawFlag();
    frame.setIndex(index);
    frame.stage.scrollTo({ top: 0, behavior: 'instant' });
    if (focus) heading.focus({ preventScroll: true });
    preloadMedia(items[index + 1]);
  };

  session.addEventListener('change', () => { frame.draw(); drawFlag(); });
  session.addEventListener('conflict', ({ detail }) => {
    frame.notice.replaceChildren(alertBox(`Câu ${detail.position} vừa được đổi trên thiết bị khác. Trang đang hiện câu trả lời mới nhất.`));
    if (detail === items[index]) drawAnswer();
    frame.draw();
  });
  go(index, { focus: false });
  return frame.mount();
}

await runPage(() => (params.get('luot') ? playerPage() : introPage()), { isStudy: true });
