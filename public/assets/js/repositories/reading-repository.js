/** Bộ câu hỏi thpt_* (đề và chuyên đề): mỗi hàm là một lệnh gọi máy chủ, máy chủ tự kiểm tra quyền. Lượt làm chưa nộp không bao giờ kèm đáp án. */
import { rpc } from './supabase-client.js';

export const listReadingExams = (subject) => rpc('thpt_exam_list', { p_subject: subject });
export const startReadingExam = (exam, clientId) => rpc('thpt_start_exam', { p_exam_id: exam, p_client_id: clientId });
export const listSkills = (subject) => rpc('thpt_skill_list', { p_subject: subject });
export const startSkillPractice = (skill, count, clientId, { type = null, hasKey = false } = {}) =>
  rpc('thpt_start_practice', { p_skill: skill, p_count: count, p_client_id: clientId, p_type: type, p_has_key: hasKey });
export const listTopics = (subject) => rpc('thpt_topic_list', { p_subject: subject });
export const getTopic = (id) => rpc('thpt_topic', { p_topic_id: id });
export const markTopicLesson = (id) => rpc('thpt_mark_lesson', { p_lesson_id: id });
export const startTopicSet = (set, clientId) => rpc('thpt_start_set', { p_set_key: set, p_client_id: clientId });
export const getReadingAttempt = (id) => rpc('thpt_get_attempt', { p_attempt_id: id });
export const saveReadingAnswer = (attempt, question, choice, flagged) =>
  rpc('thpt_save_answer', { p_attempt_id: attempt, p_question_id: question, p_choice: choice, p_flagged: flagged });
export const submitReadingAttempt = (id) => rpc('thpt_submit', { p_attempt_id: id });

export const getReadingHistory = (subject) => rpc('thpt_history', { p_limit: 100, p_subject: subject });
export const getReadingMistakes = (subject) => rpc('thpt_mistakes', { p_limit: 200, p_subject: subject });
export const getSkillStats = (subject) => rpc('thpt_skill_stats', { p_subject: subject });

/** Quản trị. Máy chủ từ chối nếu chưa xác thực hai lớp. */
export const getAdminReadingExam = (id) => rpc('thpt_admin_exam', { p_exam_id: id });
export const getAnswersToReview = () => rpc('thpt_admin_review_list');
export const getLinkedQuestions = (exam) => rpc('thpt_admin_links', { p_exam_id: exam });
export const setReadingAnswer = (question, correct, explanation = null) =>
  rpc('thpt_admin_set_answer', { p_question_id: question, p_correct: correct, p_explanation: explanation });
export const getKeyProgress = (subject) => rpc('thpt_admin_key_progress', { p_subject: subject });
export const importKeys = (exam, keys) => rpc('thpt_admin_import_keys', { p_exam_id: exam, p_keys: keys });
export const approveExamKeys = (exam) => rpc('thpt_admin_approve_exam', { p_exam_id: exam });
export const setReadingExamStatus = (id, status) => rpc('thpt_admin_set_status', { p_exam_id: id, p_status: status });
/** Sửa nội dung một câu dạng chữ. mark: dấu nội dung lúc mở ô sửa. */
export const getTextQuestion = (id) => rpc('thpt_admin_question', { p_question_id: id });
export const saveTextQuestion = (id, blocks, options, mark) => rpc('thpt_admin_save_question', { p_question_id: id, p_blocks: blocks, p_options: options, p_mark: mark });
export const restoreTextQuestion = (id, history, mark) => rpc('thpt_admin_restore_question', { p_question_id: id, p_history: history, p_mark: mark });
