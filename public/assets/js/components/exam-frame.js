/**
 * Khung phòng thi dùng chung cho hai kho câu: cổng vào toàn màn hình, thanh đầu (tên đề, đồng hồ, trạng thái lưu, nộp bài),
 * dải tiến độ, bảng câu, chân trang, phím tắt, hộp tổng kết trước khi nộp. Phần hiện câu hỏi do trang vẽ vào `stage`.
 * Bố cục lấy ý từ devoloper-1/quanta (js/views/ExamView.js, giấy phép MIT), không chép mã.
 */
import { formatClock } from '../services/format.js';
import { allowThinking } from '../services/study-clock.js';
import { el, icon, siteUrl } from './dom.js';
import { sizeControl } from './text-size.js';
import { alertBox } from './ui.js';

const SAVE_LABELS = { saved: 'Đã lưu', saving: 'Đang lưu…', offline: 'Mất mạng, sẽ tự gửi lại', error: 'Chưa lưu được' };
const STATE_TEXT = { empty: 'chưa làm', part: 'còn ý trống', done: 'đã làm' };
const KEYS = [['← →', 'Câu trước, câu tiếp'], ['A B C D', 'Chọn phương án'], ['F', 'Đánh dấu xem lại'], ['Esc', 'Đóng bảng câu']];
const WARN_SECONDS = 300;
const WORDS = { submit: 'Nộp bài', ask: 'Nộp bài?', part: 'còn ý trống', partCount: 'còn ý trống', final: 'Nộp rồi thì không sửa được nữa.', all: 'Bạn đã trả lời hết các câu.' };

const remembered = (key) => { try { return sessionStorage.getItem(key); } catch { return null; } };
const remember = (key, value) => { try { sessionStorage.setItem(key, value); } catch { /* bộ nhớ bị tắt */ } };

/** Toàn màn hình. Trình duyệt chỉ cho khi vừa bấm; từ chối hoặc không hỗ trợ thì làm bài bình thường. */
const canFill = () => Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen);
const fill = () => (canFill() ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}) : Promise.resolve());

function showKeys() {
  const dialog = el('dialog', { class: 'dialog', 'aria-label': 'Phím tắt', onclose: () => dialog.remove() }, el('h2', {}, 'Phím tắt'),
    el('dl', { class: 'key-list' }, KEYS.flatMap(([key, text]) => [el('dt', {}, key), el('dd', {}, text)])), el('p', { class: 'hint' }, 'Phím tắt tạm nghỉ khi bạn đang gõ câu trả lời.'),
    el('div', { class: 'dialog__actions' }, el('button', { type: 'button', class: 'button', onclick: () => dialog.close() }, 'Đóng')));
  document.body.append(dialog);
  dialog.showModal();
}

/**
 * session: phiên làm bài (secondsLeft, state, sự kiện, flush, submit).
 * questions: [{ label, group }], nhóm giữ thứ tự xuất hiện, group rỗng thì không có tiêu đề.
 * statusOf(vị trí): { state: 'empty' | 'part' | 'done', flagged }.
 * guardWith(session, hàm toàn màn hình): khóa mềm của thi thử chung; đề luyện thường không có.
 * words: đổi vài chữ trên giao diện, ví dụ "Nộp phần này". keepClock: đồng hồ luôn hiện, không ẩn được. onWarn(phút): lúc còn 5 phút và 1 phút. onDone(): thay cho việc mở trang kết quả sau khi nộp.
 * tag(): nhãn cạnh tên đề, gọi một lần cho cổng vào và một lần cho thanh đầu.
 * onGo(vị trí), onFlag(), onChoose(chữ) trả về true khi đã chọn, onEscape(), onLock() khi hết giờ, onFailure(lỗi) trả về phần tử báo lỗi.
 */
export function examFrame({ id, title, exitPath, resultPath, session, questions, statusOf, onGo, onFlag, onChoose, onEscape = () => {}, onLock = () => {}, onFailure, tools = null, titleTag = 'p', guardWith = null, words = {}, keepClock = false, onWarn = () => {}, onDone = null, tag = null }) {
  const word = { ...WORDS, ...words };
  const stateText = { ...STATE_TEXT, part: word.part };
  let index = 0;
  let leaving = false;
  let timer = null;
  const seenKey = `on-thi-da-xem:${id}`;
  const enteredKey = `on-thi-da-vao:${id}`;
  const seen = new Set((remembered(seenKey) ?? '').split(',').filter(Boolean).map(Number));
  const isTimed = session.secondsLeft !== null;
  const guard = guardWith?.({ session, hasFull: canFill, fill });

  const notice = el('div', { class: 'player__notice' });
  const saveState = el('span', { class: 'player__save', role: 'status' });
  const drawSave = () => { saveState.textContent = SAVE_LABELS[session.state]; saveState.dataset.state = session.state; };
  const count = el('span', { class: 'player__count' });
  const bar = el('span', { class: 'player__progress-bar' });
  const announcer = el('span', { class: 'visually-hidden', role: 'status' });

  // Đồng hồ: ẩn được, tự hiện lại khi còn 5 phút.
  const clockText = el('span', { role: 'timer' });
  const clock = el('button', { type: 'button', class: 'player__clock', onclick: () => { clock.toggleAttribute('data-hidden'); drawClock(); } }, icon('clock', 'icon icon--small'), clockText);
  let lastAnnounced = Infinity;
  const drawClock = () => {
    const left = session.secondsLeft;
    const isUrgent = left <= WARN_SECONDS;
    if (isUrgent) clock.removeAttribute('data-hidden');
    const isHidden = clock.hasAttribute('data-hidden');
    clock.classList.toggle('is-urgent', isUrgent);
    clock.disabled = isUrgent || keepClock;
    clock.title = isUrgent || keepClock ? '' : isHidden ? 'Bấm để hiện đồng hồ' : 'Bấm để ẩn đồng hồ';
    clockText.textContent = isHidden ? 'Hiện giờ' : formatClock(left);
    return left;
  };
  const tick = () => {
    const left = drawClock();
    for (const minute of [1, 5]) if (left <= minute * 60 && left > 0 && lastAnnounced > minute) { lastAnnounced = minute; announcer.textContent = `Còn ${minute} phút`; onWarn(minute); break; }
    if (left > 0) return;
    clearInterval(timer);
    onLock();
    submit();
  };

  // Bảng câu --------------------------------------------------------------------
  const sheet = el('aside', { class: 'player__side', 'aria-label': 'Bảng câu', id: 'danh-sach-cau' });
  const setSheet = (open) => { sheet.classList.toggle('is-open', open); toggle.setAttribute('aria-expanded', String(open)); };
  const toggle = el('button', { type: 'button', class: 'button button--plain player__toggle', 'aria-expanded': 'false', 'aria-controls': 'danh-sach-cau', onclick: () => setSheet(!sheet.classList.contains('is-open')) }, icon('grid', 'icon icon--small'), count);
  const buttons = questions.map(({ label }, position) => el('button', { type: 'button', class: 'palette__item', onclick: () => { setSheet(false); onGo(position); } }, label));
  const groups = [...Map.groupBy(questions.keys(), (position) => questions[position].group ?? '')];
  const draw = () => {
    let complete = 0;
    buttons.forEach((button, position) => {
      const { state, flagged } = statusOf(position);
      if (state === 'done') complete += 1;
      button.dataset.state = state === 'empty' && !seen.has(position) ? 'unseen' : state;
      button.toggleAttribute('data-flagged', flagged);
      if (position === index) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
      button.setAttribute('aria-label', `Câu ${questions[position].label}, ${state === 'empty' && !seen.has(position) ? 'chưa xem' : stateText[state]}${flagged ? ', cần xem lại' : ''}`);
      button.replaceChildren(String(questions[position].label), ...(flagged ? [icon('flag', 'icon icon--tiny')] : state === 'done' ? [icon('check', 'icon icon--tiny')] : []));
    });
    count.textContent = `${complete}/${questions.length} câu`;
    bar.style.setProperty('--done', complete / questions.length);
    previous.disabled = index === 0;
    next.textContent = index === questions.length - 1 ? word.submit : 'Câu tiếp';
  };
  const previous = el('button', { type: 'button', class: 'button button--plain', onclick: () => onGo(index - 1) }, 'Câu trước');
  const next = el('button', { type: 'button', class: 'button', onclick: () => (index === questions.length - 1 ? finish() : onGo(index + 1)) }, 'Câu tiếp');
  const see = (position) => { if (seen.has(position)) return false; seen.add(position); remember(seenKey, [...seen].join(',')); return true; };

  // Nộp bài -----------------------------------------------------------------------
  const showResult = () => { leaving = true; guard?.stop(); clearInterval(timer); if (onDone) onDone(); else location.replace(siteUrl(resultPath)); };
  async function submit() {
    notice.replaceChildren(alertBox('Đang nộp bài…'));
    try {
      await session.submit();
      showResult();
    } catch (error) {
      if (error.status === 401) { notice.replaceChildren(onFailure(error)); return; }
      notice.replaceChildren(el('div', { class: 'alert alert--error', role: 'alert' }, `Chưa nộp được: ${error.message}. `, el('button', { type: 'button', class: 'link-button', onclick: submit }, 'Nộp lại')));
    }
  }
  /** Tổng kết trước khi nộp: bấm số câu để quay lại câu còn trống. */
  function finish() {
    setSheet(false);
    const all = questions.map(({ label }, position) => ({ label, position, ...statusOf(position) }));
    const jump = (list) => el('div', { class: 'jump-list' }, list.map(({ label, position }) => el('button', { type: 'button', 'aria-label': `Đến câu ${label}`, onclick: () => { dialog.close(); onGo(position); } }, label)));
    const row = (list, text) => (list.length > 0 ? el('li', {}, text(list.length), jump(list)) : null);
    const empty = all.filter(({ state }) => state === 'empty');
    const dialog = el('dialog', { class: 'dialog submit-dialog', 'aria-label': word.ask, onclose: () => { dialog.remove(); if (dialog.returnValue === 'yes') submit(); } }, el('h2', {}, word.ask),
      el('ul', { class: 'rules' }, empty.length > 0 ? row(empty, (n) => `Còn ${n} câu chưa làm:`) : el('li', {}, word.all),
        row(all.filter(({ state }) => state === 'part'), (n) => `${n} câu ${word.partCount}:`), row(all.filter(({ flagged }) => flagged), (n) => `${n} câu đánh dấu xem lại:`),
        isTimed ? el('li', {}, `Thời gian còn lại ${formatClock(session.secondsLeft)}.`) : null, el('li', {}, word.final)),
      el('div', { class: 'dialog__actions' }, el('button', { type: 'button', class: 'button button--plain', onclick: () => dialog.close('') }, 'Làm tiếp'), el('button', { type: 'button', class: 'button', onclick: () => dialog.close('yes') }, word.submit)));
    document.body.append(dialog);
    dialog.showModal();
  }

  session.addEventListener('state', drawSave);
  session.addEventListener('failed', ({ detail }) => notice.replaceChildren(onFailure(detail)));
  session.addEventListener('closed', showResult);
  addEventListener('online', () => session.flush());
  addEventListener('beforeunload', (event) => { if (!leaving && session.hasUnsaved) event.preventDefault(); });

  // Chặn mũi tên trên ô chọn vì trình duyệt sẽ đổi lựa chọn.
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || room.hidden || session.closed || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') { setSheet(false); onEscape(); return; }
    if (event.target.matches('input:not([type=radio]), textarea, select')) return;
    const key = event.key.toUpperCase();
    if (/^[A-D]$/.test(key)) { if (!onChoose(key)) return; }
    else if (key === 'F') { if (!event.repeat) onFlag(); }
    else if (event.key === 'ArrowRight') { if (index < questions.length - 1) onGo(index + 1); }
    else if (event.key === 'ArrowLeft') { if (index > 0) onGo(index - 1); }
    else return;
    event.preventDefault();
  });

  const fullButton = el('button', { type: 'button', class: 'button button--small button--plain', hidden: !canFill() || Boolean(guard), onclick: () => (document.fullscreenElement ? document.exitFullscreen() : fill()) }, 'Toàn màn hình');
  document.addEventListener('fullscreenchange', () => { fullButton.textContent = document.fullscreenElement ? 'Thoát toàn màn hình' : 'Toàn màn hình'; });

  sheet.append(el('div', { class: 'player__side-head' }, el('h2', {}, 'Bảng câu'), el('button', { type: 'button', class: 'link-button player__close', onclick: () => setSheet(false) }, 'Đóng')),
    ...groups.map(([name, positions]) => el('div', { class: 'palette' }, name ? el('h3', {}, name) : null, el('div', { class: 'palette__grid' }, positions.map((position) => buttons[position])))),
    el('ul', { class: 'legend' }, [['unseen', 'Chưa xem'], ['empty', 'Chưa làm'], ['part', `${word.part[0].toUpperCase()}${word.part.slice(1)}`], ['done', 'Đã làm']].map(([state, label]) => el('li', {}, el('span', { class: 'legend__mark', 'data-state': state }), label)), el('li', {}, icon('flag', 'icon icon--tiny'), 'Xem lại')),
    el('div', { class: 'player__options' }, sizeControl(), fullButton, el('button', { type: 'button', class: 'button button--small button--plain player__keys', onclick: showKeys }, 'Phím tắt')),
    el('button', { type: 'button', class: 'button button--wide button--plain player__side-submit', onclick: finish }, word.submit));

  const stage = el('div', { class: 'player__stage' });
  const room = el('div', { class: 'player' },
    el('div', { class: 'player__bar' }, el('div', { class: 'player__bar-inner' },
      el('a', { class: 'player__exit', href: siteUrl(exitPath) }, icon('previous', 'icon icon--small'), el('span', {}, 'Thoát')),
      el('div', { class: 'player__heading' }, el(titleTag, { class: 'player__title' }, title), el('div', { class: 'player__meta' }, tag?.(), saveState), guard?.status), isTimed ? clock : null, el('button', { type: 'button', class: 'button button--small button--plain player__submit', onclick: finish }, word.submit))),
    el('div', { class: 'player__progress', 'aria-hidden': 'true' }, bar),
    notice, el('div', { class: 'player__body' }, stage, sheet),
    el('div', { class: 'player__foot' }, previous, tools, toggle, next), announcer);

  // Cổng vào: nút bấm ngay trên trang làm bài, vì trình duyệt thoát toàn màn hình khi chuyển trang.
  const gateClock = el('b', {});
  const gate = el('div', { class: 'exam-gate' }, el('div', { class: 'panel' }, tag?.(), el('h1', {}, title),
    el('p', {}, `${questions.length} câu. Đồng hồ đang chạy, còn `, gateClock, '.'), el('p', { class: 'hint' }, !guard ? 'Câu trả lời tự lưu. Thoát toàn màn hình lúc nào cũng được, bài không bị ảnh hưởng.'
      : `Câu trả lời tự lưu. ${guard.usesFull ? 'Thoát toàn màn hình hoặc chuyển sang tab, ứng dụng khác' : 'Chuyển sang tab, ứng dụng khác'} thì đề bị che và tính một lần rời.`),
    el('button', { type: 'button', class: 'button', onclick: () => { if (!guard || guard.usesFull) fill(); enter(); } }, 'Vào phòng thi')));
  let onEnter = () => {};
  function enter() {
    remember(enteredKey, '1');
    gate.remove();
    room.hidden = false;
    guard?.start();
    onEnter();
  }

  drawSave();
  document.body.classList.add('is-player');
  if (isTimed) {
    allowThinking();
    timer = setInterval(() => { tick(); gateClock.textContent = formatClock(Math.max(session.secondsLeft, 0)); }, 1000);
    gateClock.textContent = formatClock(session.secondsLeft);
  }

  return {
    stage, notice, announcer, finish, setSheet,
    /** Đổi câu đang mở và vẽ lại bảng câu. */
    setIndex(position) { index = position; see(position); draw(); },
    /** Câu đã hiện trên màn hình thì không còn là "chưa xem". */
    see(position) { if (see(position)) draw(); },
    draw,
    /** Phần tử của trang. ready chạy khi phòng thi hiện ra. */
    mount(ready = () => {}) {
      onEnter = ready;
      if (isTimed) tick();
      // Thi thử chung: tải lại trang thì mất toàn màn hình, nên phải bấm vào phòng lại.
      const needsGate = isTimed && (Boolean(guard) || !remembered(enteredKey)) && session.secondsLeft > 0;
      room.hidden = needsGate;
      if (!needsGate) requestAnimationFrame(ready);
      return needsGate ? [gate, room] : [room];
    },
  };
}
