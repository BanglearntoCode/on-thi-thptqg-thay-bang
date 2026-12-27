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
export const resultPath = (id) => link('ket-qua.html', { luot: id });
export const loginPath = (returnTo) => link('dang-nhap.html', { ve: returnTo });
export const reviewPath = (code) => link('admin/cau-hoi.html', { ma: code });
export const adminExamPath = (code) => link('admin/bai.html', { ma: code });
export const readingListPath = 'de-anh.html';
export const readingAttemptPath = (id) => link('lam-de-anh.html', { luot: id });
export const readingResultPath = (id, question) => link('ket-qua-anh.html', { luot: id }) + (question ? `#${question}` : '');
export const readingPracticePath = (tab) => `luyen-tap-anh.html${tab ? `#${tab}` : ''}`;
export const adminReadingPath = (id, question) => link('admin/de-anh.html', { de: id }) + (question ? `#${question}` : '');
export const topicPracticePath = (course, topic) => link('luyen-chuyen-de.html', { khoa: course, chuyen_de: topic });
export const learningPath = 'hoc-tap.html';

/** Địa chỉ quay lại sau đăng nhập. Chỉ nhận trang trong website này, để không bị dẫn sang trang lạ. */
export function safeReturnPath(value, root) {
  try {
    const url = new URL(value || learningPath, root);
    return url.href.startsWith(root) ? url.href.slice(root.length) : learningPath;
  } catch {
    return learningPath;
  }
}
