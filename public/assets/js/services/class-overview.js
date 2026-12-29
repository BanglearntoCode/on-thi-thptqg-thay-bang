/** Tổng hợp cho trang giáo viên từ class_board, class_stats, class_tasks. Chỉ gộp số máy chủ trả về, không vẽ DOM. */
import { cellStatus } from './class-service.js';
import { formatDateTime, formatNumber, tidyTitle } from './format.js';
import { ENOUGH_ANSWERS, isEnough } from './stats-service.js';

export const SOON_DAYS = 3;
const WEAK_BELOW = 0.7; // trùng với gợi ý ôn của máy chủ, xem docs/STATISTICS.md
const share = (skill) => Number(skill.points) / Number(skill.max_points);

/** Dạng yếu: từ 10 lần trả lời, dưới 70% số điểm, tối đa ba dạng, thấp nhất trước. */
export const weakSkills = (skills) => skills.filter((skill) => isEnough(skill.answered) && share(skill) < WEAK_BELOW).toSorted((a, b) => share(a) - share(b)).slice(0, 3);
export const isOpenTask = (task, now = new Date()) => task.status === 'published' && new Date(task.opens_at) <= now;
/** Bài đang mở, còn hạn trong ba ngày tới và còn học sinh chưa nộp. */
export const dueSoon = (tasks, now = new Date()) => tasks.filter((task) => isOpenTask(task, now) && new Date(task.due_at) > now && new Date(task.due_at) - now <= SOON_DAYS * 86_400_000 && task.students.some((student) => ['todo', 'in_progress'].includes(student.state)))
  .toSorted((a, b) => new Date(a.due_at) - new Date(b.due_at));

/** Số đầu trang. tasks null: chưa tải được bài giao. */
export function classNumbers(board, tasks, now = new Date()) {
  const worked = new Set(board.cells.map((cell) => cell.student));
  return { students: board.students.length, worked: board.students.filter((student) => worked.has(student.id)).length, idle: board.students.filter((student) => !worked.has(student.id)).length, soon: tasks && dueSoon(tasks, now) };
}

const list = (titles) => (titles.length > 2 ? `${titles.slice(0, 2).join(', ')} và ${titles.length - 2} bài khác` : titles.join(', '));
/** Học sinh cần quan tâm, mỗi em kèm lý do. Tỉ lệ làm tròn xuống, để 69,6% không hiện thành 70% rồi vẫn bị coi là yếu. noData: số em chưa có dạng nào đủ số lần trả lời để xét. */
export function needAttention({ board, stats, tasks, focus = null }, now = new Date()) {
  const idleOf = new Map((focus?.idle ?? []).map((item) => [item.student, item.days]));
  const fallingOf = new Map((focus?.falling ?? []).map((item) => [item.student, item.scores]));
  const worked = new Set(board.cells.map((cell) => cell.student));
  const byId = new Map(stats.map((student) => [student.id, student.stats]));
  const students = board.students.map((student) => {
    const late = (tasks ?? []).filter((task) => isOpenTask(task, now) && task.students.some((entry) => entry.id === student.id && entry.state === 'overdue')).map((task) => tidyTitle(task.title));
    const weak = weakSkills(byId.get(student.id)?.skills ?? []);
    const reasons = [
      idleOf.has(student.id) ? { kind: 'idle', label: 'Lâu chưa học', text: idleOf.get(student.id) === null ? 'Chưa làm bài nào của môn này.' : `Đã ${idleOf.get(student.id)} ngày chưa làm bài của môn này.` } : worked.has(student.id) ? null : { kind: 'idle', label: 'Chưa làm bài', text: 'Chưa có lượt làm nào trong khoảng thời gian đang xem.' },
      late.length > 0 ? { kind: 'late', label: 'Quá hạn', text: `${list(late)}.` } : null,
      fallingOf.has(student.id) ? { kind: 'falling', label: 'Điểm giảm', text: `Ba đề gần nhất: ${fallingOf.get(student.id).map(formatNumber).join(', ')} điểm.` } : null,
      weak.length > 0 ? { kind: 'weak', label: 'Dạng yếu', text: `${weak.map((skill) => `${tidyTitle(skill.title)} (${Math.floor(share(skill) * 100)}% điểm, ${skill.answered} lần trả lời)`).join('; ')}.` } : null,
    ].filter(Boolean);
    return { student, reasons, late: late.length };
  }).filter((entry) => entry.reasons.length > 0).toSorted((a, b) => b.late - a.late || b.reasons.length - a.reasons.length);
  return { students, noData: board.students.filter((student) => !(byId.get(student.id)?.skills ?? []).some((skill) => isEnough(skill.answered))).length, enough: ENOUGH_ANSWERS };
}

/** Mức điểm của một ô. Màu luôn đi kèm con số. */
export const scoreBand = (score) => (score >= 8 ? 'high' : score >= 5 ? 'middle' : 'low');
/** Bảng học sinh x bài. Mặc định chỉ lấy mục đã có người làm hoặc đã giao; hidden là số mục còn lại. */
export function scoreTable(board, tasks, showAll = false) {
  const used = new Set([...board.cells.map((cell) => cell.resource), ...(tasks ?? []).filter((task) => task.status === 'published').map((task) => task.resource_id)]);
  const resources = board.resources.filter((item) => showAll || used.has(item.resource_id));
  const cells = new Map(board.cells.map((cell) => [`${cell.student} ${cell.resource}`, cell]));
  const rows = board.students.map((student) => ({ student, cells: resources.map((item) => {
    const cell = cells.get(`${student.id} ${item.resource_id}`);
    const status = cellStatus(cell);
    return { cell, ...status, band: status.state === 'graded' ? scoreBand(Number(cell.best)) : status.state };
  }) }));
  return { resources, rows, hidden: board.resources.filter((item) => !used.has(item.resource_id)).length };
}
export const soonText = (soon) => (soon === null ? 'Chưa tải được bài giao' : soon.length === 0 ? `Không có bài nào hết hạn trong ${SOON_DAYS} ngày tới` : `${tidyTitle(soon[0].title)}, hạn ${formatDateTime(soon[0].due_at)}${soon.length > 1 ? ` và ${soon.length - 1} bài khác` : ''}`);
