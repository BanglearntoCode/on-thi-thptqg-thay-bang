/** Kỳ thi riêng (TSA, HSA). Mỗi hàm là một lệnh gọi máy chủ; quyền và giờ thi do máy chủ quyết định. */
import { rpc } from './supabase-client.js';

/** Khách gọi được. Kỳ thi đang ẩn chỉ có trong danh sách của quản trị viên. */
export const listPrograms = () => rpc('program_list');
/** Đề miễn phí của các kỳ thi đang mở: [{ program, subject, free }]. Khách gọi được. */
export const listProgramFree = () => rpc('program_free');
export const getProgram = (code) => rpc('program_home', { p_program: code });
export const startSet = (code, clientId, preview = false) => rpc('start_set', { p_set: code, p_client_id: clientId, p_preview: preview });
export const getSetState = (id) => rpc('set_state', { p_attempt: id });
/** exam: chỉ cần khi phần thi cho chọn một trong nhiều lĩnh vực. */
export const enterSetPart = (id, slot, exam = null) => rpc('enter_set_part', { p_attempt: id, p_slot: slot, p_exam: exam });
export const stopSet = (id) => rpc('stop_set', { p_attempt: id });
export const startPartPractice = (exam, clientId, preview = false) => rpc('start_part_practice', { p_exam: exam, p_client_id: clientId, p_preview: preview });
/** Xem lời giải một câu của lượt luyện tập; câu trả lời bị khóa từ lúc này. */
export const checkItem = (attempt, item) => rpc('check_item', { p_attempt: attempt, p_item: item });
export const saveActivity = (attempt, rows) => rpc('save_activity', { p_attempt: attempt, p_rows: rows });
export const getSetReview = (id) => rpc('program_review', { p_set: id });
export const getPartReview = (id) => rpc('program_review', { p_attempt: id });
export const startWeakPractice = (attempt, topic, clientId) => rpc('start_program_practice', { p_attempt: attempt, p_topic: topic, p_client_id: clientId });

// Quản trị
export const listAdminPrograms = () => rpc('admin_programs');
export const setProgramStatus = (code, status) => rpc('admin_set_program_status', { p_program: code, p_status: status });
export const setSetStatus = (code, status) => rpc('admin_set_exam_set_status', { p_set: code, p_status: status });
export const setFreeSet = (code, isFree) => rpc('admin_set_free_set', { p_set: code, p_free: isFree });
export const grantProgram = (code, { classId = null, studentId = null, expiresAt = null }) => rpc('admin_grant_program', { p_program: code, p_class: classId, p_student: studentId, p_expires_at: expiresAt });
