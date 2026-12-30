/** Quy định môn thi tốt nghiệp THPT. Bộ đổi quy chế thì chỉ sửa ở đây. Áp dụng: năm 2027. */
import { SUBJECTS } from './subjects.js';

export const EXAM_RULES = Object.freeze({
  year: 2027,
  /** Môn bắt buộc có trên website, làm trước trong bài đầu vào. */
  first: SUBJECTS.find((subject) => subject.isRequired).code,
  /** Môn bắt buộc chưa có trên website: chỉ hiện tên. */
  offline: Object.freeze({ 'ngu-van': 'Ngữ văn' }),
  electives: 2,
  /** Ngày thi đầu và ngày thi cuối. isOfficial: false thì mọi nơi ghi thêm "dự kiến". Theo Quyết định 2308/QĐ-BGDĐT ngày 06/8/2026. */
  examDay: Object.freeze({ date: '2027-06-11', end: '2027-06-12', isOfficial: false }),
});
