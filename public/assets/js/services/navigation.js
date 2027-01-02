/** Đường dẫn giữa các trang, tính từ thư mục gốc của website. */
const link = (page, params = {}) => {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''));
  return query.size > 0 ? `${page}?${query}` : page;
};

export const coursePath = (code, group) => link('khoa-hoc.html', { khoa: code, nhom: group });
export const modulePath = (code, tab) => link('chuyen-de.html', { ma: code }) + (tab ? `#${tab}` : '');
export const lessonPath = (code) => link('ly-thuyet.html', { ma: code });
export const examPath = (code) => link('lam-bai.html', { de: code });
export const attemptPath = (id) => link('lam-bai.html', { luot: id });
/** position: mở sẵn câu ở vị trí đó. */
export const resultPath = (id, position) => link('ket-qua.html', { luot: id }) + (position ? `#cau-${position}` : '');
export const loginPath = (returnTo) => link('dang-nhap.html', { ve: returnTo });
export const reviewPath = (code) => link('admin/cau-hoi.html', { ma: code });
export const adminExamPath = (code) => link('admin/bai.html', { ma: code });
export const readingListPath = (subject) => link('de-thi.html', { mon: subject });
/** Trang chỉ hiện đề miễn phí của môn. */
export const freeListPath = (subject) => link('de-thi.html', { mon: subject, mien_phi: 1 });
export const trialPath = (subject, track) => link('lam-thu.html', { mon: subject, dh: track });
/** Thách đấu: mở một link theo mã, hoặc trang tạo link với môn chọn sẵn. */
export const challengePath = ({ code, subject } = {}) => link('thach-dau.html', { ma: code, mon: subject });
/** Kiểm tra đầu vào: tổng kết, bài của một môn, hoặc lời giải của môn đó. */
export const entryPath = (subject, isReview) => link('dau-vao.html', { mon: subject, xem: isReview ? 1 : null });
export const readingAttemptPath = (id) => link('lam-de.html', { luot: id });
export const readingResultPath = (id, question) => link('ket-qua-de.html', { luot: id }) + (question ? `#${question}` : '');
export const readingPracticePath = (subject, tab) => link('luyen-tap.html', { mon: subject }) + (tab ? `#${tab}` : '');
export const topicListPath = (subject) => link('on-chuyen-de.html', { mon: subject });
export const topicPath = (id) => link('on-chuyen-de.html', { ma: id });
export const adminReadingPath = (id, question) => link('admin/de-thi.html', { de: id }) + (question ? `#${question}` : '');
export const adminBankPath = (subject, tab) => link('admin/de-thi.html', { mon: subject }) + (tab ? `#${tab}` : '');
export const adminKeysPath = (id) => link('admin/dap-an.html', { de: id });
/** Trang của một khóa: khóa ở bộ câu hỏi thpt_* có trang riêng theo loại khóa. */
export const courseHomePath = (course, subject) => (course.engine !== 'reading' ? coursePath(course.code) : course.kind === 'topic' ? topicListPath(subject) : readingListPath(subject));
export const topicPracticePath = (course, topic) => link('luyen-chuyen-de.html', { khoa: course, chuyen_de: topic });
/** Trang tin; có mã thì mở sẵn tin đó. */
export const newsPath = (id) => link('tin.html', { tin: id });
/** Buổi thi thử chung: quy tắc, vào phòng, kết quả. */
export const mockPath = (id) => link('thi-thu.html', { buoi: id });
/** Lộ trình từng tuần tới ngày thi. */
export const planPath = 'lo-trinh.html';
export const goalPath = 'hoc-tap.html#muc-tieu';
export const plansPath = 'goi-hoc.html';
/** Trang gói học với gói của một môn hoặc kỳ thi nằm đầu. */
export const plansFor = (subject) => link(plansPath, { mon: subject });
export const checkoutPath = (code) => link('thanh-toan.html', { don: code });
/** Mã nằm sau dấu #: trình duyệt không gửi phần này lên máy chủ web. */
export const payForPath = (token) => `tra-ho.html#${token}`;
export const termsPath = 'dieu-khoan.html';
export const orderListPath = 'hoc-tap.html#don-cua-toi';
/** Kỳ thi riêng (TSA, HSA): trang của một kỳ thi, phòng thi trọn bộ, kết quả trọn bộ. */
export const programPath = (code) => link('luyen-thi.html', { ky: code });
export const examSetPath = (code) => link('phong-thi.html', { de: code });
export const setAttemptPath = (id) => link('phong-thi.html', { luot: id });
export const setResultPath = (id, slot, position) => link('ket-qua-ky-thi.html', { luot: id }) + (slot ? `#phan-${slot}${position ? `-cau-${position}` : ''}` : '');
export const learningPath = 'hoc-tap.html';
export const notebookPath = (subject) => link('so-cau-sai.html', { mon: subject });

/** Địa chỉ quay lại sau đăng nhập. Chỉ nhận trang trong website này, để không bị dẫn sang trang lạ. */
export function safeReturnPath(value, root) {
  try {
    const url = new URL(value || learningPath, root);
    return url.href.startsWith(root) ? url.href.slice(root.length) : learningPath;
  } catch {
    return learningPath;
  }
}
