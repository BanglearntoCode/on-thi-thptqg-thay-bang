/** Nhận xét sau bài làm: đổi kết quả máy chủ trả về sang đầu vào của remark-engine, tải đúng một tệp kịch bản theo mức điểm. Không vẽ DOM. */
import { PROGRAM_REMARKS } from '../config/program-remarks.js';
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

const LEVEL_DIFFICULTY = { nhan_biet: 1, thong_hieu: 2, van_dung: 3 };
/** stats: kết quả của programStats. Câu chỉ đúng hoặc sai cả câu nên không so các dạng câu với nhau: dang để chung một loại. */
export function fromProgram({ review, stats, name }) {
  const done = stats.parts.filter((part) => part.items.length > 0);
  if (stats.items.length === 0) return null;
  const add = (key) => (done.every((part) => part[key] !== null) ? done.reduce((sum, part) => sum + part[key], 0) : null);
  const rate = (parts) => (parts.reduce((sum, part) => sum + Number(part.correct), 0) / Math.max(1, parts.reduce((sum, part) => sum + Number(part.questions), 0))) * 100;
  return { ma: review.id, mon: name, giay: add('seconds'), giay_toi_da: add('limit'), tu_nop: done.some((part) => part.timedOut),
    lich_su: review.history.filter((entry) => entry.id !== review.id).toReversed().slice(0, 3).map((entry) => rate(entry.parts ?? [])), da_gap: [],
    cau: stats.items.map((item) => ({ diem: item.correct ? 1 : 0, toi_da: 1, chuyen_de: item.topic?.title ?? null, dang: 'single_choice', do_kho: LEVEL_DIFFICULTY[item.level] ?? null, trong: item.blank })) };
}

/** Nhiều nhất hai câu nhận xét riêng của kỳ thi, thêm sau nhận xét chung. nameOf(mã môn): tên phần thi. */
export const programRemarks = (stats, nameOf) => PROGRAM_REMARKS.map(({ code, when, text }) => { const found = when(stats); return found === null ? null : { code, text: text(found, nameOf) }; }).filter(Boolean).slice(0, 2);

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
