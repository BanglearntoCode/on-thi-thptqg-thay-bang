/** Tính bảng kết quả của kỳ thi riêng từ program_review. Hàm thuần: không gọi mạng, không vẽ DOM. */
import { programByCode } from '../config/programs.js';
import { estimateTsa } from './tsa-score.js';

const FEW = 3; // dưới 3 câu thì chưa kết luận mạnh hay yếu
const HASTY = 15; // trả lời sai mà xem câu chưa tới 15 giây là quá nhanh
const SLOWEST = 5;
const UNFINISHED = 3; // bỏ trống liền từ 3 câu cuối phần mới coi là chưa kịp
export const LEVELS = { nhan_biet: 'Tư duy tái hiện', thong_hieu: 'Tư duy suy luận', van_dung: 'Tư duy bậc cao' };

const count = (items, test) => items.filter(test).length;
const isWrong = (item) => !item.correct && !item.blank;

/** Câu chưa tới lượt (dừng giữa bộ) cũng là bỏ trống, nên tổng lấy theo cấu trúc đề chứ không theo số câu đã giao. */
function tally(items, questions = items.length) {
  const correct = count(items, (item) => item.correct);
  const wrong = count(items, isWrong);
  return { questions, correct, wrong, blank: questions - correct - wrong };
}

/** pick(câu) trả về danh sách { code, title }. Yếu nhất đứng trước, nhóm dưới 3 câu đứng cuối. */
function groupBy(items, pick) {
  const groups = new Map();
  for (const item of items) for (const { code, title } of pick(item)) {
    if (!groups.has(code)) groups.set(code, { code, title, subject: item.subject, attempt: item.attempt, items: [] });
    groups.get(code).items.push(item);
  }
  return [...groups.values()].map(({ items: list, ...group }) => ({ ...group, ...tally(list), few: list.length < FEW }))
    .sort((a, b) => a.few - b.few || a.correct / a.questions - b.correct / b.questions || b.questions - a.questions || a.title.localeCompare(b.title, 'vi'));
}

function trailingBlanks(items) {
  let last = items.length;
  while (last > 0 && items[last - 1].blank) last -= 1;
  return items.length - last;
}

/** review: kết quả program_review đã mở đáp án. */
export function programStats(review) {
  const parts = review.plan.map((plan) => {
    const part = review.parts.find((entry) => (entry.slot ?? 1) === plan.slot);
    // Phần cho chọn lĩnh vực: môn thật là môn của đề đã làm.
    const subject = part?.subject ?? plan.subject;
    const items = (part?.items ?? []).map((item) => ({ ...item, slot: plan.slot, subject, attempt: part.attempt }));
    const unfinished = trailingBlanks(items);
    return { slot: plan.slot, subject, attempt: part?.attempt ?? null, items, ...tally(items, Number(part?.questions ?? plan.questions)),
      seconds: part?.seconds ?? null, limit: part?.seconds_limit ?? null, timedOut: part?.status === 'expired', isSkipped: !part,
      canPractice: Boolean(part?.can_practice), unfinished: part && unfinished >= UNFINISHED && unfinished < items.length ? unfinished : 0 };
  });
  const items = parts.flatMap((part) => part.items);
  const sum = (key) => parts.reduce((total, part) => total + part[key], 0);
  const timed = items.filter((item) => item.seconds !== null && item.seconds !== undefined);
  return {
    parts, items, total: { questions: sum('questions'), correct: sum('correct'), wrong: sum('wrong'), blank: sum('blank') },
    missedOne: items.filter((item) => item.missed_one),
    topics: groupBy(items, (item) => (item.topic ? [item.topic] : [])),
    skills: groupBy(items, (item) => item.skills),
    levels: Object.entries(LEVELS).map(([code, title]) => ({ code, title, ...tally(items.filter((item) => item.level === code)) })).filter((level) => level.questions > 0),
    slowest: timed.filter((item) => item.seconds > 0).toSorted((a, b) => b.seconds - a.seconds).slice(0, SLOWEST),
    hasty: timed.filter((item) => isWrong(item) && item.seconds < HASTY),
  };
}

/** Phần thi để luyện tiếp: tỉ lệ đúng thấp nhất trong các phần còn luyện được, kèm chủ đề yếu nhất của phần đó. null khi không có. */
export function weakest(stats) {
  const open = stats.parts.filter((part) => part.canPractice && part.items.length > 0 && part.correct < part.items.length)
    .toSorted((a, b) => a.correct / a.questions - b.correct / b.questions || a.slot - b.slot);
  for (const part of open) {
    const topics = stats.topics.filter((topic) => topic.subject === part.subject && topic.correct < topic.questions);
    if (topics.length > 0) return { part, topic: topics[0] };
  }
  return null;
}

/** Điểm TSA ước tính từ số câu đúng của ba phần [{ slot, correct, questions }]. null khi thiếu phần hoặc đề không đủ 40, 20, 40 câu như đề thật. */
export function estimateParts(parts) {
  const counts = programByCode('tsa').parts.map((plan, index) => {
    const part = parts.find((item) => item.slot === index + 1);
    return part && Number(part.questions) === plan.questions ? Number(part.correct) : null;
  });
  const [math, reading, science] = counts;
  return estimateTsa({ math, reading, science });
}

/** Lượt trọn bộ dừng trước khi xong phần cuối. */
export const isStopped = (review, stats) => review.kind === 'set' && (review.status === 'abandoned' || stats.parts.some((part) => part.isSkipped));

/** Chỉ ước tính cho lượt trọn bộ TSA đã kết thúc; phần chưa làm tính 0 câu đúng như thi thật. Làm riêng từng phần, luyện tập hay kỳ thi khác thì null. */
export const estimateReview = (review, stats) => (review.program === 'tsa' && review.kind === 'set' && review.status !== 'in_progress' ? estimateParts(stats.parts) : null);

/** Điểm ước tính của từng lượt trọn bộ, cũ trước. Lượt thiếu phần thì không có điểm. */
export function estimateRows(review) {
  if (review.program !== 'tsa') return [];
  return review.history.map((entry) => ({ id: entry.id, title: entry.title, score: estimateParts(entry.parts ?? []) })).filter((row) => row.score !== null);
}

/** Số câu đúng từng phần qua các lần thi, cũ trước. Dưới hai lần thì chưa có gì để so. */
export function progressRows(review) {
  if (review.history.length < 2) return [];
  return review.plan.map((plan) => ({ slot: plan.slot, subject: plan.subject, rows: review.history.map((entry) => {
    const part = (entry.parts ?? []).find((item) => item.slot === plan.slot);
    return { id: entry.id, title: entry.title, at: entry.submitted_at, correct: Number(part?.correct ?? 0), questions: Number(part?.questions ?? plan.questions) };
  }) }));
}
