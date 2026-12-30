/** Chữ và số của lộ trình tới ngày thi. Máy chủ xếp việc (study_plan), ở đây chỉ diễn đạt. Không vẽ DOM. */
import { tidyTitle } from './format.js';
import { topicAction } from './mission-service.js';
import { notebookPath } from './navigation.js';
import { getSubjectPath } from './subject-service.js';

export const PHASES = { learn: 'Học và vá chuyên đề', mix: 'Luyện trộn', exam: 'Luyện đề và ôn câu sai' };

/** Hai đề cùng môn trong một tuần thành một dòng "2 đề". */
export function mergeItems(items) {
  const rows = [];
  for (const item of items) {
    const same = item.kind === 'exam' && rows.find((row) => row.kind === 'exam' && row.subject === item.subject);
    if (same) Object.assign(same, { questions: same.questions + item.questions, minutes: same.minutes + item.minutes, done: (same.done ?? 0) + (item.done ?? 0) });
    else rows.push({ ...item });
  }
  return rows;
}

export const itemTitle = (item, names) => (item.kind === 'topic' ? tidyTitle(names[item.topic] ?? '') : item.kind === 'exam' ? `Làm ${item.questions} đề đầy đủ` : 'Luyện trộn và ôn câu sai');
export const itemSize = (item) => (item.kind === 'exam' ? `${item.minutes} phút` : `${item.questions} câu, khoảng ${item.minutes} phút`);
export const isDone = (item) => item.done >= item.questions;

/** Tiến độ tuần tính theo số phút của từng việc, để việc lớn không bằng việc nhỏ. */
export function weekProgress(items) {
  const total = items.reduce((sum, item) => sum + item.minutes, 0);
  return { percent: total === 0 ? 0 : Math.round((items.reduce((sum, item) => sum + (item.minutes * item.done) / item.questions, 0) / total) * 100), done: items.filter(isDone).length, count: items.length };
}

/** Nơi làm một việc của tuần này: { path, text }. path null khi chuyên đề đang khóa. */
export function itemAction(item) {
  if (item.kind === 'topic') { const action = topicAction({ ...item, resource_id: item.topic }, item.subject); return action.path ? { path: action.path, text: 'Luyện' } : action; }
  return item.kind === 'exam' ? { path: getSubjectPath(item.subject), text: 'Chọn đề' } : { path: notebookPath(item.subject), text: 'Ôn câu sai' };
}

const shortDay = (time) => { const day = new Date(time).toISOString().slice(0, 10).split('-'); return `${day[2]}/${day[1]}`; };
export const weekDates = (start) => `${shortDay(Date.parse(start))} đến ${shortDay(Date.parse(start) + 6 * 86_400_000)}`;
export const weekName = (index) => (index === 0 ? 'Tuần này' : index === 1 ? 'Tuần sau' : `Tuần ${index + 1}`);
