/** Buổi thi thử chung. Hai hàm đầu khách gọi được; máy chủ không trả tên đề, và chỉ trả điểm sau khi buổi thi đóng. */
import { rpc } from './supabase-client.js';

export const getNextMock = () => rpc('mock_next');
export const getMock = (id) => rpc('mock_view', { p_id: id });
/** Trả về { engine, id } của bài làm. Gọi lại thì nhận đúng bài cũ. */
export const joinMock = (id, clientId, nickname, isHidden) => rpc('mock_join', { p_id: id, p_client_id: clientId, p_nickname: nickname, p_hidden: isHidden });
/** Báo một lần rời màn hình. event giữ nguyên khi gửi lại. */
export const reportLeave = (id, event, seconds) => rpc('mock_leave', { p_id: id, p_event: event, p_seconds: seconds });
export const getMockResult = (id) => rpc('mock_result', { p_id: id });
export const hideInMock = (id, isHidden) => rpc('hide_in_mock', { p_id: id, p_hidden: isHidden });
export const remindMock = (id, on) => rpc('remind_mock', { p_id: id, p_on: on });

/** Quản trị. */
export const listMocks = () => rpc('admin_mocks');
export const listMockExams = (subject) => rpc('admin_mock_exams', { p_subject: subject });
export const saveMock = (id, mock) => rpc('admin_save_mock', { p_id: id, p_mock: mock });
export const cancelMock = (id) => rpc('admin_cancel_mock', { p_id: id });
export const getMockReport = (id) => rpc('admin_mock_report', { p_id: id });
export const restoreMockEntry = (id, student, on) => rpc('admin_restore_mock_entry', { p_id: id, p_student: student, p_on: on });
