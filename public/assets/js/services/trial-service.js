/** Bài thử của khách: bài đang làm chỉ giữ trên máy này, máy chủ chấm khi nộp và không lưu gì. Không vẽ DOM. */
import { getTrialHome } from '../repositories/learning-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { answeredParts } from './format.js';
import { isAnswered, isPartial } from './reading-service.js';

const KEY = 'on-thi-lam-thu:';

let home = null;
/** Mỗi lần mở trang chỉ hỏi máy chủ một lần; lỗi thì lần sau hỏi lại. */
const loadHome = () => (home ??= getTrialHome().catch((error) => { home = null; throw error; }));

/** Bài thử và đề miễn phí của từng môn. Lỗi tải thì coi như chưa có, để trang chủ vẫn dùng được. */
export const getOffers = async () => {
  if (!isConfigured) return new Map();
  try {
    return new Map((await loadHome()).map((item) => [item.subject, item]));
  } catch {
    return new Map();
  }
};

/** Mọi đề miễn phí của một môn: [{ track, free }]. Môn có định hướng thì mỗi định hướng một đề. */
export function freeExamsOf(offer) {
  const own = (offer?.tracks ?? []).filter((item) => item.free).map((item) => ({ track: item.code, free: item.free }));
  return own.length > 0 ? own : offer?.free ? [{ track: null, free: offer.free }] : [];
}

/** Mã của mọi đề miễn phí, null khi chưa tải được: lúc đó không biết đề nào miễn phí nên không gắn nhãn. */
export const loadFreeCodes = () => loadHome().then((list) => new Set(list.flatMap((item) => freeExamsOf(item).map(({ free }) => free.code))), () => null);

/** Bài thử và đề miễn phí hợp với định hướng đã chọn; định hướng thiếu phần nào thì dùng phần chung của môn. */
export const offerOf = (offer, track) => {
  const own = offer?.tracks?.find((item) => item.code === track);
  return offer ? { ...offer, trial: own?.trial ?? offer.trial, free: own?.free ?? offer.free } : null;
};

/**
 * Xếp câu theo đúng thứ tự của bài và đánh số liền từ 1. Máy chủ gộp câu theo phần của đề gốc nên câu cùng phần có thể đứng cạnh nhau dù số cách xa.
 * Câu có chung bài đọc vẫn đi cùng nhau. Chỉ đổi chỗ và số hiện ra, không đổi mã câu, nên câu trả lời và điểm giữ nguyên.
 */
export function inOrder(trial) {
  const byPosition = (a, b) => a.position - b.position;
  let number = 0;
  const renumber = (questions) => questions.map((question) => ({ ...question, position: number += 1 }));
  if (trial.engine !== 'reading') return { ...trial, items: renumber(trial.items.toSorted(byPosition)) };
  const pieces = trial.sections.flatMap((part) => (part.passage ? [{ ...part, questions: part.questions.toSorted(byPosition) }] : part.questions.map((question) => ({ ...part, questions: [question] }))))
    .toSorted((a, b) => byPosition(a.questions[0], b.questions[0]));
  const sections = [];
  for (const piece of pieces) {
    const last = sections.at(-1);
    if (last && !last.passage && !piece.passage && last.type === piece.type) last.questions.push(...renumber(piece.questions));
    else sections.push({ ...piece, questions: renumber(piece.questions) });
  }
  return { ...trial, sections };
}

export const listTrialQuestions = (trial) => (trial.engine === 'reading' ? trial.sections.flatMap((section) => section.questions.map((question) => ({ ...question, type: section.type }))) : trial.items);

/** Trình duyệt tắt bộ nhớ thì vẫn làm được bài, chỉ không giữ lại khi đóng trang. */
export class TrialDraft {
  constructor(subject, storage = localStorage) { this.key = KEY + subject; this.storage = storage; this.data = null; }

  open(version, now = Date.now()) {
    let saved = null;
    try { saved = JSON.parse(this.storage.getItem(this.key)); } catch { /* bản nháp hỏng: làm lại từ đầu */ }
    this.isNew = !(saved?.version === version && saved.answers && typeof saved.answers === 'object');
    this.data = this.isNew ? { version, startedAt: now, answers: {} } : saved;
    this.save();
    return this.data;
  }

  set(id, answer) {
    if (answer === null || answer === undefined) delete this.data.answers[id];
    else this.data.answers[id] = answer;
    this.save();
  }

  save() { try { this.storage.setItem(this.key, JSON.stringify(this.data)); } catch { /* bộ nhớ đầy hoặc bị tắt */ } }

  clear() { try { this.storage.removeItem(this.key); } catch { /* bộ nhớ bị tắt */ } }
}

/** Câu đúng sai phải chọn đủ bốn ý mới tính là đã làm. */
export function isDone(engine, question, answer) {
  if (engine === 'reading') return isAnswered(answer);
  const { done, total } = answeredParts({ ...question, answer: answer ?? {} });
  return total > 0 && done === total;
}

/** Đúng, đúng một phần, sai hay bỏ trống, dùng chung cho cả hai bộ câu hỏi. */
export function trialState(engine, question) {
  if (question.is_correct) return 'right';
  if (engine !== 'reading') return Object.keys(question.response).length === 0 ? 'blank' : Number(question.points) > 0 ? 'partial' : 'wrong';
  if (!question.choice) return 'blank';
  const isMixed = question.type === 'true_false' && [...question.choice].some((mark, index) => mark === question.correct[index]);
  return isMixed || (question.type === 'true_false' && isPartial(question.choice)) ? 'partial' : 'wrong';
}
