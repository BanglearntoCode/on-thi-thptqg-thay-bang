/** Luyện chuyên đề lấy câu từ khóa của môn: khóa nào luyện được, chuyên đề nào đủ câu. Không vẽ DOM. */

/** Chuyên đề có ít câu đã mở hơn mức này thì chưa cho luyện. */
const ENOUGH_QUESTIONS = 10;

/** Hàm kiểm tra chuyên đề code có nằm trong chuyên đề root không. topics: [{ code, parent }]. */
export function topicTree(topics) {
  const parents = new Map(topics.map((topic) => [topic.code, topic.parent]));
  const isInside = (code, root) => { for (let current = code; current; current = parents.get(current)) if (current === root) return true; return false; };
  return { parents, isInside };
}

/** Mã các chuyên đề gốc đủ câu để luyện. options: kết quả của practice_options. */
export function readyTopics({ topics, pool }) {
  const { isInside } = topicTree(topics);
  const countOf = (root) => pool.filter((row) => isInside(row.topic, root)).reduce((sum, row) => sum + row.count, 0);
  return topics.filter((topic) => !topic.parent && countOf(topic.code) >= ENOUGH_QUESTIONS).map((topic) => topic.code);
}

/**
 * Môn chưa mở khóa chuyên đề riêng thì lối "Chuyên đề" dùng trang luyện của khóa đề. Môn có khóa chuyên đề đang mở thì giữ nguyên.
 * Trang luyện cần quyền cả khóa: chỉ được giao vài đề lẻ thì vẫn cần mã học.
 */
export function withPractice(home) {
  const isOpen = (entry) => entry.state !== 'preparing';
  const added = home.filter((exam) => exam.kind === 'exam' && exam.engine === 'standard' && isOpen(exam) && !home.some((entry) => entry.subject === exam.subject && entry.kind === 'topic' && isOpen(entry)))
    .map((exam) => ({ subject: exam.subject, kind: 'topic', style: 'practice', course: exam.course, engine: exam.engine, units: null, granted: exam.granted, missing: 0, resume: null,
      state: exam.state === 'guest' ? 'guest' : exam.granted === exam.units ? 'open' : 'code' }));
  return [...home.filter((entry) => !(entry.kind === 'topic' && added.some((item) => item.subject === entry.subject))), ...added];
}
