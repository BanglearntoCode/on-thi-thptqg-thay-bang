/** Quy tắc của đề ở bộ câu hỏi thpt_*: bắt đầu bài, đánh số câu, phiên làm bài. Không vẽ DOM. */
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
export const startPractice = (skill, count, { type = null, hasKey = false } = {}) =>
  startOnce(`${skill}:${count}:${type}:${hasKey}`, (clientId) => api.startSkillPractice(skill, count, clientId, { type, hasKey }));
export const startSet = (set) => startOnce(set, (clientId) => api.startTopicSet(set, clientId));

/** Câu đúng sai chọn chưa đủ bốn ý ghi dấu "-" ở ý còn trống. */
export const isPartial = (choice) => /^[TF-]{4}$/.test(choice ?? '') && choice.includes('-');
export const isAnswered = (choice) => Boolean(choice) && !isPartial(choice);

/** Câu trả lời ngắn: trả về số viết dấu phẩy, hoặc null khi không phải số. */
export function cleanNumber(text) {
  const value = text.replace(/\s/g, '').replace(/[−–]/g, '-').replace('.', ',');
  return /^-?\d{1,9}(,\d{1,9})?$/.test(value) ? value : null;
}

/** Câu trả lời hoặc đáp án dưới dạng thầy cô vẫn viết: B, ĐSSĐ, -4,41. */
export function describeChoice(choice) {
  if (!choice) return 'Bỏ trống';
  if (/^[TF-]{4}$/.test(choice)) return choice.replaceAll('T', 'Đ').replaceAll('F', 'S').replaceAll('-', '–');
  return choice.replace('.', ',');
}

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

  choose(item, choice, options) { this.answer(item, { ...item.answer, choice }, options); }

  toggleFlag(item) { this.answer(item, { ...item.answer, flagged: !item.answer.flagged }); }

  /** Còn câu chưa gửi được thì không nộp, để không mất câu trả lời. */
  async submit() {
    if (!(await this.flush()) && !this.closed) throw new ApiError('Còn câu chưa lưu được, bạn kiểm tra lại mạng', 0);
    if (!this.closed) await super.submit();
  }
}

/** Gom kết quả theo dạng câu hoặc chuyên đề, giữ thứ tự của danh sách. Câu còn chờ đáp án không tính. */
export function summarizeSkills(attempt, skills) {
  const questions = attempt.sections.flatMap((section) => section.questions);
  return skills.map((skill) => {
    const list = questions.filter((question) => question.skill === skill.id && !question.pending);
    return { ...skill, total: list.length, correct: list.filter((question) => question.is_correct).length };
  }).filter((skill) => skill.total > 0);
}

/** Dạng có tỉ lệ đúng thấp nhất, chỉ xét dạng đủ dữ liệu và chưa đúng hết. */
export function weakestSkill(stats) {
  return stats.filter((item) => item.answered >= MIN_ANSWERS_FOR_STATS && item.correct < item.answered)
    .sort((a, b) => a.correct / a.answered - b.correct / b.answered)[0] ?? null;
}

/** Đáp án giáo viên nhập: trả về dạng viết chuẩn, hoặc null khi sai dạng. */
export function checkKey(type, text) {
  const value = text.normalize('NFC').toUpperCase().replace(/\s/g, '');
  if (type === 'true_false') return /^[ĐDTSF]{4}$/.test(value) ? value.replace(/[DT]/g, 'Đ').replaceAll('F', 'S') : null;
  if (type === 'short_answer') return cleanNumber(value);
  return /^[A-D]$/.test(value) ? value : null;
}

const KEY_TOKEN = /^(\d{1,3})(?:\s*[.:)=]\s*|\s+|\s*-\s*(?=\p{L}))?((?:[ĐDTSF]\s*){4}(?!\p{L})|[A-D](?!\p{L})|[-−–]?\d+(?:[.,]\d+)?(?!\p{L}))[\s,;|]*/u;

/**
 * Đọc bảng đáp án dán vào, ví dụ "1A 2C 13ĐSSĐ 17:4,41".
 * Trả về { keys: { số câu: đáp án }, rest: phần không đọc được }.
 */
export function parseKeys(text) {
  const keys = {};
  let rest = text.normalize('NFC').toUpperCase().replace(/^\s*(CÂU)?\s*/, '');
  while (rest) {
    const [token, number, value] = KEY_TOKEN.exec(rest) ?? [];
    if (!token) break;
    keys[Number(number)] = value.replace(/\s/g, '');
    rest = rest.slice(token.length).replace(/^CÂU\s*/, '');
  }
  return { keys, rest };
}

/** Tên hình thức câu hỏi của môn thi ba phần. */
export const PART_NAMES = { single_choice: 'Trắc nghiệm', true_false: 'Đúng sai', short_answer: 'Trả lời ngắn' };

/** Trạng thái một câu sau khi nộp. */
export function resultOf(question) {
  if (question.pending) return 'wait';
  if (question.is_correct) return 'right';
  if (!question.choice) return 'blank';
  return question.points > 0 ? 'part' : 'wrong';
}

/** Điểm từng phần của đề thi. */
export const partScores = (attempt) => attempt.sections.map((section) => ({
  type: section.type,
  points: section.questions.reduce((sum, question) => sum + Number(question.points ?? 0), 0),
  max: section.questions.reduce((sum, question) => sum + Number(question.max_points), 0),
}));

/** Mã chuyên đề của một bộ luyện, ví dụ XX-CD01-S1#2 thuộc XX-CD01. */
export const topicOfSet = (set) => set.replace(/-S\d+#\d+$/, '');
