/** Cấu hình chung của website. Không đặt secret ở đây: tệp này công khai với trình duyệt. */

export const SITE = Object.freeze({
  name: 'Ôn thi THPTQG cùng thầy Bằng',
  shortName: 'Thầy Bằng',
  tagline: 'Ôn thi THPTQG',
  /** Nơi học sinh hỏi mã học. Để trống href thì không hiện liên kết. */
  contacts: Object.freeze([
    { label: 'Zalo', detail: '0966 402 807', href: 'https://zalo.me/0966402807' },
    { label: 'Facebook', detail: '', href: 'https://www.facebook.com/ntphuong.16.10.2005' },
  ]),
  /** Nhóm Zalo cộng đồng, chỉ nhận https://zalo.me/. Để trống thì mọi nơi đều ẩn. Đổi xong chạy npm run qr để tạo lại mã QR. */
  group: Object.freeze({ name: '', href: '' }),
});

/** Menu chính. href tính từ thư mục gốc của website. */
export const NAVIGATION = Object.freeze([
  { label: 'Môn học', href: 'index.html#mon-hoc' },
  { label: 'Cấu trúc đề thi', href: 'index.html#thi-thu' },
  { label: 'Gói học', href: 'goi-hoc.html' },
]);

/** Tên hiển thị của từng dạng câu. Khóa trùng với "type" trong schemas/question.schema.json. */
export const QUESTION_TYPE_LABELS = Object.freeze({
  single_choice: 'Trắc nghiệm một đáp án',
  true_false_group: 'Đúng sai nhiều ý',
  short_answer: 'Trả lời ngắn',
  numeric: 'Câu hỏi số',
  fill_blank: 'Điền khuyết',
});
