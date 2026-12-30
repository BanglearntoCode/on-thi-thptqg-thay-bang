/** Buổi thi thử chung: giờ giấc, cách đếm lần rời màn hình. Giờ đúng là giờ máy chủ, đồng hồ trên máy chỉ dùng để đo khoảng cách. */
const zone = { timeZone: 'Asia/Ho_Chi_Minh' };
const timeText = new Intl.DateTimeFormat('vi-VN', { ...zone, hour: '2-digit', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('vi-VN', { ...zone, weekday: 'long' });
const shortDay = new Intl.DateTimeFormat('en-US', { ...zone, weekday: 'short' });
// 'vi-VN' viết ngày tháng không năm thành 02-01, nên tự ghép dấu gạch chéo.
const dateText = (value) => new Intl.DateTimeFormat('en-GB', { ...zone, day: '2-digit', month: '2-digit' }).format(new Date(value));
export const showTime = (value) => timeText.format(new Date(value));
/** Ví dụ "20:00 Thứ Bảy, 02/01". */
export const showWhen = (value) => `${showTime(value)} ${weekday.format(new Date(value))}, ${dateText(value)}`;

const DAYS = { Sun: 'CN', Mon: 'T2', Tue: 'T3', Wed: 'T4', Thu: 'T5', Fri: 'T6', Sat: 'T7' };
/** Bản ngắn cho dòng ở trang chủ: "20:00 T7 02/01". */
export const showWhenShort = (value) => `${showTime(value)} ${DAYS[shortDay.format(new Date(value))]} ${dateText(value)}`;

/** Chờ thêm sau giờ đóng để máy chủ nhận câu trả lời cuối rồi mới chấm. */
export const GRADE_SECONDS = 20;

/** Tối thứ Bảy gần nhất chưa qua, 20:00 giờ Việt Nam. */
export function nextSaturday(now = Date.now()) {
  const HOUR = 3_600_000;
  const local = new Date(now + 7 * HOUR); // đọc bằng các hàm UTC
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + ((6 - local.getUTCDay() + 7) % 7), 20) - 7 * HOUR;
  return new Date(start > now ? start : start + 7 * 24 * HOUR);
}
/** Giá trị của ô datetime-local theo giờ Việt Nam, và ngược lại. */
export const toLocalInput = (date) => new Date(new Date(date).getTime() + 7 * 3_600_000).toISOString().slice(0, 16);
export const fromLocalInput = (text) => (text ? new Date(`${text}:00+07:00`).toISOString() : null);

/** Số giây từ bây giờ (giờ máy chủ) tới một mốc. loadedAt: lúc nhận dữ liệu, theo cùng đồng hồ với clock. */
export const secondsTo = (mock, value, loadedAt, clock = () => performance.now()) => (Date.parse(value) - Date.parse(mock.server_now) - (clock() - loadedAt)) / 1000;

export const MIN_AWAY_MS = 3000;

/**
 * Đếm lần rời màn hình. hidden: chuyển tab hoặc khóa máy. unfull: thoát toàn màn hình.
 * Các sự kiện chồng nhau tính một lần, dưới 3 giây không tính. onAway chạy ngay khi rời; onReturn(giây) chỉ chạy khi lần rời đó được tính.
 */
export class AwayCounter {
  #since = null;
  #hidden = false;
  #unfull = false;

  constructor({ now = () => performance.now(), onAway, onReturn }) { Object.assign(this, { now, onAway, onReturn }); }

  set(change) {
    if ('hidden' in change) this.#hidden = change.hidden;
    if ('unfull' in change) this.#unfull = change.unfull;
    const isAway = this.#hidden || this.#unfull;
    if (isAway && this.#since === null) { this.#since = this.now(); this.onAway(); }
    if (!isAway && this.#since !== null) {
      const time = this.now() - this.#since;
      this.#since = null;
      if (time >= MIN_AWAY_MS) this.onReturn(time / 1000);
    }
  }
}

/** Câu dưới dòng "Đã rời": còn được mấy lần. */
export function leaveText(leaves, limit) {
  if (leaves === 0) return `Được rời màn hình tối đa ${limit} lần.`;
  if (leaves > limit) return `Bạn đã rời màn hình ${leaves} lần. Bài vẫn được chấm bình thường nhưng không vào bảng xếp hạng.`;
  return `Bạn đã rời màn hình ${leaves}/${limit} lần. Quá ${limit} lần thì bài vẫn được chấm nhưng không vào bảng xếp hạng.`;
}
