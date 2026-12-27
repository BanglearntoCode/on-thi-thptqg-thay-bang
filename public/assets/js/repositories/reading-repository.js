/** Đề đọc hiểu: mỗi hàm là một lệnh gọi máy chủ, máy chủ tự kiểm tra quyền. Lượt làm chưa nộp không bao giờ kèm đáp án. */
import { rpc } from './supabase-client.js';

export const listReadingExams = () => rpc('thpt_exam_list');
export const startReadingExam = (exam, clientId) => rpc('thpt_start_exam', { p_exam_id: exam, p_client_id: clientId });
export const listSkills = () => rpc('thpt_skill_list');
export const startSkillPractice = (skill, count, clientId) => rpc('thpt_start_practice', { p_skill: skill, p_count: count, p_client_id: clientId });
export const getReadingAttempt = (id) => rpc('thpt_get_attempt', { p_attempt_id: id });
export const saveReadingAnswer = (attempt, question, choice, flagged) =>
  rpc('thpt_save_answer', { p_attempt_id: attempt, p_question_id: question, p_choice: choice, p_flagged: flagged });
export const submitReadingAttempt = (id) => rpc('thpt_submit', { p_attempt_id: id });

export const getReadingHistory = () => rpc('thpt_history', { p_limit: 100 });
export const getReadingMistakes = () => rpc('thpt_mistakes', { p_limit: 200 });
export const getSkillStats = () => rpc('thpt_skill_stats');

/** Quản trị. Máy chủ từ chối nếu chưa xác thực hai lớp. */
export const getAdminReadingExam = (id) => rpc('thpt_admin_exam', { p_exam_id: id });
export const getAnswersToReview = () => rpc('thpt_admin_review_list');
export const getLinkedQuestions = (exam) => rpc('thpt_admin_links', { p_exam_id: exam });
export const setReadingAnswer = (question, correct, explanation = null) =>
  rpc('thpt_admin_set_answer', { p_question_id: question, p_correct: correct, p_explanation: explanation });
export const setReadingExamStatus = (id, status) => rpc('thpt_admin_set_status', { p_exam_id: id, p_status: status });
