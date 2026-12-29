/** Bài thử của khách: bài đang làm chỉ giữ trên máy này, máy chủ chấm khi nộp và không lưu gì. Không vẽ DOM. */
import { getTrialHome } from '../repositories/learning-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { answeredParts } from './format.js';
import { isAnswered, isPartial } from './reading-service.js';

const KEY = 'on-thi-lam-thu:';

/** Bài thử và đề miễn phí của từng môn. Lỗi tải thì coi như chưa có, để trang chủ vẫn dùng được. */
export const getOffers = async () => {
  if (!isConfigured) return new Map();
  try {
    return new Map((await getTrialHome()).map((item) => [item.subject, item]));
  } catch {
    return new Map();
  }
};

/** Bài thử và đề miễn phí hợp với định hướng đã chọn; định hướng thiếu phần nào thì dùng phần chung của môn. */
export const offerOf = (offer, track) => {
  const own = offer?.tracks?.find((item) => item.code === track);
  return offer ? { ...offer, trial: own?.trial ?? offer.trial, free: own?.free ?? offer.free } : null;
};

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
