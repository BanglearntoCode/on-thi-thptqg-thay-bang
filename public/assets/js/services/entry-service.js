/** Kiểm tra đầu vào: khối và môn đã chọn, ba bài 12 câu, kết quả. Khách thì mọi thứ nằm trên máy; đăng nhập xong máy chủ chấm lại rồi lưu. Không vẽ DOM. */
import { EXAM_RULES } from '../config/exam-rules.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { getEntryState, saveEntryResults, saveStudyChoice } from '../repositories/learning-repository.js';
import { partsOf } from './result-review.js';
import { listTrialQuestions, offerOf, trialState } from './trial-service.js';

const KEY = 'on-thi-dau-vao';
const DAY = 86_400_000;
export const RETRY_DAYS = 14;
export const SNOOZE_DAYS = 7;

export class EntryStore {
  constructor(storage = globalThis.localStorage) { this.storage = storage; }
  read() {
    try {
      const value = JSON.parse(this.storage.getItem(KEY));
      return { choice: null, results: {}, ...(value && typeof value === 'object' ? value : {}) };
    } catch { return { choice: null, results: {} }; }
  }
  write(change) {
    const next = { ...this.read(), ...change };
    try { this.storage.setItem(KEY, JSON.stringify(next)); } catch { /* bộ nhớ đầy hoặc bị tắt */ }
    return next;
  }
}

/** Danh sách khối: [{ nhom, khoi: [{ ma, mon, tu_chon }] }]. Mã có định hướng viết dạng "môn:định hướng". */
export const loadBlocks = async () => {
  const response = await fetch(new URL('../../data/khoi-thi.json', import.meta.url));
  if (!response.ok) throw new Error('Chưa tải được danh sách khối, bạn thử lại nhé');
  return response.json();
};
export const splitCode = (code) => { const [subject, track] = code.split(':'); return { subject, track: track ?? null }; };

/** Môn tự chọn điền sẵn theo khối. Khối chỉ cần một môn thì ô còn lại để học sinh chọn. */
export function electivesOf(block) {
  const list = block.tu_chon.map(splitCode);
  return { subjects: Array.from({ length: EXAM_RULES.electives }, (_, i) => list[i]?.subject ?? ''), tracks: Object.fromEntries(list.filter((item) => item.track).map((item) => [item.subject, item.track])) };
}

/** Môn đã chọn có còn đủ cho khối không. */
export const fitsBlock = (block, { subjects, tracks }) => block.tu_chon.map(splitCode).every(({ subject, track }) => subjects.includes(subject) && (!track || tracks[subject] === track));

/** Tìm khối theo mã hoặc tên môn, không phân biệt dấu. nameOf đổi mã môn thành tên. */
const plain = (value) => value.toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/\p{M}/gu, '');
export const findBlocks = (groups, query, nameOf) => {
  const words = plain(query).split(/[\s,]+/).filter(Boolean);
  return groups.map((group) => ({ ...group, khoi: group.khoi.filter((block) => { const text = plain([block.ma, ...block.mon.map(nameOf)].join(' ')); return words.every((word) => text.includes(word)); }) })).filter((group) => group.khoi.length > 0);
};

/** Lỗi của lựa chọn, hoặc null khi đã đủ. */
export function choiceProblem({ subjects, tracks }, bySubject) {
  if (subjects.some((code) => !code)) return 'Bạn chọn đủ hai môn thi nhé';
  if (new Set(subjects).size !== EXAM_RULES.electives) return 'Hai môn tự chọn phải khác nhau';
  const missing = subjects.map((code) => bySubject.get(code)).find((subject) => subject?.tracks && !tracks[subject.code]);
  return missing ? `Bạn chọn định hướng của môn ${missing.name}` : null;
}

/** Các bài cần làm, Toán trước. Môn chưa có bài thử đang mở thì bỏ qua. */
export const planOf = (choice, offers) => [EXAM_RULES.first, ...choice.subjects].map((code) => {
  const track = choice.tracks?.[code] ?? null;
  const offer = offerOf(offers.get(code), track);
  return offer?.trial ? { subject: code, track, trial: offer.trial, free: offer.free } : null;
}).filter(Boolean);

const FORMATS = { true_false: 'true_false_group', short_answer: 'short_answer' };
/** Kết quả gọn, cùng khuôn với entry_state: không có nội dung câu hay đáp án. */
export const compactResult = (result, { answers, seconds, limit }) => ({
  id: crypto.randomUUID(), subject: result.subject, track: result.track ?? '', answers, seconds, seconds_limit: limit, correct: result.correct, count: result.count, taken_at: new Date().toISOString(), retry_at: new Date(Date.now() + RETRY_DAYS * DAY).toISOString(),
  items: listTrialQuestions(result).map((item) => ({ topic: item.topic, format: result.engine === 'reading' ? FORMATS[item.type] ?? 'single_choice' : item.type, difficulty: item.difficulty ?? null, points: item.points, max_points: item.max_points, is_correct: item.is_correct, blank: trialState(result.engine, item) === 'blank' })),
});

export const rate = (result) => { const max = result.items.reduce((sum, item) => sum + Number(item.max_points), 0); return max > 0 ? result.items.reduce((sum, item) => sum + Number(item.points), 0) / max : 0; };
export const weakest = (result) => partsOf(result.items.map((item) => ({ ...item, correct: item.is_correct }))).find((part) => part.lost > 0.001)?.title ?? null;
export const canRetry = (result, now = Date.now()) => Date.parse(result.retry_at) <= now;

/** Môn nên bắt đầu: tỷ lệ điểm thấp nhất, bằng nhau thì theo thứ tự đã chọn. */
export const startWith = (plan, results) => plan.map((item) => results.get(item.subject)).filter(Boolean).reduce((best, item) => (!best || rate(item) < rate(best) ? item : best), null);

/** Trạng thái để vẽ trang: { signedIn, isStaff, choice, results: Map, goals }. Đăng nhập rồi thì gửi phần làm trên máy lên trước. */
export async function loadEntry(store = new EntryStore()) {
  const local = store.read();
  if (!looksSignedIn()) return { signedIn: false, isStaff: false, choice: local.choice, results: new Map(Object.entries(local.results)) };
  let state;
  if (local.choice) state = await saveStudyChoice(local.choice, true);
  const waiting = Object.values(local.results);
  if (waiting.length > 0) state = await saveEntryResults(waiting.slice(0, 3).map(({ id, subject, track, answers, seconds }) => ({ client_id: id, subject, track, answers, seconds })));
  if (local.choice || waiting.length > 0) store.write({ choice: null, results: {} });
  state ??= await getEntryState();
  return { signedIn: true, isStaff: state.is_staff, choice: state.choice, results: new Map(state.results.map((item) => [item.subject, item])) };
}

export async function saveChoice(choice, entry, store = new EntryStore()) {
  if (entry.signedIn) return (await saveStudyChoice(choice)).choice;
  return store.write({ choice }).choice;
}

export async function saveResult(result, entry, store = new EntryStore()) {
  if (entry.signedIn) {
    const state = await saveEntryResults([{ client_id: result.id, subject: result.subject, track: result.track, answers: result.answers, seconds: result.seconds }]);
    return state.results.find((item) => item.subject === result.subject) ?? result;
  }
  store.write({ results: { ...store.read().results, [result.subject]: result } });
  return result;
}

export const snooze = (store = new EntryStore(), now = Date.now()) => store.write({ snoozedUntil: now + SNOOZE_DAYS * DAY });
/** Tự mở hộp chọn khối khi chưa chọn môn và chưa bấm "Để sau" trong 7 ngày. */
export const shouldAsk = (entry, plan, store = new EntryStore(), now = Date.now()) => !entry.choice && !entry.isStaff && plan && !(store.read().snoozedUntil > now);
