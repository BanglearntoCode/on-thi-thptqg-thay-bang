/** Dữ liệu học tập. Mỗi hàm là một lệnh gọi máy chủ; máy chủ tự kiểm tra quyền. */
import { rpc } from './supabase-client.js';

export const getCatalog = (subject) => rpc('course_catalog', { p_subject: subject });
/** Trang chủ và trang môn: khách cũng gọi được. */
export const getStudyHome = (subject) => rpc('study_home', { p_subject: subject });
/** Quyền, số lượt còn lại, bài dở của từng chuyên đề hoặc đề. */
export const getAccess = (resources) => rpc('study_access', { p_resources: resources });
export const getCourse = (code) => rpc('course_outline', { p_course: code });
export const getModule = (code) => rpc('module_detail', { p_module: code });
export const listExams = ({ module, search = '', progress = 'all', offset = 0, limit = 20 }) =>
  rpc('list_exams', { p_module: module, p_search: search, p_progress: progress, p_offset: offset, p_limit: limit });
export const getLesson = (code) => rpc('lesson_detail', { p_lesson: code });
export const markLesson = (code, done) => rpc('mark_lesson', { p_lesson: code, p_done: done });

export const getExam = (code) => rpc('exam_intro', { p_exam: code });
export const startAttempt = (exam, clientId, preview = false) => rpc('start_attempt', { p_exam: exam, p_client_id: clientId, p_preview: preview });
/** Câu sai còn phải luyện, gom theo chuyên đề được tính lượt. */
export const listMistakeTopics = (subject) => rpc('mistake_topics', { p_subject: subject });
export const startMistakePractice = (subject, clientId, topic) => rpc('start_mistake_practice', { p_subject: subject, p_client_id: clientId, p_topic: topic });
export const getPracticeOptions = (course) => rpc('practice_options', { p_course: course });
export const startPractice = (course, clientId, filter, { seed = null, preview = false } = {}) =>
  rpc('start_practice', { p_course: course, p_client_id: clientId, p_filter: filter, p_seed: seed, p_preview: preview });
export const getMySkills = (subject) => rpc('my_skills', { p_subject: subject });
export const getAttempt = (id) => rpc('attempt_content', { p_attempt: id });
export const saveResponse = (attempt, item, answer, revision) =>
  rpc('save_response', { p_attempt: attempt, p_item: item, p_answer: answer, p_revision: revision });
export const submitAttempt = (id) => rpc('submit_attempt', { p_attempt: id });
export const getResult = (id) => rpc('attempt_result', { p_attempt: id });

export const getMyLearning = () => rpc('my_learning');
const statFilters = ({ subject = null, from = null, to = null, topic = null }) => ({ p_subject: subject, p_from: from, p_to: to, p_topic: topic });
export const getStudyStats = (filters) => rpc('study_stats', statFilters(filters));
export const getStudyHistory = (filters, offset = 0) => rpc('study_history', { ...statFilters(filters), p_offset: offset });
export const redeemCode = (code) => rpc('redeem_code', { p_code: code });

export const listTeacherClasses = () => rpc('teacher_classes');
export const getClassReport = (id) => rpc('class_report', { p_class: id });
