/** Mốc sắp tới: ba mốc gần nhất rồi tới ngày thi tốt nghiệp. Tính ngày theo giờ Việt Nam, không vẽ DOM. */
import { EXAM_MILESTONES } from '../config/exam-milestones.js';
import { daysBetween, vietnamDay } from './news-service.js';

/** examDay: ngày thi tốt nghiệp từ services/exam-day.js, null khi chưa đọc được. */
export function upcomingMilestones(examDay, now = Date.now(), list = EXAM_MILESTONES) {
  const final = examDay && { group: 'tot-nghiep', name: 'Thi tốt nghiệp THPT', start: examDay.date, end: examDay.end, isOfficial: examDay.is_official, source: examDay.source };
  const today = vietnamDay(now);
  const groups = new Set();
  const next = list.filter((item) => item.end >= today).toSorted((a, b) => a.start.localeCompare(b.start))
    .filter(({ group }) => !groups.has(group) && groups.add(group)).slice(0, 3);
  return [...next, ...(final?.end >= today ? [final] : [])].map((item) => {
    const days = daysBetween(today, item.start);
    return { ...item, when: days > 0 ? `Còn ${days} ngày` : 'Đang diễn ra' };
  });
}
