/** Làm bài. lam-bai.html?de=<mã> là trang thông tin trước khi làm; ?luot=<id> là màn hình làm bài. */
import { accessNote } from '../components/access-note.js';
import { preloadMedia } from '../components/content-view.js';
import { el, icon, siteUrl } from '../components/dom.js';
import { answerInput, questionContent } from '../components/question-view.js';
import { actionButton, alertBox, askConfirm, breadcrumb, linkButton } from '../components/ui.js';
import { QUESTION_TYPE_LABELS } from '../config/site.js';
import { getAttempt, getExam, startAttempt } from '../repositories/learning-repository.js';
import { attemptsText } from '../services/access-service.js';
import { AttemptSession } from '../services/attempt-session.js';
import { answeredParts, formatClock, formatDateTime, formatMinutes, formatNumber, formatScore, tidyTitle } from '../services/format.js';
import { attemptPath, coursePath, examPath, learningPath, modulePath, resultPath, topicPracticePath } from '../services/navigation.js';
import { loadReports, reportButton } from './report-panel.js';
import { failureNotice, params, runPage, section, setTitle } from './shell.js';

// Trước khi làm ---------------------------------------------------------------

const scoringText = ({ type, scoring }) => (type === 'true_false_group'
  ? `đúng 1, 2, 3, 4 ý được ${scoring.true_false_scale.map(formatNumber).join('; ')} điểm`
  : `mỗi câu đúng ${formatNumber(scoring.points_per_question)} điểm`);

async function introPage() {
  const exam = await getExam(params.get('de'));
  setTitle(exam.title);
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một lượt
  const begin = (preview) => async () => location.assign(siteUrl(attemptPath(await startAttempt(exam.code, clientId, preview))));
  const back = exam.course.kind === 'exam' ? coursePath(exam.course.code, exam.module.code) : modulePath(exam.module.code, 'luyen-tap');
  const canStart = exam.access.allowed_actions.includes('start');
  return [section(
    breadcrumb([[exam.course.title, coursePath(exam.course.code)], [tidyTitle(exam.module.title), back], [exam.title]]),
    el('div', { class: 'intro' },
      el('div', { class: 'panel' },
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

const SAVE_LABELS = { saved: 'Đã lưu', saving: 'Đang lưu…', offline: 'Mất mạng, sẽ tự gửi lại', error: 'Chưa lưu được' };

async function playerPage() {
  const id = params.get('luot');
  const attempt = await getAttempt(id);
  if (attempt.status !== 'in_progress') {
    location.replace(siteUrl(resultPath(id)));
    return [];
  }
  setTitle(attempt.title);
  document.body.classList.add('is-player');
  const session = new AttemptSession(attempt);
  const { items } = session;
  let index = Math.min(Math.max(Number(location.hash.slice(1)) - 1 || 0, 0), items.length - 1);
  let leaving = false;

  const notice = el('div', { class: 'player__notice' });
  const showNotice = (text, kind) => { notice.replaceChildren(alertBox(text, kind)); };
  const saveState = el('span', { class: 'player__save', role: 'status' });
  const count = el('span', { class: 'player__count' });
  const clock = el('span', { class: 'player__clock', role: 'timer' });
  const clockText = el('span', {});
  const announcer = el('span', { class: 'visually-hidden', role: 'status' });
  clock.append(icon('clock', 'icon icon--small'), clockText);

  const palette = el('div', { class: 'palette' });
  const sheet = el('aside', { class: 'player__side', 'aria-label': 'Danh sách câu', id: 'danh-sach-cau' });
  const sheetToggle = el('button', { type: 'button', class: 'button button--plain player__toggle', 'aria-expanded': 'false', 'aria-controls': 'danh-sach-cau', onclick: () => setSheet(!sheet.classList.contains('is-open')) }, icon('grid', 'icon icon--small'), count);
  const setSheet = (open) => {
    sheet.classList.toggle('is-open', open);
    sheetToggle.setAttribute('aria-expanded', String(open));
  };

  const buttons = items.map((item, position) => el('button', { type: 'button', class: 'palette__item', onclick: () => { go(position); setSheet(false); } }, item.position));
  for (const [title, list] of Map.groupBy(items, (item) => item.section)) {
    palette.append(el('h3', {}, title), el('div', { class: 'palette__grid' }, list.map((item) => buttons[items.indexOf(item)])));
  }
  const drawPalette = () => {
    let complete = 0;
    items.forEach((item, position) => {
      const { done, total } = answeredParts(item);
      const state = done === 0 ? 'chưa làm' : done < total ? `đã trả lời ${done}/${total} ý` : 'đã làm';
      const flagged = session.flags.has(item.id);
      if (done === total) complete += 1;
      const button = buttons[position];
      button.dataset.state = done === 0 ? 'empty' : done < total ? 'part' : 'done';
      button.toggleAttribute('data-flagged', flagged);
      if (position === index) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
      button.setAttribute('aria-label', `Câu ${item.position}, ${state}${flagged ? ', cần xem lại' : ''}`);
      button.replaceChildren(String(item.position), ...(flagged ? [icon('flag', 'icon icon--tiny')] : done === total ? [icon('check', 'icon icon--tiny')] : []));
    });
    count.textContent = `${complete}/${items.length} câu`;
  };

  const heading = el('h1', { class: 'player__question', tabindex: '-1' });
  const sectionName = el('p', { class: 'player__section' });
  const body = el('div', { class: 'sheet' });
  const answers = el('div', { class: 'player__answer' });
  const flag = el('button', { type: 'button', class: 'button button--plain', onclick: () => session.toggleFlag(items[index]) }, icon('flag', 'icon icon--small'), el('span', {}, 'Xem lại'));
  const previous = el('button', { type: 'button', class: 'button button--plain', onclick: () => go(index - 1) }, 'Câu trước');
  const next = el('button', { type: 'button', class: 'button', onclick: () => (index === items.length - 1 ? finish() : go(index + 1)) });

  const reports = await loadReports(id);
  const report = el('span', {});
  const drawAnswer = () => {
    const item = items[index];
    answers.replaceChildren(answerInput(item, (answer, { delayed, redraw } = {}) => {
      session.answer(item, answer, { delayed });
      if (redraw || item.type === 'single_choice') {
        const clear = answers.querySelector('.choices > .link-button');
        if (redraw) drawAnswer();
        else if (clear) clear.hidden = false;
      }
    }));
  };
  const drawFlag = () => flag.setAttribute('aria-pressed', String(session.flags.has(items[index].id)));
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
    drawPalette();
    previous.disabled = index === 0;
    next.textContent = index === items.length - 1 ? 'Nộp bài' : 'Câu tiếp';
    if (focus) {
      scrollTo({ top: 0 });
      heading.focus({ preventScroll: true });
    }
    preloadMedia(items[index + 1]);
  };

  const showResult = () => {
    leaving = true;
    location.replace(siteUrl(resultPath(id)));
  };
  const submit = async () => {
    showNotice('Đang nộp bài…');
    try {
      await session.submit();
      showResult();
    } catch (error) {
      if (error.status === 404) throw error;
      if (error.status === 401) { notice.replaceChildren(failureNotice(error)); return; }
      notice.replaceChildren(el('div', { class: 'alert alert--error', role: 'alert' }, `Chưa nộp được: ${error.message}. `, el('button', { type: 'button', class: 'link-button', onclick: submit }, 'Nộp lại')));
    }
  };
  const finish = async () => {
    const empty = items.filter((item) => answeredParts(item).done === 0).length;
    const part = items.filter((item) => { const { done, total } = answeredParts(item); return done > 0 && done < total; }).length;
    const accepted = await askConfirm({ title: 'Nộp bài?', accept: 'Nộp bài', cancel: 'Làm tiếp', body: el('ul', { class: 'rules' },
      el('li', {}, empty > 0 ? `Còn ${empty} câu chưa làm.` : 'Bạn đã làm hết các câu.'),
      part > 0 ? el('li', {}, `Có ${part} câu đúng sai còn ý bỏ trống.`) : null,
      session.flags.size > 0 ? el('li', {}, `Có ${session.flags.size} câu đánh dấu xem lại.`) : null,
      session.secondsLeft === null ? null : el('li', {}, `Thời gian còn lại ${formatClock(session.secondsLeft)}.`),
      el('li', {}, 'Nộp rồi thì không sửa được nữa.')) });
    if (accepted) await submit();
  };

  session.addEventListener('state', () => {
    saveState.textContent = SAVE_LABELS[session.state];
    saveState.dataset.state = session.state;
  });
  session.addEventListener('change', () => { drawPalette(); drawFlag(); });
  session.addEventListener('conflict', ({ detail }) => {
    showNotice(`Câu ${detail.position} vừa được đổi trên thiết bị khác. Trang đang hiện câu trả lời mới nhất.`);
    if (detail === items[index]) drawAnswer();
    drawPalette();
  });
  session.addEventListener('failed', ({ detail }) => notice.replaceChildren(failureNotice(detail)));
  session.addEventListener('closed', showResult);
  addEventListener('online', () => session.flush());
  addEventListener('beforeunload', (event) => { if (!leaving && session.hasUnsaved) event.preventDefault(); });

  let lastAnnounced = Infinity;
  const tick = () => {
    const left = session.secondsLeft;
    clockText.textContent = formatClock(left);
    clock.classList.toggle('is-urgent', left <= 300);
    for (const minute of [1, 5]) if (left <= minute * 60 && left > 0 && lastAnnounced > minute) { lastAnnounced = minute; announcer.textContent = `Còn ${minute} phút`; break; }
    if (left > 0) return;
    clearInterval(timer);
    for (const control of document.querySelectorAll('.player__answer input, .player__answer button')) control.disabled = true;
    submit();
  };
  const timer = session.secondsLeft === null ? null : setInterval(tick, 1000);

  sheet.append(el('div', { class: 'player__side-head' }, el('h2', {}, 'Danh sách câu'), el('button', { type: 'button', class: 'link-button player__close', onclick: () => setSheet(false) }, 'Đóng')), palette,
    el('ul', { class: 'legend' }, [['empty', 'Chưa làm'], ['part', 'Còn ý trống'], ['done', 'Đã làm']].map(([state, label]) => el('li', {}, el('span', { class: 'legend__mark', 'data-state': state }), label))),
    el('button', { type: 'button', class: 'button button--wide', onclick: finish }, 'Nộp bài'));

  const page = el('div', { class: 'player' },
    el('div', { class: 'player__bar' }, el('div', { class: 'wrap player__bar-inner' },
      el('a', { class: 'player__exit', href: siteUrl(attempt.exam_code ? examPath(attempt.exam_code) : attempt.practice_course ? topicPracticePath(attempt.practice_course) : learningPath) }, icon('previous', 'icon icon--small'), el('span', {}, 'Thoát')),
      el('p', { class: 'player__title' }, attempt.title, attempt.is_preview ? ' (làm thử)' : ''), saveState, timer === null ? null : clock, sheetToggle)),
    el('div', { class: 'wrap player__layout' },
      el('div', { class: 'player__main' }, notice, el('div', { class: 'player__head' }, el('div', {}, sectionName, heading), el('div', { class: 'player__tools' }, report, flag)), body, answers, el('div', { class: 'player__nav' }, previous, next)),
      sheet), announcer);
  saveState.textContent = SAVE_LABELS[session.state];
  go(index, { focus: false });
  if (timer !== null) tick();
  return [page];
}

await runPage(() => (params.get('luot') ? playerPage() : introPage()));
