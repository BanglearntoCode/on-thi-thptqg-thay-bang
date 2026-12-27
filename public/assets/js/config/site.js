/** Cấu hình chung của website. Không đặt secret ở đây: tệp này công khai với trình duyệt. */

export const SITE = Object.freeze({
  name: 'Ôn thi THPTQG cùng thầy Bằng',
  shortName: 'Thầy Bằng',
  tagline: 'Ôn thi THPTQG',
});

/** Menu chính. href tính từ thư mục gốc của website. */
export const NAVIGATION = Object.freeze([
  { label: 'Môn học', href: 'index.html#mon-hoc' },
  { label: 'Luyện tập', href: 'index.html#luyen-tap' },
  { label: 'Thi thử', href: 'index.html#thi-thu' },
]);

/** Tính năng dự kiến. Mọi mục đều đang xây dựng ở giai đoạn này. */
export const FEATURES = Object.freeze([
  { icon: 'topic', title: 'Luyện theo chuyên đề', text: 'Chọn đúng chương còn yếu, làm từng dạng câu và xem lời giải sau khi nộp.' },
  { icon: 'paper', title: 'Đề cố định và đề sinh tự động', text: 'Làm đề thầy soạn sẵn, hoặc tạo đề mới theo ma trận từ ngân hàng câu hỏi.' },
  { icon: 'notebook', title: 'Sổ tay câu sai', text: 'Câu làm sai được giữ lại để luyện lại cho đến khi làm đúng.' },
  { icon: 'progress', title: 'Theo dõi tiến độ', text: 'Biết mình đã học đến đâu và chuyên đề nào cần ôn thêm.' },
  { icon: 'assignment', title: 'Bài tập được giao', text: 'Thầy cô giao bài theo lớp, có hạn nộp và phản hồi cho từng học sinh.' },
  { icon: 'question', title: 'Đủ các dạng câu hỏi', text: 'Trắc nghiệm, đúng sai nhiều ý, trả lời ngắn, điền khuyết và đọc hiểu.' },
]);

/** Tên hiển thị của từng dạng câu. Khóa trùng với "type" trong schemas/question.schema.json. */
export const QUESTION_TYPE_LABELS = Object.freeze({
  single_choice: 'Trắc nghiệm một đáp án',
  true_false_group: 'Đúng sai nhiều ý',
  short_answer: 'Trả lời ngắn',
  numeric: 'Câu hỏi số',
  fill_blank: 'Điền khuyết',
});
