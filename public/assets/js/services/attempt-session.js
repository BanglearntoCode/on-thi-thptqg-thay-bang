/**
 * Một lượt làm bài đang mở: giữ câu trả lời, tự lưu, đếm giờ.
 * Máy chủ là nơi lưu chính. Bản nháp trên máy chỉ giữ những câu chưa gửi được, để không mất khi rớt mạng hay tải lại trang.
 */
import * as defaultApi from '../repositories/learning-repository.js';

export const DRAFT_PREFIX = 'on-thi-nhap:';
const FLAG_PREFIX = 'on-thi-danh-dau:';
const TEXT_DELAY_MS = 700;
/** Đoạn tô sáng trong bài đọc, chỉ lưu trên máy. */
export const MARK_PREFIX = 'on-thi-to-sang:';
const RETRY_MS = [2000, 5000, 10_000, 20_000];

const readJson = (storage, key) => {
  try {
    return JSON.parse(storage.getItem(key)) ?? {};
  } catch {
    return {};
  }
};

/** Xóa mọi bản nháp trên máy, gọi khi đăng xuất. */
export function clearDrafts(storage = localStorage) {
  for (const key of Object.keys(storage)) if ([DRAFT_PREFIX, FLAG_PREFIX, MARK_PREFIX].some((prefix) => key.startsWith(prefix))) storage.removeItem(key);
}

export class AttemptSession extends EventTarget {
  #pending = new Map(); // item id -> câu trả lời chưa lưu
  #timers = new Map();
  #running = null;
  #failures = 0;
  #retry;

  constructor(attempt, { api = defaultApi, storage = localStorage, now = () => performance.now() } = {}) {
    super();
    this.id = attempt.id;
    this.items = attempt.items;
    this.api = api;
    this.storage = storage;
    this.now = now;
    this.closed = false;
    this.beforeSubmit = null; // việc gửi thêm ngay trước khi nộp, không được ném lỗi
    this.state = 'saved';
    this.loadedAt = now();
    // Tính theo khoảng thời gian trôi qua từ lúc tải, nên đổi giờ trên máy không ảnh hưởng.
    this.secondsAtLoad = attempt.expires_at ? (Date.parse(attempt.expires_at) - Date.parse(attempt.server_now)) / 1000 : null;
    this.flags = new Set(Object.keys(readJson(storage, FLAG_PREFIX + this.id)));
    for (const [id, answer] of Object.entries(readJson(storage, DRAFT_PREFIX + this.id))) {
      const item = this.items.find((candidate) => candidate.id === id);
      if (!item) continue;
      item.answer = answer;
      this.#pending.set(id, answer);
    }
    if (this.#pending.size > 0) this.flush();
  }

  get secondsLeft() {
    return this.secondsAtLoad === null ? null : this.secondsAtLoad - (this.now() - this.loadedAt) / 1000;
  }

  get hasUnsaved() {
    return this.#pending.size > 0;
  }

  toggleFlag(item) {
    if (!this.flags.delete(item.id)) this.flags.add(item.id);
    this.storage.setItem(FLAG_PREFIX + this.id, JSON.stringify(Object.fromEntries([...this.flags].map((id) => [id, 1]))));
    this.#emit('change', item);
  }

  /** delayed: đang gõ chữ, đợi ngừng gõ rồi mới gửi. */
  answer(item, answer, { delayed = false } = {}) {
    if (this.closed) return;
    item.answer = answer;
    this.#pending.set(item.id, answer);
    this.#storeDraft();
    this.#setState('saving');
    this.#emit('change', item);
    clearTimeout(this.#timers.get(item.id));
    if (delayed) this.#timers.set(item.id, setTimeout(() => this.flush(), TEXT_DELAY_MS));
    else this.flush();
  }

  /** Gửi hết câu đang chờ. Trả về true khi mọi câu đã nằm trên máy chủ. */
  async flush() {
    clearTimeout(this.#retry);
    this.#running ??= this.#send().finally(() => { this.#running = null; });
    await this.#running;
    return this.#pending.size === 0;
  }

  async #send() {
    while (this.#pending.size > 0 && !this.closed) {
      const [id, answer] = this.#pending.entries().next().value;
      const item = this.items.find((candidate) => candidate.id === id);
      let result;
      try {
        result = await this.api.saveResponse(this.id, id, answer, item.revision);
      } catch (error) {
        if (error.status === 0 || error.status >= 500 || error.status === 429) {
          this.#setState('offline');
          this.#retry = setTimeout(() => this.flush(), RETRY_MS[Math.min(this.#failures, RETRY_MS.length - 1)]);
          this.#failures += 1;
          return;
        }
        if (error.status !== 400) {
          this.#setState('error');
          this.#emit('failed', error);
          return;
        }
        result = { status: 'rejected' }; // dữ liệu không hợp lệ: gửi lại cũng vô ích
        this.#emit('failed', error);
      }
      this.#failures = 0;
      if (result.status === 'closed') {
        this.close();
        this.#emit('closed');
        return;
      }
      if (result.revision !== undefined) item.revision = result.revision;
      if (this.#pending.get(id) === answer) this.#pending.delete(id); // có câu trả lời mới hơn thì vòng sau gửi tiếp
      if (result.status === 'conflict') {
        this.#pending.delete(id);
        item.answer = result.answer;
        this.#emit('conflict', item);
      }
      this.#storeDraft();
    }
    if (!this.closed && this.#pending.size === 0) this.#setState('saved');
  }

  async submit() {
    for (const timer of this.#timers.values()) clearTimeout(timer);
    await this.flush();
    await this.beforeSubmit?.();
    await this.api.submitAttempt(this.id);
    this.close();
  }

  close() {
    this.closed = true;
    clearTimeout(this.#retry);
    this.#pending.clear();
    this.storage.removeItem(DRAFT_PREFIX + this.id);
    this.storage.removeItem(FLAG_PREFIX + this.id);
  }

  #storeDraft() {
    if (this.#pending.size === 0) this.storage.removeItem(DRAFT_PREFIX + this.id);
    else this.storage.setItem(DRAFT_PREFIX + this.id, JSON.stringify(Object.fromEntries(this.#pending)));
  }

  #setState(state) {
    this.state = state;
    this.#emit('state');
  }

  #emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}
