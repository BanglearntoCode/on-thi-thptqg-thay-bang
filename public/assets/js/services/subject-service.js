import { SUBJECT_STATUS } from '../config/subjects.js';
import { getCatalog } from '../repositories/learning-repository.js';
import { findSubjectByCode, listSubjects } from '../repositories/subject-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';

const STATUS_LABELS = Object.freeze({
  [SUBJECT_STATUS.COMING_SOON]: 'Đang cập nhật',
  [SUBJECT_STATUS.ACTIVE]: 'Đang mở',
});

export async function getVisibleSubjects() {
  const subjects = await listSubjects();
  return subjects.filter((subject) => subject.status !== SUBJECT_STATUS.HIDDEN);
}

/** Trả về null khi mã môn không có hoặc môn đang ẩn. */
export async function getSubject(code) {
  const subject = await findSubjectByCode(code);
  return subject && subject.status !== SUBJECT_STATUS.HIDDEN ? subject : null;
}

/** Môn có bộ đề đọc hiểu riêng. */
export async function getReadingSubject() {
  return (await getVisibleSubjects()).find((subject) => subject.readingExams) ?? null;
}

/** Khóa học của môn. Trang môn vẫn dùng được khi chưa có máy chủ hoặc máy chủ lỗi, nên lỗi ở đây không chặn trang. */
export async function getCourses(code) {
  if (!isConfigured) return [];
  try {
    return await getCatalog(code);
  } catch {
    return [];
  }
}

export function getStatusLabel(status) {
  return STATUS_LABELS[status] ?? 'Đang cập nhật';
}

export function getSubjectPath(code) {
  return `mon-hoc.html?mon=${encodeURIComponent(code)}`;
}

export function getExamTotals(examFormat) {
  return examFormat.parts.reduce(
    (total, item) => ({ questions: total.questions + item.count, points: total.points + item.points }),
    { questions: 0, points: 0 },
  );
}
