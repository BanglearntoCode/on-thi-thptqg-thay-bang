/** Link thách đấu: biệt danh ngẫu nhiên, câu mời, so kết quả, bài đang làm giữ trên máy. Không vẽ DOM. */
import { getChallengeHome } from '../repositories/challenge-repository.js';
import { formatClock } from './format.js';
import { TrialDraft } from './trial-service.js';

const NAMES = ['Cú Đêm', 'Mèo Lười', 'Ong Chăm', 'Cáo Nhanh', 'Sóc Nhỏ', 'Gấu Bông', 'Cá Chép', 'Rùa Vàng', 'Thỏ Ngọc', 'Hổ Con', 'Voi Con', 'Nhím Xù', 'Chim Sẻ', 'Hạc Giấy', 'Cua Đá', 'Sao Mai'];
export const randomNickname = (random = Math.random) => `${NAMES[Math.floor(random() * NAMES.length)]} ${10 + Math.floor(random() * 90)}`;

/** Câu mời mẫu, học sinh sửa được trước khi gửi. */
export const inviteText = ({ correct, count, subjectName }) => `Mình đúng ${correct}/${count} câu ${subjectName}. Bạn thử xem!`;

/** Người thách và người nhận: hơn điểm trước, bằng điểm thì ai nhanh hơn. */
export function compare(table) {
  const me = table.find((row) => row.is_me);
  const rival = table.find((row) => row.is_creator);
  const line = (row) => `đúng ${row.correct} câu trong ${formatClock(row.seconds)}`;
  const gap = me.correct - rival.correct || rival.seconds - me.seconds;
  return { title: gap > 0 ? `Bạn thắng ${rival.nickname}` : gap < 0 ? `${rival.nickname} đang dẫn trước` : `Bạn và ${rival.nickname} hòa nhau`, me: line(me), rival: line(rival) };
}

export const CHALLENGE_STATES = Object.freeze({
  draft: 'Chưa làm 5 câu', open: 'Đang mở', full: 'Đã đủ 50 người', expired: 'Đã hết hạn', locked: 'Đã bị khóa', empty: 'Các câu đã được thu hồi', missing: 'Không tìm thấy',
});

/** Máy chủ nhận bài trong một ngày kể từ lúc bắt đầu; quá hạn thì bắt đầu lượt mới. */
const TICKET_LIFE = 23 * 3_600_000;

/** Bài đang làm của một link. Vé do máy chủ cấp giữ nguyên khi tải lại trang, nên giờ làm vẫn tính từ lần mở đầu. */
export class ChallengeDraft extends TrialDraft {
  constructor(code, storage) { super(`thach-dau:${code}`, storage); }

  /** Lượt đã lưu trên máy, hoặc null. */
  saved() {
    try {
      const data = JSON.parse(this.storage.getItem(this.key));
      return data?.ticket && (data.isDone || Date.now() - data.startedAt < TICKET_LIFE) ? data : null;
    } catch {
      return null;
    }
  }

  open(version, now = Date.now()) {
    if (!this.saved()) this.clear();
    const data = super.open('1', now);
    data.ticket ??= version;
    this.save();
    return data;
  }

  finish() { this.data.isDone = true; this.save(); }
}

const CACHE = 'on-thi-thach-dau';
/** Mã các môn đã mở thách đấu, nhớ trong phiên để trang kết quả không phải hỏi lại máy chủ. */
export async function challengeSubjects(storage = sessionStorage) {
  try {
    const saved = JSON.parse(storage.getItem(CACHE));
    if (Array.isArray(saved)) return saved;
  } catch { /* chưa có hoặc hỏng: hỏi lại máy chủ */ }
  const list = (await getChallengeHome()).subjects.map((item) => item.code);
  try { storage.setItem(CACHE, JSON.stringify(list)); } catch { /* bộ nhớ bị tắt */ }
  return list;
}
