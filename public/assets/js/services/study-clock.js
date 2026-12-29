/** Nhịp học: mỗi phút báo máy chủ một lần khi tab đang hiện và học sinh vẫn đang thao tác. Không gửi số phút hay mốc giờ, máy chủ tự tính. */
import { sendStudyBeat } from '../repositories/learning-repository.js';

const BEAT = 60_000;
const IDLE = 5 * 60_000;
const IDLE_EXAM = 10 * 60_000; // bài có giờ: học sinh có thể đang tính nháp
const SIGNS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];

export const isStudying = ({ isVisible, idleFor, idleLimit }) => isVisible && idleFor <= idleLimit;

let idleLimit = IDLE;
export const allowThinking = () => { idleLimit = IDLE_EXAM; };

let started = false;
/** onNews: vừa đạt streak mà chưa máy nào chúc mừng. */
export function startStudyClock({ onNews }) {
  if (started) return;
  started = true;
  let lastSign = Date.now();
  let lastBeat = 0;
  const beat = async () => {
    const now = Date.now();
    if (now - lastBeat < BEAT - 1000 || !isStudying({ isVisible: document.visibilityState === 'visible', idleFor: now - lastSign, idleLimit })) return;
    lastBeat = now;
    // Mất mạng thì bỏ qua: nhịp sau nối tiếp, không gửi bù.
    try { if ((await sendStudyBeat()).has_news) await onNews(); } catch { /* không làm phiền việc học */ }
  };
  for (const sign of SIGNS) addEventListener(sign, () => { lastSign = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lastSign = Date.now(); beat(); } });
  setInterval(beat, BEAT);
  beat();
}
