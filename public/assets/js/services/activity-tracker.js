/**
 * Đếm thời gian mỗi câu hiện trên màn hình, số lần mở và số lần đổi đáp án của một lượt làm kỳ thi riêng.
 * Gửi số cộng dồn nên gửi lại không cộng hai lần. Tab bị ẩn thì không tính. Gửi lỗi thì bỏ qua, lần sau gửi tiếp: đây là số liệu phụ, không được làm phiền lúc thi.
 */
const MAX_GAP_MS = 60_000; // máy ngủ rồi tỉnh dậy thì không tính cả khoảng ngủ

export class ActivityTracker {
  #current = null;
  #since = 0;
  #rows = new Map();
  #dirty = new Set();

  constructor({ items, flags, send, now = () => performance.now() }) {
    this.flags = flags;
    this.send = send;
    this.now = now;
    for (const item of items) this.#rows.set(item.id, { seconds: 0, visits: 0, changes: 0, ...item.activity });
  }

  #row(item) { return this.#rows.get(item.id); }

  /** Cộng phần thời gian từ lần đếm trước. Gọi mỗi giây khi trang đang hiện. */
  tick(isVisible = true) {
    const now = this.now();
    if (this.#current && isVisible) {
      this.#row(this.#current).seconds += Math.min(Math.max(now - this.#since, 0), MAX_GAP_MS) / 1000;
      this.#dirty.add(this.#current.id);
    }
    this.#since = now;
  }

  enter(item) {
    if (item === this.#current) return;
    this.tick();
    this.#current = item;
    this.#row(item).visits += 1;
    this.#dirty.add(item.id);
  }

  changed(item) { this.#row(item).changes += 1; this.#dirty.add(item.id); }
  flagged(item) { this.#dirty.add(item.id); }

  rows(ids = this.#rows.keys()) {
    return [...ids].map((id) => { const { seconds, visits, changes } = this.#rows.get(id); return { item: id, seconds: Math.round(seconds), visits: Math.min(visits, 9999), changes: Math.min(changes, 9999), flagged: this.flags.has(id) }; });
  }

  async flush() {
    if (this.#dirty.size === 0) return;
    const ids = [...this.#dirty];
    this.#dirty.clear();
    try { await this.send(this.rows(ids)); } catch { for (const id of ids) this.#dirty.add(id); }
  }
}
