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
/** Mỗi việc: count null là chưa tải được. target: mục cần mở, lớp hoặc môn cần chọn sẵn. */
export function buildTodo({ reports, groups, classes }, now = new Date()) {
  const waitingUnits = groups?.map((entry) => ({ ...entry, closed: entry.units - entry.openUnits })).filter((entry) => entry.closed > 0).toSorted((a, b) => b.closed - a.closed);
  const active = classes?.filter((item) => item.status === 'active');
  const noAccess = active?.filter((item) => !item.access.some((rule) => isValid(rule, now)));
  const waiting = active?.filter((item) => item.waiting > 0);
  return [
    { key: 'bao-loi', icon: 'report', title: 'Báo lỗi cần xem', count: reports?.counts.open ?? null, none: 'Không có báo lỗi nào', detail: 'Học sinh báo lỗi câu hỏi, chờ bạn xác nhận.' },
    { key: 'quan-ly', icon: 'review', title: 'Đề, bài chưa mở', count: waitingUnits ? total(waitingUnits, (entry) => entry.closed) : null, none: 'Mọi đề đều đã mở',
      detail: `Chờ duyệt hoặc chỉ quản trị viên xem. Nhiều nhất: ${names((waitingUnits ?? []).slice(0, 3).map((entry) => `${entry.subject.name} (${entry.closed})`))}.`, subject: waitingUnits?.[0]?.subject.code },
    { key: 'lop', icon: 'answer-key', title: 'Lớp chưa có quyền học', count: noAccess?.length ?? null, none: 'Lớp nào cũng có quyền học', detail: `${names((noAccess ?? []).map((item) => item.name))}. Học sinh vào lớp nhưng chưa mở được bài.`, classId: noAccess?.[0]?.id, part: 'quyen' },
    { key: 'lop', icon: 'people', title: 'Học sinh chờ đăng nhập', count: waiting ? total(waiting, (item) => item.waiting) : null, none: 'Không có ai đang chờ', detail: `${names((waiting ?? []).map((item) => `${item.name} (${item.waiting})`))}. Các em tự vào lớp khi đăng nhập lần đầu.`, classId: waiting?.[0]?.id, part: 'hoc-sinh' },
  ];
}
