/**
 * NGUỒN DUY NHẤT của các kỳ thi riêng (ngoài thi tốt nghiệp THPT) và phần thi của chúng.
 *
 * code     Mã kỳ thi và mã môn: cố định vĩnh viễn, dùng làm khóa trong database.
 * parts    Các phần thi theo đúng thứ tự làm bài. Mỗi phần là một môn riêng trong database.
 * milestones  Nhóm đợt thi trong config/exam-milestones.js.
 * minutes  Thời gian mỗi phần; questions là số câu.
 *
 * Trạng thái mở, ẩn không nằm ở đây: quản trị đổi trên web, lưu ở bảng public.programs.
 * Sửa xong chạy npm run seed:build.
 */
/** sheetName: tên ghi trên phiếu điểm ở trang kết quả. */
const part = (code, name, shortName, questions, minutes, color, icon, sheetName = name) => Object.freeze({ code, name, shortName, questions, minutes, color, icon, sheetName });

export const PROGRAMS = Object.freeze([
  Object.freeze({
    code: 'tsa',
    name: 'TSA',
    fullName: 'Đánh giá tư duy',
    organizer: 'Đại học Bách khoa Hà Nội',
    icon: 'tsa',
    color: '#B91C1C',
    milestones: 'tsa-thi',
    /** Đề của kỳ thi: các dạng câu, để vẽ phần hướng dẫn trước khi thi. */
    types: Object.freeze(['single_choice', 'multiple_choice', 'true_false_group', 'fill_blank', 'drag_drop']),
    parts: Object.freeze([
      part('tsa-toan', 'Tư duy Toán học', 'Toán', 40, 60, '#2563EB', 'toan'),
      part('tsa-doc-hieu', 'Tư duy Đọc hiểu', 'Đọc hiểu', 20, 30, '#B45309', 'topic'),
      part('tsa-khoa-hoc', 'Tư duy Khoa học, giải quyết vấn đề', 'Khoa học', 40, 60, '#0F766E', 'hoa-hoc', 'Tư duy Khoa học/Giải quyết vấn đề'),
    ]),
  }),
  Object.freeze({
    code: 'hsa',
    name: 'HSA',
    fullName: 'Đánh giá năng lực',
    organizer: 'Đại học Quốc gia Hà Nội',
    icon: 'hsa',
    color: '#15803D',
    milestones: 'hsa-thi',
    types: Object.freeze([]),
    parts: Object.freeze([]),
  }),
]);

export const programByCode = (code) => PROGRAMS.find((program) => program.code === code);
/** Phần thi theo mã môn, kèm kỳ thi của nó. */
export const programPart = (code) => {
  const program = PROGRAMS.find((item) => item.parts.some((entry) => entry.code === code));
  return program ? { program, part: program.parts.find((entry) => entry.code === code), slot: program.parts.findIndex((entry) => entry.code === code) + 1 } : null;
};
/** Mọi phần thi, dùng ở chỗ cần tên và màu như một môn học. */
export const PROGRAM_PARTS = Object.freeze(PROGRAMS.flatMap((program) => program.parts.map((entry) => Object.freeze({ ...entry, name: `${program.name}: ${entry.shortName}` }))));
