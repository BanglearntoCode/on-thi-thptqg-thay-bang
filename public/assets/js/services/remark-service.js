/** Nhận xét sau bài làm: đổi kết quả máy chủ trả về sang đầu vào của remark-engine, tải đúng một tệp kịch bản theo mức điểm. Không vẽ DOM. */
import { tidyTitle } from './format.js';
import { chonKichBan, nhanXet } from './remark-engine.js';
import { trialState } from './trial-service.js';

const DATA = new URL('../../data/nhan-xet/', import.meta.url);
const KEY = 'on-thi-nhan-xet:';
const RECENT = 3;

const question = (item, format, name, isBlank) => ({ diem: Number(item.points), toi_da: Number(item.max_points), chuyen_de: name ? tidyTitle(name) : null, dang: format, do_kho: item.difficulty ?? null, trong: isBlank });

/** review: kết quả của result_review, dùng cho cả hai kho câu. Trả về null khi đáp án chưa mở. */
export function fromReview({ attempt, subjectName, review }) {
  const items = review.open ? review.items.filter((item) => Number(item.max_points) > 0) : [];
  if (items.length === 0) return null;
  return { ma: attempt, mon: subjectName, giay: review.seconds ?? null, giay_toi_da: review.seconds_limit ?? null, tu_nop: Boolean(review.timed_out), lich_su: (review.history ?? []).map(Number), da_gap: [],
    cau: items.map((item) => question(item, item.format, item.skill ?? item.topic, item.blank)) };
}

const FORMATS = { true_false: 'true_false_group', short_answer: 'short_answer' };
/** result: kết quả của trial_submit. id giữ nguyên khi tải lại nên nhận xét không đổi. */
export function fromTrial({ id, subjectName, result, questions, seconds, limit }) {
  if (!questions.every((item) => Number(item.max_points) > 0)) return null;
  return { ma: id, mon: subjectName, giay: seconds, giay_toi_da: limit, tu_nop: false, lich_su: [], da_gap: [],
    cau: questions.map((item) => question(item, result.engine === 'reading' ? FORMATS[item.type] ?? 'single_choice' : item.type, item.topic, trialState(result.engine, item) === 'blank')) };
}

/** result: kết quả đầu vào, cùng khuôn cho khách và tài khoản. */
export const fromEntry = (result, subjectName) => ({ ma: result.id, mon: subjectName, giay: result.seconds, giay_toi_da: result.seconds_limit, tu_nop: false, lich_su: [], da_gap: [],
  cau: result.items.map((item) => question(item, item.format, item.topic, item.blank)) });

/** Các mã kịch bản em vừa gặp ở môn này, để không lặp cách viết. Xem lại bài cũ thì ra đúng nhận xét cũ. */
export function seenBefore(subject, attempt, storage = localStorage) {
  let list = [];
  try { list = JSON.parse(storage.getItem(KEY + subject)) ?? []; } catch { /* bộ nhớ hỏng hoặc bị tắt */ }
  if (!Array.isArray(list)) list = [];
  const at = list.findIndex((entry) => entry.attempt === attempt);
  const before = (at < 0 ? list : list.slice(at + 1)).slice(0, RECENT);
  return { codes: before.map((entry) => entry.code), remember(code) {
    if (at >= 0) return;
    try { storage.setItem(KEY + subject, JSON.stringify([{ attempt, code }, ...list].slice(0, RECENT))); } catch { /* bộ nhớ đầy hoặc bị tắt */ }
  } };
}

const loadLevel = async (level) => {
  const response = await fetch(new URL(`${level}.json`, DATA));
  if (!response.ok) throw new Error(`Không tải được nhận xét ${level}`);
  return response.json();
};

/** Trả về { title, text, strong, lost, next } hoặc null khi không có dữ liệu hay tải lỗi. remember: false khi giáo viên xem bài của học sinh. */
export async function getRemark(input, { subject, remember = true, load = loadLevel, storage } = {}) {
  if (!input) return null;
  try {
    const seen = remember ? seenBefore(subject, input.ma, storage ?? globalThis.localStorage) : null;
    const ready = { ...input, da_gap: seen?.codes ?? [] };
    const remark = nhanXet(ready, await load(chonKichBan(ready).muc));
    seen?.remember(remark.ma);
    return { title: remark.tieu_de, text: remark.loi_nhan_xet, strong: remark.lam_tot, lost: remark.mat_diem, next: remark.lam_ngay };
  } catch (error) {
    console.warn(error); // thiếu nhận xét thì trang kết quả vẫn dùng được
    return null;
  }
}
