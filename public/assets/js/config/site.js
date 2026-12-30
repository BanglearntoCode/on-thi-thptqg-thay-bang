/** Cấu hình chung của website. Không đặt secret ở đây: tệp này công khai với trình duyệt. */

/** Tên thầy: nơi khai báo duy nhất. Tên website và mọi lời nhắn trên giao diện lấy từ đây. */
const TEACHER = 'Trần Bằng';

/** Đổi name, shortName hoặc url xong thì chạy npm run brand để ghi vào các trang HTML. */
export const SITE = Object.freeze({
  name: `Ôn thi THPTQG cùng thầy ${TEACHER}`,
  /** Tên dưới biểu tượng trên màn hình chính của điện thoại. */
  shortName: `Thầy ${TEACHER}`,
  teacher: `thầy ${TEACHER}`,
  /** Địa chỉ chính thức, dùng cho sitemap, ảnh xem trước khi gửi link và nút Chia sẻ. Đổi tên miền: xem docs/TEN-MIEN.md. */
  url: 'https://on-thi-thptqg-thay-bang.pages.dev/',
  /** Tên tệp xác minh Google Search Console, ví dụ google1234567890abcdef.html. Để trống thì chưa có. */
  googleFile: '',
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
  { label: 'Tin tuyển sinh', href: 'tin.html' },
  { label: 'Gói học', href: 'goi-hoc.html' },
]);

/** Trang phụ, chỉ có ở chân trang. */
export const FOOTER_LINKS = Object.freeze([
  { label: 'Cấu trúc đề thi', href: 'cau-truc-de.html' },
  { label: 'Quyền riêng tư', href: 'quyen-rieng-tu.html' },
]);

/** Tên hiển thị của từng dạng câu. Khóa trùng với "type" trong schemas/question.schema.json. */
export const QUESTION_TYPE_LABELS = Object.freeze({
  single_choice: 'Trắc nghiệm một đáp án',
  true_false_group: 'Đúng sai nhiều ý',
  short_answer: 'Trả lời ngắn',
  numeric: 'Câu hỏi số',
  fill_blank: 'Điền vào ô trống',
  multiple_choice: 'Nhiều đáp án',
  drag_drop: 'Kéo thả',
});
