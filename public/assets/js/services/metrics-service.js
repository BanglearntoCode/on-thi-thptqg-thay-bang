/** Đổi số liệu máy chủ trả về thành dòng hiển thị. Định nghĩa từng chỉ số ở docs/STATISTICS.md. */
import { formatNumber } from './format.js';

/** Dưới mức này chỉ hiện số đếm: vài người thì phần trăm không nói lên điều gì. */
export const ENOUGH_PEOPLE = 20;
const percent = (part, all) => `${Math.round((part / all) * 100)}%`;
const line = (label, detail, people, value, goal = null) => ({ label, detail, value: people < ENOUGH_PEOPLE ? null : value(), goal });

export function metricRows({ entry, returning, missions, challenge, packages }) {
  return [
    ...entry.map(({ step, start, submit }) => line(`Làm hết bài đầu vào, môn ${step}`, `${formatNumber(submit)} lượt nộp trên ${formatNumber(start)} lượt bắt đầu, 30 ngày qua`, start, () => percent(submit, start), step === 1 ? '60%' : null)),
    line('Quay lại sau 7 ngày', `${formatNumber(returning.back)} trên ${formatNumber(returning.people)} học sinh mới có học trong ngày 7 đến 13`, returning.people, () => percent(returning.back, returning.people), '30%'),
    line('Nhiệm vụ mỗi tuần', `${formatNumber(missions.done)} nhiệm vụ xong, ${formatNumber(missions.people)} học sinh có học, 7 ngày qua`, missions.people, () => `${formatNumber(Math.round((missions.done / missions.people) * 10) / 10)} mỗi em`, '3 mỗi em'),
    { label: 'Đến từ thách đấu', detail: `${formatNumber(challenge.month)} tài khoản trong 30 ngày qua`, value: formatNumber(challenge.total), goal: null },
    { label: 'Mở gói', detail: 'Học sinh được cấp quyền có hạn', value: formatNumber(packages), goal: null },
  ];
}

/** Vì sao một câu nằm trong danh sách soát trước. */
export function suspectReasons(item) {
  return [
    item.reports > 0 ? `${item.reports} học sinh báo lỗi` : null,
    item.rival ? `${item.picked}/${item.strong} em khá nhất chọn ${item.rival}, ${item.strong_right} em chọn theo đáp án` : null,
    item.is_hard ? `sai ${percent(item.wrong, item.answers)}${item.difficulty ? ` dù ở mức ${item.difficulty}` : ''}` : null,
    item.differs ? 'đáp án khác nguồn hoặc còn ghi chú' : null,
  ].filter(Boolean);
}
