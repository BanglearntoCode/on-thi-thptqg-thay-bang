/** Lệnh của quản trị. Máy chủ từ chối nếu người gọi không phải quản trị đã xác thực hai lớp. */
import { rpc } from './supabase-client.js';

export const getOverview = () => rpc('admin_overview');
export const getUsage = () => rpc('admin_usage');
export const getAdminModule = (code) => rpc('admin_module', { p_module: code });
export const getAdminExam = (code) => rpc('admin_exam', { p_exam: code });
export const updateExam = (code, { durationSeconds, maxAttempts, answerPolicy, scoring }) => rpc('admin_update_exam', {
  p_exam: code, p_duration_seconds: durationSeconds, p_max_attempts: maxAttempts, p_answer_policy: answerPolicy, p_scoring: scoring,
});
export const setExamStatus = (code, status, confirmed = false) => rpc('admin_set_exam_status', { p_exam: code, p_status: status, p_confirm_settings: confirmed });
export const releaseAnswers = (code) => rpc('admin_release_answers', { p_exam: code });
export const createSubset = (code) => rpc('admin_create_subset', { p_exam: code });
export const setLessonStatus = (code, status) => rpc('admin_set_lesson_status', { p_lesson: code, p_status: status });
export const setCourseStatus = (code, status) => rpc('admin_set_course_status', { p_course: code, p_status: status });

export const listQuestions = (filter) => rpc('admin_questions', {
  p_course: filter.course || null, p_module: filter.module || null, p_exam: filter.exam || null, p_type: filter.type || null,
  p_status: filter.status || null, p_key: filter.key || null, p_issue: filter.issue || null, p_search: filter.search ?? '',
  p_offset: filter.offset ?? 0, p_limit: filter.limit ?? 25, p_topic: filter.topic || null,
  p_difficulty: filter.difficulty ? Number(filter.difficulty) : null, p_sort: filter.sort || 'code',
});
export const getQuestion = (code) => rpc('admin_question', { p_question: code });
export const reviewQuestion = (code, status, note = null) => rpc('admin_review_question', { p_question: code, p_status: status, p_note: note });
export const resolveIssue = (id, note = null) => rpc('admin_resolve_issue', { p_issue: id, p_note: note });
export const saveAnswer = (code, answer, explanation, provenance) =>
  rpc('admin_save_answer', { p_question: code, p_answer: answer, p_explanation: explanation, p_provenance: provenance });
/** checked: các ý đúng sai đã đối chiếu. Câu đúng sai phải đủ mọi ý mới duyệt được. */
export const setAnswerStatus = (id, status, checked = null) => rpc('admin_set_answer_status', { p_proposal: id, p_status: status, p_checked: checked });
export const finishReview = (code, proposal, checked = null) => rpc('admin_finish_review', { p_question: code, p_proposal: proposal, p_checked: checked });
/** Duyệt mọi câu đủ điều kiện của đề. apply = false: chỉ cho biết sẽ duyệt câu nào. */
export const approveExam = (code, apply) => rpc('admin_approve_exam', { p_exam: code, p_apply: apply });
export const restoreVersion = (code, version) => rpc('admin_restore_version', { p_question: code, p_version: version });
export const editContext = (code, content) => rpc('admin_edit_context', { p_question: code, p_content: content });
export const confirmExamNote = (exam, text) => rpc('admin_confirm_exam_note', { p_exam: exam, p_text: text });
export const confirmRights = (exam) => rpc('admin_confirm_rights', { p_exam: exam });
export const setBlueprint = (exam, section, rows) => rpc('admin_set_blueprint', { p_exam: exam, p_section: section, p_rows: rows });
export const approveAnswers = (codes) => rpc('admin_approve_answers', { p_questions: codes });
export const importAnswers = (rows, provenance, apply) => rpc('admin_import_answers', { p_rows: rows, p_provenance: provenance, p_apply: apply });
export const editQuestion = (code, stem, parts) => rpc('admin_edit_question', { p_question: code, p_stem: stem, p_parts: parts });

export const listPeople = (search, offset) => rpc('admin_people', { p_search: search, p_offset: offset });
export const setPersonStatus = (id, status) => rpc('admin_set_person_status', { p_user: id, p_status: status });
export const setTeacher = (id, isTeacher) => rpc('admin_set_teacher', { p_user: id, p_is_teacher: isTeacher });
export const listClasses = () => rpc('admin_classes');
export const createClass = (name, year) => rpc('admin_create_class', { p_name: name, p_year: year });
export const createCodes = (classId, count, days) => rpc('admin_create_codes', { p_class: classId, p_count: count, p_days: days });
export const removeStudent = (classId, studentId) => rpc('admin_remove_student', { p_class: classId, p_student: studentId });
export const grantCourse = (course, { classId = null, studentId = null, expiresAt = null }) =>
  rpc('admin_grant_course', { p_course: course, p_class: classId, p_student: studentId, p_expires_at: expiresAt });
export const revokeAccess = (id) => rpc('admin_revoke_access', { p_rule: id });
export const assignTeacher = (classId, teacherId, subject) => rpc('admin_assign_teacher', { p_class: classId, p_teacher: teacherId, p_subject: subject });
export const removeTeacher = (id) => rpc('admin_remove_teacher', { p_assignment: id });

/** Quản lý học liệu. id là mã tài nguyên, mark là dấu nội dung lúc xem: nội dung đổi thì máy chủ bắt xem lại. */
export const listLibrary = ({ subject, kind, state, search, offset }) => rpc('admin_library', { p_subject: subject, p_kind: kind, p_state: state, p_search: search, p_offset: offset });
export const getLibraryReport = (subject) => rpc('admin_library_report', { p_subject: subject });
export const releaseUnits = (items, action, apply) => rpc('admin_release', { p_items: items, p_action: action, p_apply: apply });
export const getReplacements = (exam, question) => rpc('admin_replacement_options', { p_exam: exam, p_question: question });
export const replaceQuestion = (exam, row, apply) => rpc('admin_replace_question', { p_exam: exam, p_row: row, p_apply: apply });
export const undoReplacements = (exam, apply) => rpc('admin_undo_replacements', { p_exam: exam, p_apply: apply });

/** Đề miễn phí của từng môn. resource null: tắt. */
export const getFreeExams = () => rpc('admin_free_exams');
export const setFreeExam = (subject, resource, track = '') => rpc('admin_set_free_exam', { p_subject: subject, p_resource: resource, p_track: track });
/** Kho câu công khai của một môn và số lượt làm bài đầu vào theo ngày. */
export const getPublicPool = (subject) => rpc('admin_public_pool', { p_subject: subject });
export const setPublicQuestion = (subject, question, isPublic) => rpc('admin_set_public', { p_subject: subject, p_question: question, p_public: isPublic });
export const getEntryCounts = (days = 30) => rpc('admin_entry_counts', { p_days: days });
export const getTrialSet = (subject, track = '') => rpc('admin_trial_set', { p_subject: subject, p_track: track });
export const setTrialSet = (subject, questions, track = '') => rpc('admin_set_trial', { p_subject: subject, p_questions: questions, p_track: track });

/** Lượt làm, lộ trình và quyền theo từng chuyên đề hoặc đề. */
export const listAttemptCounts = ({ search, only, offset }) => rpc('admin_attempts', { p_search: search, p_only: only, p_offset: offset });
export const listAttemptsOf = (user, resource) => rpc('admin_attempt_list', { p_user: user, p_resource: resource });
export const correctAttempt = (id, reason, undo = false) => rpc('admin_correct_attempt', { p_attempt: id, p_reason: reason, p_undo: undo });
export const getLearningPath = (subject) => rpc('admin_learning_path', { p_subject: subject });
export const saveLearningPath = (subject, items) => rpc('admin_save_learning_path', { p_subject: subject, p_items: items });
export const activateLearningPath = (subject, version) => rpc('admin_activate_learning_path', { p_subject: subject, p_version: version });
export const grantResource = (resource, { classId = null, studentId = null, expiresAt = null }) =>
  rpc('admin_grant_resource', { p_resource: resource, p_class: classId, p_student: studentId, p_expires_at: expiresAt });
export const grantSubject = (subject, { classId = null, studentId = null, expiresAt = null }) =>
  rpc('admin_grant_subject', { p_subject: subject, p_class: classId, p_student: studentId, p_expires_at: expiresAt });

/** Danh sách lớp. changeMembers: job là mã công việc, gửi lại cùng mã không làm lần nữa; digest lấy từ lần xem trước. */
export const listMembers = (classId, search = '', offset = 0, limit = 25) => rpc('admin_class_members', { p_class: classId, p_search: search, p_offset: offset, p_limit: limit });
export const changeMembers = (rows, job, digest = null) => rpc('admin_change_members', { p_rows: rows, p_job: job, p_apply: digest !== null, p_expected: digest });
export const listTeachers = () => rpc('admin_teachers');
export const cancelWaiting = (id) => rpc('admin_cancel_waiting', { p_id: id });
export const getLeaveImpact = (classId, studentId) => rpc('admin_leave_impact', { p_class: classId, p_student: studentId });
export const getRevokeImpact = (id) => rpc('admin_revoke_impact', { p_rule: id });
export const getPerson = (id) => rpc('admin_person', { p_user: id });
export const setCanAssign = (id, on) => rpc('admin_set_can_assign', { p_assignment: id, p_on: on });
export const getClassHistory = ({ classId = null, userId = null }, offset = 0) => rpc('admin_class_history', { p_class: classId, p_user: userId, p_offset: offset });

/** Báo lỗi câu hỏi. */
export const listReports = ({ subject, state, kind, search, offset }) => rpc('admin_reports', { p_subject: subject || null, p_state: state, p_kind: kind || null, p_search: search, p_offset: offset });
export const getReportCase = (id) => rpc('admin_report_case', { p_id: id });
export const getReportImpact = (id) => rpc('admin_report_impact', { p_id: id });
export const updateReportCase = (id, mark, changes, note) => rpc('admin_update_report_case', { p_id: id, p_mark: mark, p_changes: changes, p_note: note });
export const getReportStats = () => rpc('admin_report_stats');

/** Số liệu quyết định; quyền sắp hết hạn và câu công khai bị thu hồi; câu nên soát trước. */
export const getMetrics = () => rpc('admin_metrics');
export const getAttention = () => rpc('admin_attention');
export const getSuspects = () => rpc('admin_suspects');
/** Link thách đấu của học sinh. Mở khóa thì số lần báo xấu về 0. */
export const getChallenges = () => rpc('admin_challenges');
export const lockChallenge = (code, isLocked) => rpc('admin_lock_challenge', { p_code: code, p_locked: isLocked });
/** Tin tuyển sinh. change: { status }, { pinned } hoặc { checked: true }. */
export const saveExamDay = ({ date, end, isOfficial, source }) => rpc('admin_set_exam_day', { p_date: date, p_end: end, p_official: isOfficial, p_source: source });
export const getNewsDesk = () => rpc('admin_news');
export const saveNews = (id, news) => rpc('admin_save_news', { p_id: id, p_news: news });
export const changeNews = (id, change) => rpc('admin_set_news', { p_id: id, p_change: change });

/** Sao lưu lên Google Drive. publicKey null: chỉ đổi mã truy cập. */
export const getBackupState = () => rpc('admin_backup_state');
export const changeBackupKey = (codeHash, publicKey = null) => rpc('admin_backup_key', { p_code_hash: codeHash, p_public_key: publicKey });
