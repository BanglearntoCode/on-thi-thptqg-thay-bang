import { SUBJECT_STATUS } from '../config/subjects.js';
import { getCatalog, getPracticeOptions, getPracticeTopicCount, getStudyHome as fetchStudyHome } from '../repositories/learning-repository.js';
import { findSubjectByCode, listSubjects } from '../repositories/subject-repository.js';
import { ApiError, isConfigured } from '../repositories/supabase-client.js';
import { readyTopics, withPractice } from './practice-service.js';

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

/** Khóa học của môn. Lỗi tải được báo ra ngoài, để trang phân biệt với môn chưa có khóa. */
export const getCourses = async (code) => (isConfigured ? getCatalog(code) : []);

/** Hai lối vào của từng môn kèm trạng thái, do máy chủ quyết định. */
export const getStudyHome = async (code = null) => (isConfigured ? withPractice(await fetchStudyHome(code)) : []);

const counts = new Map();
/** Số chuyên đề đủ câu để luyện của một khóa. Mỗi lần mở trang chỉ hỏi máy chủ một lần cho mỗi khóa. */
export function countPracticeTopics(course) {
  if (!counts.has(course)) counts.set(course, getPracticeOptions(course).then((options) => readyTopics(options).length).catch((error) => { counts.delete(course); throw error; }));
  return counts.get(course);
}
/** Số chuyên đề của khóa, xem được khi chưa đăng nhập hoặc chưa có mã. Null khi môn luyện theo dạng bài, không chia chuyên đề. */
export async function countTopics(entries) {
  const entry = entries.find((item) => item.kind === 'topic' && item.state !== 'preparing');
  if (!entry || entry.style === 'skills') return null;
  return entry.style === 'practice' ? getPracticeTopicCount(entry.course) : entry.units;
}
export const isReady = (entries) => entries.some((entry) => entry.state !== 'preparing');

export function getSubjectPath(code) {
  return `mon/${encodeURIComponent(code)}.html`;
}

export function getExamTotals(examFormat) {
  return examFormat.parts.reduce(
    (total, item) => ({ questions: total.questions + item.count, points: total.points + item.points }),
    { questions: 0, points: 0 },
  );
}
