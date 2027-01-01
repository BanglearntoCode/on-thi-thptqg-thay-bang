/** Dữ liệu học tập. Mỗi hàm là một lệnh gọi máy chủ; máy chủ tự kiểm tra quyền. */
import { rpc } from './supabase-client.js';

export const getCatalog = (subject) => rpc('course_catalog', { p_subject: subject });
/** Trang chủ và trang môn: khách cũng gọi được. */
/** Tin tuyển sinh đã đăng, mỗi lần 10 tin. Khách gọi được. */
export const listNews = ({ kind = null, old = false, offset = 0 } = {}) => rpc('news_list', { p_kind: kind, p_old: old, p_offset: offset });
/** Ngày thi tốt nghiệp. Khách gọi được. */
export const getExamDay = () => rpc('exam_day');
/** Lộ trình từng tuần của học sinh. week là thứ Hai của tuần, để trống thì trả chuyên đề về chỗ cũ. */
export const getStudyPlan = () => rpc('study_plan');
export const movePlanTopic = (topic, week = null) => rpc('move_plan_topic', { p_topic: topic, p_week: week });
export const getStudyHome = (subject) => rpc('study_home', { p_subject: subject });
/** Bài thử và đề miễn phí của từng môn. Khách gọi được cả ba hàm; đáp án chỉ có trong kết quả sau khi nộp. */
export const getTrialHome = () => rpc('trial_home');
export const getTrial = (subject, track = null) => rpc('trial_content', { p_subject: subject, p_track: track });
export const submitTrial = (subject, answers, track = null) => rpc('trial_submit', { p_subject: subject, p_answers: answers, p_track: track });
/** Đếm một lượt bắt đầu hoặc nộp, không gắn với ai. Lỗi thì bỏ qua. */
export const countTrial = (subject, event) => rpc('trial_count', { p_subject: subject, p_event: event }).catch(() => {});
/** Đếm lượt bài đầu vào theo môn thứ mấy, không gắn với ai. */
export const countEntryStep = (step, event) => rpc('entry_step', { p_step: step, p_event: event }).catch(() => {});
export const saveSignupSource = (source) => rpc('save_signup_source', { p_source: source });
export const getEntryState = () => rpc('entry_state');
export const saveEntryResults = (results) => rpc('entry_save', { p_results: results });
export const saveStudyChoice = ({ subjects, block = null, tracks = {} }, keep = false) => rpc('save_study_choice', { p_subjects: subjects, p_block: block, p_tracks: tracks, p_keep: keep });
export const saveStudyGoals = (goals, minutes) => rpc('save_study_goals', { p_goals: goals, p_minutes: minutes });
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
/** Sổ câu sai chung cho mọi môn. state: open, wrong, partial, blank, fixed, pinned, all, due, soon, solid. */
export const getNotebook = ({ subject, topic = null, skill = null, state = 'open', days = null }, offset = 0) =>
  rpc('notebook', { p_subject: subject, p_topic: topic, p_skill: skill, p_state: state, p_days: days, p_offset: offset });
/** Nhiệm vụ hôm nay. Máy chủ chọn câu và giữ nguyên bộ câu cả ngày. */
export const getMission = () => rpc('mission_today');
export const switchMission = (subject) => rpc('switch_mission', { p_subject: subject });
export const startMission = (clientId) => rpc('start_mission', { p_client_id: clientId });
export const getTopicMap = (subject) => rpc('topic_map', { p_subject: subject });
/** reason: method, slip, misread, time; null để bỏ. */
export const setMistakeReason = (attempt, position, reason) => rpc('set_mistake_reason', { p_attempt: attempt, p_position: position, p_reason: reason });
export const startDuePractice = (subject, clientId) => rpc('start_due_practice', { p_subject: subject, p_client_id: clientId });
/** Trả về { engine, id }. */
export const startNotebookPractice = (subject, topic, count, clientId, withFixed) =>
  rpc('start_notebook_practice', { p_subject: subject, p_topic: topic, p_count: count, p_client_id: clientId, p_fixed: withFixed });
export const getResultReview = (attempt) => rpc('result_review', { p_attempt: attempt });
export const startResultPractice = (attempt, clientId) => rpc('start_result_practice', { p_attempt: attempt, p_client_id: clientId });
export const pinQuestion = (attempt, position, on) => rpc('pin_question', { p_attempt: attempt, p_position: position, p_on: on });
export const getPinnedPositions = (attempt) => rpc('pinned_positions', { p_attempt: attempt });
export const getPracticeOptions = (course) => rpc('practice_options', { p_course: course });
/** Số chuyên đề đủ câu để luyện. Khách gọi được. */
export const getPracticeTopicCount = (course) => rpc('practice_topic_count', { p_course: course });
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
/** Nhịp học, mỗi phút một lần khi đang học. Máy chủ tự tính thời gian. */
export const sendStudyBeat = () => rpc('study_beat');
/** Lời chúc mừng streak, null khi không có hoặc máy khác đã nhận. */
export const claimStreak = () => rpc('claim_streak');
export const getStudyCalendar = () => rpc('study_calendar');
export const getStudyDay = (day) => rpc('study_day', { p_day: day });
export const getStudyWeeks = () => rpc('study_weeks');
export const redeemCode = (code) => rpc('redeem_code', { p_code: code });

export const listTeacherClasses = () => rpc('teacher_classes');
export const getClassBoard = (id, subject, { from = null, to = null } = {}) => rpc('class_board', { p_class: id, p_subject: subject, p_from: from, p_to: to });
export const getClassStats = (id, subject, { from = null, to = null } = {}) => rpc('class_stats', { p_class: id, p_subject: subject, p_from: from, p_to: to });

/** Bài giao. Máy chủ quyết định còn nhận lượt mới hay không; bài giao không cấp quyền và không thêm lượt. */
export const listClassTasks = (id, subject) => rpc('class_tasks', { p_class: id, p_subject: subject });
/** Em lâu chưa làm bài, em có điểm giảm qua ba đề, dạng cả lớp hay sai. */
export const getClassFocus = (id, subject) => rpc('class_focus', { p_class: id, p_subject: subject });
export const getTaskChoices = (id, subject) => rpc('task_choices', { p_class: id, p_subject: subject });
export const getTaskReadiness = (id, resource) => rpc('task_readiness', { p_class: id, p_resource: resource });
export const saveTask = ({ id, classId, resource, opensAt, dueAt, late, note }) =>
  rpc('save_task', { p_id: id, p_class: classId, p_resource: resource, p_opens_at: opensAt, p_due_at: dueAt, p_late: late, p_note: note });
export const setTaskStatus = (id, status) => rpc('set_task_status', { p_id: id, p_status: status });
export const getMyTasks = () => rpc('my_tasks');
/** Trả về { engine, id } của lượt làm, hoặc { resource_id } khi là chuyên đề. */
export const startTask = (id, clientId) => rpc('start_task', { p_id: id, p_client_id: clientId });

/** Báo lỗi câu hỏi. Gửi lại cùng clientId không tạo báo cáo thứ hai. */
export const reportQuestion = ({ attempt, position, kind, part, note, clientId }) => rpc('report_question', { p_attempt: attempt, p_position: position, p_kind: kind, p_client_id: clientId, p_part: part, p_note: note });
export const getMyReports = (attempt = null) => rpc('my_reports', { p_attempt: attempt });
