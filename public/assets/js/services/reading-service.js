/** Quy tắc của đề đọc hiểu: bắt đầu bài, đánh số câu, phiên làm bài. Không vẽ DOM. */
import * as api from '../repositories/reading-repository.js';
import { ApiError } from '../repositories/supabase-client.js';
import { AttemptSession, DRAFT_PREFIX } from './attempt-session.js';

export const MIN_ANSWERS_FOR_STATS = 5;

/**
 * Mã lượt làm giữ trên máy tới khi máy chủ nhận, nên bấm lại sau khi mất mạng vẫn là cùng một lượt.
 * Khóa dùng chung tiền tố với bản nháp để được xóa khi đăng xuất.
 */
async function startOnce(name, start, storage = localStorage) {
  const key = `${DRAFT_PREFIX}bat-dau:${name}`;
  const clientId = storage.getItem(key) ?? crypto.randomUUID();
  storage.setItem(key, clientId);
  try {
    const attempt = await start(clientId);
    storage.removeItem(key);
    return attempt.id;
  } catch (error) {
    if (error.status !== 0) storage.removeItem(key);
    throw error;
  }
}
export const startExam = (exam) => startOnce(exam, (clientId) => api.startReadingExam(exam, clientId));
export const startPractice = (skill, count) => startOnce(`${skill}:${count}`, (clientId) => api.startSkillPractice(skill, count, clientId));

/**
 * Danh sách câu theo thứ tự hiển thị. Bài luyện gộp câu của nhiều đề nên số câu gốc bị lặp:
 * label là số thứ tự trong bài, với đề đầy đủ thì trùng số câu gốc.
 */
export function listQuestions(attempt) {
  return attempt.sections.flatMap((section) => section.questions.map((question) => ({ section, question }))).map((entry, index) => ({
    ...entry, id: entry.question.id, label: index + 1, answer: { choice: entry.question.choice ?? null, flagged: entry.question.flagged === true },
  }));
}

/** Hết giờ hoặc đã nộp ở thiết bị khác: phiên đóng lại, trang chuyển sang kết quả. */
const saveApi = {
  async saveResponse(attempt, question, answer) {
    try {
      await api.saveReadingAnswer(attempt, question, answer.choice, answer.flagged);
      return { status: 'saved' };
    } catch (error) {
      if (['HET_GIO', 'DA_NOP_BAI'].includes(error.code)) return { status: 'closed' };
      throw error;
    }
  },
  submitAttempt: (id) => api.submitReadingAttempt(id),
};

export class ReadingSession extends AttemptSession {
  constructor(attempt, options = {}) {
    const timed = attempt.seconds_left !== null;
    super({ id: attempt.id, items: listQuestions(attempt), ...(timed ? { server_now: new Date(0).toISOString(), expires_at: new Date(attempt.seconds_left * 1000).toISOString() } : {}) },
      { api: saveApi, ...options });
  }

  choose(item, choice) { this.answer(item, { ...item.answer, choice }); }

  toggleFlag(item) { this.answer(item, { ...item.answer, flagged: !item.answer.flagged }); }

  /** Còn câu chưa gửi được thì không nộp, để không mất câu trả lời. */
  async submit() {
    if (!(await this.flush()) && !this.closed) throw new ApiError('Còn câu chưa lưu được, em kiểm tra lại mạng', 0);
    if (!this.closed) await super.submit();
  }
}

/** Gom kết quả theo dạng câu, giữ thứ tự của danh sách dạng. */
export function summarizeSkills(attempt, skills) {
  const questions = attempt.sections.flatMap((section) => section.questions);
  return skills.map((skill) => {
    const list = questions.filter((question) => question.skill === skill.id);
    return { ...skill, total: list.length, correct: list.filter((question) => question.is_correct).length };
  }).filter((skill) => skill.total > 0);
}

/** Dạng có tỉ lệ đúng thấp nhất, chỉ xét dạng đủ dữ liệu và chưa đúng hết. */
export function weakestSkill(stats) {
  return stats.filter((item) => item.answered >= MIN_ANSWERS_FOR_STATS && item.correct < item.answered)
    .sort((a, b) => a.correct / a.answered - b.correct / b.answered)[0] ?? null;
}
