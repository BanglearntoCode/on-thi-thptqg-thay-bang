/** Mốc sắp tới: ba mốc gần nhất rồi tới ngày thi tốt nghiệp. Tính ngày theo giờ Việt Nam, không vẽ DOM. */
import { EXAM_MILESTONES, FINAL_MILESTONE } from '../config/exam-milestones.js';
import { daysBetween, vietnamDay } from './news-service.js';

export function upcomingMilestones(now = Date.now(), list = EXAM_MILESTONES, final = FINAL_MILESTONE) {
  const today = vietnamDay(now);
  const groups = new Set();
  const next = list.filter((item) => item.end >= today).toSorted((a, b) => a.start.localeCompare(b.start))
    .filter(({ group }) => !groups.has(group) && groups.add(group)).slice(0, 3);
  return [...next, ...(final.end >= today ? [final] : [])].map((item) => {
    const days = daysBetween(today, item.start);
    return { ...item, when: days > 0 ? `Còn ${days} ngày` : 'Đang diễn ra' };
  });
}
