/** Tin tuyển sinh: tên loại, mức chắc chắn, kiểm tra trước khi lưu, nhắc việc. Không vẽ DOM. */

export const NEWS_KINDS = Object.freeze({ rules: 'Quy chế thi', admission: 'Tuyển sinh đại học', schedule: 'Lịch và hạn', format: 'Đề và cấu trúc' });
export const CERTAINTY = Object.freeze({ official: { label: 'Chính thức', badge: 'Chính thức', kind: 'active' }, draft: { label: 'Dự thảo, có thể còn thay đổi', badge: 'Dự thảo', kind: 'draft' }, press: { label: 'Báo đưa tin', kind: '' } });
export const NEWS_STATES = Object.freeze({ draft: 'Nháp', published: 'Đã đăng', withdrawn: 'Đã gỡ' });
export const NEWS_GAP_DAYS = 7;
export const PIN_CHECK_DAYS = 30;

/** Ngày theo giờ Việt Nam, dạng 2027-06-11. */
export const vietnamDay = (time = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(time);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export const showDay = (day) => day.split('-').reverse().join('/');

/** "Hôm nay", "Hôm qua", "N ngày trước"; quá 30 ngày thì ghi ngày tháng. */
export function newsAge(day, today = vietnamDay()) {
  const days = daysBetween(day, today);
  if (days === 0) return 'Hôm nay';
  if (days === 1) return 'Hôm qua';
  return days > 1 && days <= 30 ? `${days} ngày trước` : showDay(day);
}

/** Số ngày tới kỳ thi, null khi kỳ thi đã bắt đầu hoặc chưa đọc được ngày thi. */
export function examCountdown(examDay, now = Date.now()) {
  if (!examDay) return null;
  const { date, is_official: isOfficial } = examDay;
  const days = daysBetween(vietnamDay(now), date);
  const when = `${isOfficial ? 'ngày' : 'dự kiến'} ${showDay(date)}`;
  return days > 0 ? { days, when, text: `Còn ${days} ngày tới kỳ thi tốt nghiệp THPT, ${when}` } : null;
}

export const isSourceLink = (value) => { try { return new URL(value).protocol === 'https:' && /^https:\/\/[^\s<>"]+$/.test(value); } catch { return false; } };

/** Lỗi của bản tin đang soạn, hoặc null khi lưu được. Máy chủ kiểm tra lại. */
export function newsProblem(news, today = vietnamDay()) {
  if (news.title.trim().length < 5) return 'Bạn nhập tiêu đề';
  if (news.summary.trim().length < 20) return 'Bạn viết tóm tắt từ 2 đến 4 câu';
  if (news.impact.trim().length < 5) return 'Bạn viết một câu: học sinh cần làm gì';
  if (news.source_name.trim().length < 2) return 'Bạn nhập tên nguồn';
  if (!isSourceLink(news.source_url.trim())) return 'Liên kết nguồn phải bắt đầu bằng https://';
  if (!news.published_on || !news.checked_on) return 'Bạn chọn ngày công bố và ngày kiểm tra';
  if (news.published_on > today || news.checked_on > today) return 'Ngày công bố và ngày kiểm tra không được ở tương lai';
  return null;
}

/** Nhắc thầy: lâu chưa có tin mới, tin ghim lâu chưa kiểm tra lại. desk là kết quả admin_news. */
export function newsReminders({ today, last_posted: last, items }) {
  const gap = last ? daysBetween(vietnamDay(Date.parse(last)), today) : null;
  return [gap !== null && gap >= NEWS_GAP_DAYS ? `Đã ${gap} ngày chưa có tin mới.` : null,
    ...items.filter((item) => item.pinned && daysBetween(item.checked_on, today) > PIN_CHECK_DAYS).map((item) => `Tin ghim "${item.title}" đã ${daysBetween(item.checked_on, today)} ngày chưa kiểm tra lại nguồn.`)].filter(Boolean);
}
