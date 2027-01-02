/** Lời báo khi vào khóa ở bộ câu hỏi thpt_*: tài khoản quản trị, khóa đang đóng, chưa được cấp quyền. */
import { SITE } from '../config/site.js';
import { communityBox } from '../components/community.js';
import { contactBox, plansLink } from '../components/contact.js';
import { alertBox, emptyState, linkButton } from '../components/ui.js';
import { getTwoFactorState } from '../repositories/auth-repository.js';
import { getMyLearning } from '../repositories/learning-repository.js';
import { codePath } from '../services/access-service.js';
import { adminBankPath } from '../services/navigation.js';

/** Quản trị xem được mọi đề, nhưng máy chủ chỉ công nhận sau khi nhập mã xác thực hai lớp. */
export async function adminNote(course, subject) {
  const { roles } = await getMyLearning();
  if (!roles?.includes('admin')) return null;
  if (await getTwoFactorState() !== 'ok') {
    return emptyState('Nhập mã xác thực để xem đề', 'Đây là tài khoản quản trị. Nhập mã 6 số của ứng dụng xác thực ở trang quản trị, rồi bấm nút làm thử.', linkButton(adminBankPath(subject.code), 'Nhập mã 6 số'));
  }
  return alertBox(`Bạn đang xem bằng tài khoản quản trị. ${course?.is_open ? 'Học sinh cần được cấp quyền mới học được.' : 'Học sinh chưa thấy khóa này.'}`);
}

/** Khóa không có gì để hiện: nói rõ vì sao và làm gì tiếp. */
export function lockedState(course, subject) {
  if (course && !course.is_open) return alertBox('Khóa học đang được chuẩn bị. Bạn quay lại sau nhé.');
  if (course && !course.has_access) return emptyState('Tài khoản của bạn chưa được mở khóa này', 'Bạn nhập mã học thầy đưa.', linkButton(codePath, 'Nhập mã học'), contactBox(`Chưa có mã, bạn hỏi ${SITE.teacher} để nhận mã học`), plansLink(subject), communityBox());
  return emptyState('Chưa có bài nào', 'Bạn quay lại sau nhé.');
}
