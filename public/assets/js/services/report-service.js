/** Chữ và quy tắc hiển thị của phần báo lỗi câu hỏi. Quyền, gộp hồ sơ và trạng thái do máy chủ quyết định. */

export const KINDS = [['missing_data', 'Thiếu dữ kiện'], ['formula', 'Công thức'], ['figure', 'Hình ảnh'], ['option', 'Phương án hoặc ý'], ['answer', 'Đáp án'], ['solution', 'Lời giải'], ['other', 'Khác']];
export const KIND_LABELS = Object.fromEntries(KINDS);
const AFTER_SUBMIT = new Set(['answer', 'solution']);
/** Đang thi thì chưa thấy đáp án và lời giải, nên không nêu hai loại này. */
export const kindsFor = (doing) => KINDS.filter(([kind]) => !doing || !AFTER_SUBMIT.has(kind));

/** Điều học sinh được biết về báo lỗi của mình. */
export const STUDENT_STATES = {
  received: { label: 'Đã nhận', kind: '' }, checking: { label: 'Đang kiểm tra', kind: 'doing' }, need_info: { label: 'Cần bạn bổ sung', kind: 'locked' },
  fixed: { label: 'Đã sửa', kind: 'active' }, rejected: { label: 'Đã kiểm tra, chưa thấy lỗi', kind: '' },
};
export const CASE_STATES = {
  received: { label: 'Mới nhận', kind: 'locked' }, checking: { label: 'Đang kiểm tra', kind: 'doing' }, need_info: { label: 'Chờ học sinh bổ sung', kind: 'doing' },
  fixed: { label: 'Đã sửa', kind: 'active' }, rejected: { label: 'Không xác nhận được', kind: '' }, reopened: { label: 'Mở lại', kind: 'locked' },
};
export const SEVERITIES = [['low', 'Nhẹ'], ['normal', 'Vừa'], ['serious', 'Nặng']];
export const QUEUE_FILTERS = [['open', 'Cần xử lý'], ['late', 'Quá 48 giờ chưa trả lời'], ['closed', 'Đã đóng'], ['received', 'Mới nhận'], ['need_info', 'Chờ học sinh bổ sung'], ['fixed', 'Đã sửa'], ['rejected', 'Không xác nhận được'], ['all', 'Tất cả']];

/** Trạng thái được chuyển tới. Hồ sơ đã đóng chỉ mở lại được. */
export const nextStates = (status) => (['fixed', 'rejected'].includes(status) ? ['reopened'] : ['checking', 'need_info', 'fixed', 'rejected'].filter((next) => next !== status));

export const partLabel = (part) => (part ? (part === part.toUpperCase() ? `phương án ${part}` : `ý ${part}`) : '');

/** Một dòng nhật ký, chỉ nêu điều đã đổi. */
export function describeEvent({ changes }) {
  return [
    changes.status ? CASE_STATES[changes.status].label : null, changes.take ? 'Nhận phụ trách' : null,
    changes.severity ? `Mức độ: ${SEVERITIES.find(([key]) => key === changes.severity)[1].toLowerCase()}` : null,
    changes.blocking === true ? 'Xác nhận lỗi nặng, chặn phát hành' : changes.blocking === false ? 'Bỏ chặn phát hành' : null,
    changes.reply ? `Trả lời học sinh: ${changes.reply}` : null,
  ].filter(Boolean).join('. ') || 'Ghi chú';
}

export const hoursText = (hours) => (hours === null || hours === undefined ? 'chưa có' : hours < 1 ? 'dưới 1 giờ' : hours < 48 ? `${Math.round(hours)} giờ` : `${Math.round(hours / 24)} ngày`);
