/** Môn của tôi: Toán, hai môn tự chọn, và môn đang được giao bài. Chưa chọn thì lấy môn đã học. Không vẽ DOM. */
import { EXAM_RULES } from '../config/exam-rules.js';
import { waitingTasks } from './next-step.js';

/** Trả về { mine, others }, giữ thứ tự của danh mục môn. */
export function splitSubjects(subjects, { choice, tasks = [], attempts = [], home = [], isStaff = false }) {
  const wanted = new Set(isStaff ? [] : choice ? [EXAM_RULES.first, ...choice.subjects, ...waitingTasks(tasks).map((task) => task.subject)]
    : [...tasks.map((task) => task.subject), ...attempts.map((attempt) => attempt.subject), ...home.filter((entry) => entry.granted > 0).map((entry) => entry.subject)]);
  const mine = subjects.filter((subject) => wanted.has(subject.code));
  return mine.length > 0 ? { mine, others: subjects.filter((subject) => !wanted.has(subject.code)) } : { mine: subjects, others: [] };
}

/** Điền sẵn hộp chọn môn cho học sinh cũ: hai môn đã làm nhiều bài nhất, ngoài môn bắt buộc. */
export function suggestChoice(attempts) {
  const counts = new Map();
  for (const { subject } of attempts) if (subject && subject !== EXAM_RULES.first) counts.set(subject, (counts.get(subject) ?? 0) + 1);
  const best = [...counts].toSorted((a, b) => b[1] - a[1]).slice(0, EXAM_RULES.electives).map(([code]) => code);
  return { block: null, subjects: Array.from({ length: EXAM_RULES.electives }, (_, i) => best[i] ?? ''), tracks: {} };
}

/** Môn vừa thêm mà chưa có kết quả đầu vào, và bài thử của môn đang mở. */
export const needsEntry = (before, plan, results) => plan.filter(({ subject }) => !before?.subjects.includes(subject) && subject !== EXAM_RULES.first && !results.has(subject));
