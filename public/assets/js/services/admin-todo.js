import { describeBackup } from './backup-service.js';

/** Việc cần xử lý ở trang Tổng quan, tính từ số liệu máy chủ trả về. */
const total = (list, count) => list.reduce((sum, item) => sum + count(item), 0);
const names = (list, limit = 3) => (list.length > limit ? `${list.slice(0, limit).join(', ')} và ${list.length - limit} mục khác` : list.join(', '));

/** Gộp các khóa theo môn, giữ thứ tự môn. subjects: [{ code, name }]. Khóa đã lưu trữ không tính vào số liệu. */
export function coursesBySubject(courses, subjects) {
  return subjects.map((subject) => {
    const all = courses.filter((course) => course.subject_code === subject.code).toSorted((a, b) => (a.status === 'archived') - (b.status === 'archived'));
    const used = all.filter((course) => course.status !== 'archived');
    return { subject, courses: all, used: used.length, open: used.filter((course) => course.status === 'active').length,
      units: total(used, (course) => course.exams), openUnits: total(used, (course) => course.open_exams) };
  }).filter((entry) => entry.courses.length > 0);
}

const isValid = (rule, now) => !rule.expires_at || new Date(rule.expires_at) > now;
/** Chỉ trả về việc còn phải làm. count null là chưa tải được. target: mục cần mở, lớp hoặc môn cần chọn sẵn. */
export function buildTodo({ reports, groups, classes, attention = null, news = null, usage = null, backup = null, shop }, now = new Date()) {
  const waitingUnits = groups?.map((entry) => ({ ...entry, closed: entry.units - entry.openUnits })).filter((entry) => entry.closed > 0).toSorted((a, b) => b.closed - a.closed);
  const active = classes?.filter((item) => item.status === 'active');
  const noAccess = active?.filter((item) => !item.access.some((rule) => isValid(rule, now)));
  const waiting = active?.filter((item) => item.waiting > 0);
  const { expiring, withdrawn } = attention ?? {};
  const saved = backup && describeBackup(backup, now.getTime());
  // shop: undefined là nơi gọi không hỏi, null là chưa tải được.
  const shopTodo = shop === undefined ? [] : [
    { key: 'don-hang', icon: 'ticket', title: 'Giao dịch cần xem', count: shop?.review ?? null, detail: 'Tiền đã vào nhưng chưa khớp đơn: thiếu, thừa, sai mã hoặc quá hạn.' },
    { key: 'don-hang', icon: 'people', title: 'Đơn cần liên hệ', count: shop?.contact ?? null, detail: 'Học sinh đã trả tiền nhóm kèm, chờ thầy liên hệ.' },
    { key: 'gia-ban', icon: 'warning', title: '48 giờ không nhận tín hiệu từ SePay', count: shop ? Number(shop.silent) : null, detail: 'Đang có đơn chờ. Bạn xem webhook ở SePay còn chạy không.' },
    { key: 'gia-ban', icon: 'account', title: 'Tài khoản nhận tiền vừa đổi', count: shop ? Number(Boolean(shop.receiver_changed_at)) : null, detail: 'Trong 7 ngày qua. Nếu không phải bạn đổi, tắt chức năng mua và kiểm tra ngay.' },
  ];
  return [
    ...shopTodo,
    { key: 'sao-luu', icon: 'backup', title: saved?.kind === 'none' ? 'Chưa thiết lập sao lưu' : 'Sao lưu bị chậm', count: saved ? Number(saved.kind === 'none' || saved.late) : null,
      detail: saved?.kind === 'none' ? 'Làm một lần khoảng 10 phút, sau đó mỗi đêm tự chép lên Google Drive.' : 'Quá 36 giờ chưa có bản mới trên Google Drive.' },
    { key: 'bao-loi', icon: 'deadline', title: 'Báo lỗi quá 48 giờ', count: reports?.counts.late ?? null, detail: 'Học sinh báo đã hơn hai ngày mà chưa có câu trả lời.', reports: 'late' },
    { key: 'bao-loi', icon: 'report', title: 'Báo lỗi cần xem', count: reports?.counts.open ?? null, detail: 'Học sinh báo lỗi câu hỏi, chờ bạn xác nhận.' },
    { key: 'quan-ly', icon: 'review', title: 'Đề, bài chưa mở', count: waitingUnits ? total(waitingUnits, (entry) => entry.closed) : null,
      detail: `Chờ duyệt hoặc chỉ quản trị viên xem. Nhiều nhất: ${names((waitingUnits ?? []).slice(0, 3).map((entry) => `${entry.subject.name} (${entry.closed})`))}.`, subject: waitingUnits?.[0]?.subject.code },
    { key: 'lop', icon: 'answer-key', title: 'Lớp chưa có quyền học', count: noAccess?.length ?? null, detail: `${names((noAccess ?? []).map((item) => item.name))}. Học sinh vào lớp nhưng chưa mở được bài.`, classId: noAccess?.[0]?.id, part: 'quyen' },
    { key: 'lop', icon: 'people', title: 'Học sinh chờ đăng nhập', count: waiting ? total(waiting, (item) => item.waiting) : null, detail: `${names((waiting ?? []).map((item) => `${item.name} (${item.waiting})`))}. Các em tự vào lớp khi đăng nhập lần đầu.`, classId: waiting?.[0]?.id, part: 'hoc-sinh' },
    { key: 'lop', icon: 'clock', title: 'Quyền hết hạn trong 7 ngày', count: expiring?.length ?? null, detail: `${names((expiring ?? []).map((rule) => rule.class ?? (rule.student || 'Chưa đặt tên')))}.` },
    { key: 'kho-cong-khai', icon: 'warning', title: 'Câu công khai bị thu hồi', count: withdrawn?.length ?? null, detail: `${names((withdrawn ?? []).map((item) => item.code))}. Cần đổi câu khác hoặc sửa câu.` },
    { key: 'tin', icon: 'news', title: 'Tin cần xem lại', count: news?.length ?? null, detail: names(news ?? [], 1) },
    { key: 'tong-quan', icon: 'warning', title: 'Dung lượng sắp đầy', count: usage ? usage.rows.filter((row) => row.isHigh).length : null, detail: 'Đã dùng hơn 70% một mức của gói miễn phí. Xem phần Dung lượng hệ thống bên dưới.' },
  ].filter((item) => item.count !== 0);
}
