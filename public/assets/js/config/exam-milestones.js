/**
 * Mốc thi và đăng ký hiện ở khung "Mốc sắp tới" của trang tin. Mỗi mốc phải có nguồn đã mở lại để đối chiếu.
 * group: các đợt của cùng một kỳ thi, chỉ đợt kế tiếp được hiện. Ngày thi tốt nghiệp do quản trị đặt, đọc qua services/exam-day.js.
 */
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
