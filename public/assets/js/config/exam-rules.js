/** Quy định môn thi tốt nghiệp THPT. Bộ đổi quy chế thì chỉ sửa ở đây. Áp dụng: năm 2027. Ngày thi do quản trị đặt ở mục Tin tuyển sinh, lưu trong database, đọc qua services/exam-day.js. */
import { SUBJECTS } from './subjects.js';

export const EXAM_RULES = Object.freeze({
  year: 2027,
  /** Môn bắt buộc có trên website, làm trước trong bài đầu vào. */
  first: SUBJECTS.find((subject) => subject.isRequired).code,
  /** Môn bắt buộc chưa có trên website: chỉ hiện tên. */
  offline: Object.freeze({ 'ngu-van': 'Ngữ văn' }),
  electives: 2,
});
