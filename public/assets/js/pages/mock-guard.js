/**
 * Khóa mềm của thi thử chung và của lượt thi thật TSA, HSA: thoát toàn màn hình hoặc chuyển tab thì che đề tới khi bấm "Quay lại làm bài".
 * Không nghe sự kiện blur, vì bộ gõ tiếng Việt và thông báo của máy cũng gây ra nó. Không nghe resize, vì bàn phím ảo và xoay máy cũng đổi cỡ màn hình.
 */
import { formatClock } from '../services/format.js';
import { AwayCounter, leaveText } from '../services/mock-service.js';
import { getMock, reportLeave } from '../repositories/mock-repository.js';
import { el } from '../components/dom.js';

const RETRY_MS = [3000, 10_000, 30_000, 60_000];

/** iPhone không có toàn màn hình cho trang web; iPad tự thoát toàn màn hình khi gõ chữ. Hai loại này chỉ tính chuyển tab. */
const isApple = () => /iPad|iPhone/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** hasFull, fill: hàm bật toàn màn hình của phòng thi. report: nơi ghi lần rời, mặc định là buổi thi thử chung. load: trả về { leaves, limit } lúc vào phòng. textOf(leaves, limit): câu giải thích trên màn che; limit null là không giới hạn. Trả về { usesFull, status, start, stop }. */
export function mockGuard({ id, session, hasFull, fill, report = reportLeave, load = () => getMock(id).then(({ mine, leave_limit: limit }) => ({ leaves: mine?.leaves ?? 0, limit })), textOf = leaveText }) {
  const usesFull = hasFull() && !isApple();
  let leaves = 0;
  let limit = 3;
  let isOn = false;
  const status = el('p', { class: 'player__leaves', role: 'status' });
  const draw = () => { status.textContent = leaves > 0 ? `Rời màn hình: ${limit === null ? leaves : `${leaves}/${limit}`}` : ''; note.textContent = textOf(leaves, limit); };
  const clock = el('b', {});
  const note = el('p', {});
  const cover = el('dialog', { class: 'dialog mock-cover', 'aria-labelledby': 'che-de', oncancel: (event) => event.preventDefault(), onclose: () => { if (isCovered) cover.showModal(); } },
    el('h2', { id: 'che-de' }, 'Đề đang được che'), note, el('p', {}, 'Đồng hồ vẫn chạy, còn ', clock, '.'),
    el('button', { type: 'button', class: 'button button--wide', onclick: () => comeBack() }, 'Quay lại làm bài'));
  let isCovered = false;
  let timer = null;

  const send = async (event, seconds, attempt = 0) => {
    try {
      ({ leaves, limit } = await report(id, event, seconds));
      draw();
    } catch (error) {
      if ((error.status === 0 || error.status >= 500) && RETRY_MS[attempt] && isOn) setTimeout(() => send(event, seconds, attempt + 1), RETRY_MS[attempt]);
    }
  };
  const uncover = () => { isCovered = false; clearInterval(timer); document.body.classList.remove('is-covered'); if (cover.open) cover.close(); };
  const counter = new AwayCounter({
    onAway: () => {
      isCovered = true;
      document.body.classList.add('is-covered');
      const tick = () => { clock.textContent = formatClock(Math.max(0, session.secondsLeft)); if (session.closed || session.secondsLeft <= 0) uncover(); };
      tick();
      timer = setInterval(tick, 500);
      draw();
      if (!cover.isConnected) document.body.append(cover);
      if (!cover.open) cover.showModal();
    },
    onReturn: (seconds) => { if (!session.closed) send(crypto.randomUUID(), Math.round(seconds * 10) / 10); },
  });

  /** Trình duyệt chỉ cho bật toàn màn hình ngay khi bấm. Bị từ chối thì vẫn cho làm tiếp. */
  async function comeBack() {
    if (usesFull && !document.fullscreenElement) await fill();
    counter.set({ unfull: false });
    uncover();
  }
  const onHidden = () => { if (isOn && !session.closed) counter.set({ hidden: document.hidden }); };
  const onFull = () => { if (isOn && !session.closed && !document.fullscreenElement) counter.set({ unfull: true }); };

  return {
    usesFull, status,
    /** Gọi khi học sinh vào phòng. */
    start() {
      isOn = true;
      document.addEventListener('visibilitychange', onHidden);
      if (usesFull) document.addEventListener('fullscreenchange', onFull);
      load().then((before) => { leaves = Math.max(leaves, before.leaves); limit = before.limit; draw(); }, () => {});
    },
    stop() { isOn = false; uncover(); },
  };
}
