/** Ba khu làm việc và menu của từng khu. key là phần #hash của mục trên trang chính của khu, không đổi vì đã có người lưu địa chỉ. */
export const AREAS = Object.freeze({
  admin: { label: 'Quản trị', icon: 'admin', home: 'admin/', start: 'tong-quan', groups: [
    ['', [{ key: 'tong-quan', label: 'Tổng quan', icon: 'dashboard' }]],
    ['Học liệu', [
      { key: 'quan-ly', label: 'Quản lý học liệu', icon: 'library' }, { key: 'hoc-lieu', label: 'Bài và lý thuyết', icon: 'lesson' },
      { key: 'cau-hoi', label: 'Duyệt câu hỏi', icon: 'review' }, { key: 'dap-an', label: 'Nhập đáp án', icon: 'answer-key' }, { key: 'lo-trinh', label: 'Lộ trình', icon: 'path' }, { key: 'kho-cong-khai', label: 'Kho công khai', icon: 'grid' }]],
    ['Lớp học', [{ key: 'lop', label: 'Lớp và quyền học', icon: 'class' }, { key: 'tai-khoan', label: 'Tài khoản', icon: 'account' }, { key: 'luot', label: 'Lượt làm', icon: 'history' }]],
    ['Bán khóa', [{ key: 'don-hang', label: 'Đơn hàng', icon: 'ticket' }, { key: 'gia-ban', label: 'Giá bán', icon: 'table' }]],
    ['Vận hành', [{ key: 'bao-loi', label: 'Báo lỗi', icon: 'report' }, { key: 'tin', label: 'Tin tuyển sinh', icon: 'news' }, { key: 'thi-thu', label: 'Thi thử chung', icon: 'paper' }, { key: 'ky-thi', label: 'TSA, HSA', icon: 'tsa' }, { key: 'thach-dau', label: 'Thách đấu', icon: 'people' }, { key: 'so-lieu', label: 'Số liệu', icon: 'chart' }, { key: 'sao-luu', label: 'Sao lưu', icon: 'backup' }]],
  ] },
  teacher: { label: 'Giáo viên', icon: 'teacher', home: 'teacher/', start: 'bao-cao', groups: [
    ['', [{ key: 'bao-cao', label: 'Báo cáo lớp', icon: 'chart' }, { key: 'giao-bai', label: 'Giao bài', icon: 'task' }]],
  ] },
  /** Trên điện thoại là thanh dưới, tối đa 5 mục, nhãn ngắn. programsAfter: các kỳ thi riêng đang được hiện nằm ngay sau mục này, chỉ trên máy tính. own: trang riêng của tài khoản, mở từ ảnh đại diện. aliases: địa chỉ cũ và phần nằm trong từng mục. */
  student: { label: 'Học sinh', icon: 'student', home: 'hoc-tap.html', start: 'hom-nay', bottomBar: true, own: { key: 'ca-nhan', label: 'Trang cá nhân' },
    aliases: { 'bai-duoc-giao': 'hom-nay', 'de-mien-phi': 'hom-nay', 'tien-do': 'cham-hoc', 'bai-da-lam': 'cham-hoc', 'ma-hoc': 'ca-nhan', 'dau-vao': 'ca-nhan', 'mon-thi': 'ca-nhan', 'muc-tieu': 'ca-nhan', 'bao-loi': 'ca-nhan', 'don-cua-toi': 'ca-nhan', 'nhac-hoc': 'ca-nhan' }, groups: [
      ['', [{ key: 'hom-nay', label: 'Trang chủ', icon: 'today' }, { key: 'mon-dang-hoc', label: 'Môn học', icon: 'lesson', programsAfter: true }, { key: 'luyen-de', label: 'Luyện đề', icon: 'paper' },
        { key: 'cau-sai', label: 'Câu sai', icon: 'notebook', path: 'so-cau-sai.html' }, { key: 'cham-hoc', label: 'Chăm học', icon: 'chart' }]],
    ] },
});

/** Khu mà tài khoản vào được. Góc học tập dành cho mọi người đã đăng nhập; quản trị xem được trang giáo viên. Chỉ để hiện menu, quyền thật do máy chủ kiểm tra. */
export const areasOf = (roles) => ['admin', 'teacher', 'student'].filter((code) => code === 'student' || roles.includes(code) || (code === 'teacher' && roles.includes('admin')));

/** Mục đang mở ứng với một #hash, kể cả địa chỉ cũ. Hash lạ thì về mục đầu. */
export function viewOf(area, hash) {
  const { groups, start, own, aliases = {} } = AREAS[area];
  const key = aliases[hash] ?? hash;
  return key === own?.key || groups.some(([, list]) => list.some((item) => item.key === key && !item.path)) ? key : start;
}
