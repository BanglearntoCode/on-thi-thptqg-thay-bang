/**
 * Mốc thi và đăng ký hiện ở khung "Mốc sắp tới" của trang tin. Mỗi mốc phải có nguồn đã mở lại để đối chiếu.
 * group: các đợt của cùng một kỳ thi, chỉ đợt kế tiếp được hiện. Ngày thi tốt nghiệp lấy từ EXAM_RULES, không viết lại ở đây.
 */
import { EXAM_RULES } from './exam-rules.js';

const TSA = 'https://tienphong.vn/dai-hoc-bach-khoa-ha-noi-mo-dang-ky-thi-danh-gia-tu-duy-nam-2027-post1900425.tpo';
const HSA = 'https://baolaocai.vn/dh-quoc-gia-ha-noi-chot-giam-le-phi-du-kien-5-dot-thi-danh-gia-nang-luc-nam-2027-post918661.html';
const mark = (group, name, start, end, isOfficial, source) => Object.freeze({ group, name, start, end, isOfficial, source });

export const EXAM_MILESTONES = Object.freeze([
  mark('tsa-dang-ky', 'Đăng ký thi TSA đợt 2', '2027-02-05', '2027-02-15', true, TSA),
  mark('tsa-dang-ky', 'Đăng ký thi TSA đợt 3', '2027-04-05', '2027-04-15', true, TSA),
  mark('tsa-thi', 'Thi TSA đợt 2', '2027-03-20', '2027-03-21', true, TSA),
  mark('tsa-thi', 'Thi TSA đợt 3', '2027-05-22', '2027-05-23', true, TSA),
  mark('hsa-thi', 'Thi HSA đợt 1', '2027-03-13', '2027-03-14', false, HSA),
  mark('hsa-thi', 'Thi HSA đợt 2', '2027-03-27', '2027-03-28', false, HSA),
  mark('hsa-thi', 'Thi HSA đợt 3', '2027-04-10', '2027-04-11', false, HSA),
  mark('hsa-thi', 'Thi HSA đợt 4', '2027-04-24', '2027-04-25', false, HSA),
  mark('hsa-thi', 'Thi HSA đợt 5', '2027-05-08', '2027-05-09', false, HSA),
]);

/** Kỳ thi tốt nghiệp: luôn đứng cuối khung. */
export const FINAL_MILESTONE = mark('tot-nghiep', 'Thi tốt nghiệp THPT', EXAM_RULES.examDay.date, EXAM_RULES.examDay.end, EXAM_RULES.examDay.isOfficial,
  'https://thuvienphapluat.vn/chinh-sach-phap-luat-moi/vn/ho-tro-phap-luat/tu-van-phap-luat/122621/ky-thi-tot-nghiep-thpt-2027-khi-nao-dien-ra-theo-quyet-dinh-2308-qd-bgddt-nam-2026-con-bao-nhieu-ngay-nua-den-ky-thi');
