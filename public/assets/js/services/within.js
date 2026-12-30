/** Đợi promise tối đa ms mili giây, quá thì dùng fallback. Để một yêu cầu treo không giữ cả trang ở trạng thái đang tải. */
export const SLOW_MS = 6000;
export const within = (promise, fallback, ms = SLOW_MS) => {
  let timer;
  return Promise.race([promise, new Promise((resolve) => { timer = setTimeout(resolve, ms, fallback); })]).finally(() => clearTimeout(timer));
};
