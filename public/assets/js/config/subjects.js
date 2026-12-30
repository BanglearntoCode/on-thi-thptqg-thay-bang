/**
 * NGUỒN DUY NHẤT của danh mục môn học.
 *
 * Mọi trang, menu, footer và công cụ đều đọc từ tệp này. Không viết lại tên
 * môn, mã môn, màu hay trạng thái ở nơi khác (npm run check sẽ báo lỗi).
 *
 * code        Mã môn: cố định vĩnh viễn, dùng làm khóa trong database và content/.
 * shortName   Tên gọn cho ô môn và nút nhỏ, chỉ khai khi name quá dài.
 * status      Một trong SUBJECT_STATUS.
 * isRequired  Môn thi bắt buộc, làm trước trong bài kiểm tra đầu vào.
 * tracks      Định hướng của môn, nếu có. Mã phải khớp cột track của private.trial_sets và private.free_exams.
 * examBank    Mã môn trong bộ câu hỏi thpt_* của database. Môn không có mục này chưa có đề ở bộ đó.
 * examFormat  Số câu và điểm tối đa mỗi phần của đề thi tốt nghiệp THPT,
 *             theo Quyết định 764/QĐ-BGDĐT (áp dụng từ kỳ thi năm 2025).
 */

export const SUBJECT_STATUS = Object.freeze({
  COMING_SOON: 'coming_soon',
  ACTIVE: 'active',
  HIDDEN: 'hidden',
});

const part = (type, count, points) => Object.freeze({ type, count, points });

const formatWithShortAnswer = Object.freeze({
  minutes: 50,
  parts: Object.freeze([
    part('single_choice', 18, 4.5),
    part('true_false_group', 4, 4),
    part('short_answer', 6, 1.5),
  ]),
});

const formatWithoutShortAnswer = Object.freeze({
  minutes: 50,
  parts: Object.freeze([part('single_choice', 24, 6), part('true_false_group', 4, 4)]),
});

export const SUBJECTS = Object.freeze(
  [
    {
      code: 'toan',
      name: 'Toán',
      icon: 'toan',
      examBank: 'toan',
      isRequired: true,
      color: '#2563EB',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Hàm số, mũ và logarit, nguyên hàm và tích phân, hình học không gian, xác suất và thống kê.',
      examFormat: {
        minutes: 90,
        parts: [part('single_choice', 12, 3), part('true_false_group', 4, 4), part('short_answer', 6, 3)],
      },
    },
    {
      code: 'vat-ly',
      name: 'Vật lý',
      icon: 'vat-ly',
      color: '#7C3AED',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Vật lý nhiệt, khí lý tưởng, từ trường và vật lý hạt nhân.',
      examFormat: formatWithShortAnswer,
    },
    {
      code: 'hoa-hoc',
      name: 'Hóa học',
      icon: 'hoa-hoc',
      color: '#0F766E',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Ester và lipid, carbohydrate, hợp chất chứa nitrogen, polymer, điện hóa và kim loại.',
      examFormat: formatWithShortAnswer,
    },
    {
      code: 'sinh-hoc',
      name: 'Sinh học',
      icon: 'sinh-hoc',
      color: '#15803D',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Di truyền học, tiến hóa, sinh thái học và môi trường.',
      examFormat: formatWithShortAnswer,
    },
    {
      code: 'lich-su',
      name: 'Lịch sử',
      icon: 'lich-su',
      color: '#B45309',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Lịch sử thế giới và Việt Nam, rèn kỹ năng đọc tư liệu và nhận định đúng sai.',
      examFormat: formatWithoutShortAnswer,
    },
    {
      code: 'dia-ly',
      name: 'Địa lý',
      icon: 'dia-ly',
      color: '#0369A1',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Địa lý tự nhiên, dân cư, các ngành kinh tế và các vùng của Việt Nam, đọc biểu đồ và số liệu.',
      examFormat: formatWithShortAnswer,
    },
    {
      code: 'tieng-anh',
      name: 'Tiếng Anh',
      icon: 'tieng-anh',
      examBank: 'anh',
      color: '#BE185D',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Đọc hiểu, điền từ vào đoạn văn, sắp xếp câu, từ vựng và ngữ pháp trong ngữ cảnh.',
      examFormat: { minutes: 50, parts: [part('single_choice', 40, 10)] },
    },
    {
      code: 'gdktpl',
      name: 'Giáo dục kinh tế và pháp luật',
      shortName: 'Kinh tế và pháp luật',
      icon: 'gdktpl',
      color: '#9F1239',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Kinh tế thị trường, tài chính cá nhân, kinh doanh, quyền và nghĩa vụ công dân, pháp luật Việt Nam và quốc tế.',
      examFormat: formatWithoutShortAnswer,
    },
    {
      code: 'tin-hoc',
      name: 'Tin học',
      icon: 'tin-hoc',
      tracks: [{ code: 'khoa-hoc-may-tinh', name: 'Khoa học máy tính' }, { code: 'tin-hoc-ung-dung', name: 'Tin học ứng dụng' }],
      color: '#4338CA',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Máy tính và mạng, thiết kế trang web, lập trình, cơ sở dữ liệu, trí tuệ nhân tạo.',
      examFormat: formatWithoutShortAnswer,
    },
    {
      code: 'cong-nghe',
      name: 'Công nghệ',
      icon: 'cong-nghe',
      tracks: [{ code: 'cong-nghiep', name: 'Công nghiệp' }, { code: 'nong-nghiep', name: 'Nông nghiệp' }],
      color: '#4D7C0F',
      status: SUBJECT_STATUS.COMING_SOON,
      description: 'Đề theo hai định hướng: Công nghiệp và Nông nghiệp.',
      examFormat: formatWithoutShortAnswer,
    },
  ].map((subject) => Object.freeze(subject)),
);
