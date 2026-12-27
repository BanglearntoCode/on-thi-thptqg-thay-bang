import { SUBJECT_STATUS } from '../config/subjects.js';
import { getCatalog } from '../repositories/learning-repository.js';
import { findSubjectByCode, listSubjects } from '../repositories/subject-repository.js';
import { ApiError, isConfigured } from '../repositories/supabase-client.js';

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

/** Các môn có đề ở bộ câu hỏi thpt_*. */
export async function getExamSubjects() {
  return (await getVisibleSubjects()).filter((subject) => subject.examBank);
}

/** Tìm theo mã môn trên địa chỉ trang. */
export async function getExamSubject(code) {
  const subject = (await getExamSubjects()).find((item) => item.code === code);
  if (!subject) throw new ApiError('Địa chỉ thiếu tên môn, hoặc môn này chưa có đề.', 404);
  return subject;
}

/** Tìm theo mã môn mà database trả về cùng bài làm hoặc đề. */
export async function getSubjectByBank(bank) {
  return (await getExamSubjects()).find((subject) => subject.examBank === bank);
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
