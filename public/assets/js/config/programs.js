/**
 * NGUỒN DUY NHẤT của các kỳ thi riêng (ngoài thi tốt nghiệp THPT) và phần thi của chúng.
 *
 * code     Mã kỳ thi và mã môn: cố định vĩnh viễn, dùng làm khóa trong database.
 * parts    Các phần thi theo đúng thứ tự làm bài. Mỗi phần là một môn riêng trong database.
 * minutes  Thời gian mỗi phần; questions là số câu.
 *
 * Trạng thái mở, ẩn không nằm ở đây: quản trị đổi trên web, lưu ở bảng public.programs.
 * Sửa xong chạy npm run seed:build.
 */
const part = (code, name, shortName, questions, minutes, color) => Object.freeze({ code, name, shortName, questions, minutes, color });

export const PROGRAMS = Object.freeze([
  Object.freeze({
    code: 'tsa',
    name: 'TSA',
    fullName: 'Đánh giá tư duy',
    organizer: 'Đại học Bách khoa Hà Nội',
    parts: Object.freeze([
      part('tsa-toan', 'Tư duy Toán học', 'Toán', 40, 60, '#2563EB'),
      part('tsa-doc-hieu', 'Tư duy Đọc hiểu', 'Đọc hiểu', 20, 30, '#B45309'),
      part('tsa-khoa-hoc', 'Tư duy Khoa học, giải quyết vấn đề', 'Khoa học', 40, 60, '#0F766E'),
    ]),
  }),
  Object.freeze({
    code: 'hsa',
    name: 'HSA',
    fullName: 'Đánh giá năng lực',
    organizer: 'Đại học Quốc gia Hà Nội',
    parts: Object.freeze([]),
  }),
]);

export const programByCode = (code) => PROGRAMS.find((program) => program.code === code);
/** Phần thi theo mã môn, kèm kỳ thi của nó. */
export const programPart = (code) => {
  const program = PROGRAMS.find((item) => item.parts.some((entry) => entry.code === code));
  return program ? { program, part: program.parts.find((entry) => entry.code === code), slot: program.parts.findIndex((entry) => entry.code === code) + 1 } : null;
};
