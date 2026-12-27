/** Kết quả theo lớp, dành cho giáo viên được phân công. */
import { el, siteUrl } from '../components/dom.js';
import { alertBox, badge, emptyState } from '../components/ui.js';
import { getClassReport, listTeacherClasses } from '../repositories/learning-repository.js';
import { formatDateTime, formatScore } from '../services/format.js';
import { resultPath } from '../services/navigation.js';
import { params, runPage, section, setTitle } from './shell.js';

const studentPanel = (student) => el('details', { class: 'student' },
  el('summary', {}, el('b', {}, student.name || 'Chưa đặt tên'), ` ${student.attempts.filter((item) => item.status !== 'in_progress').length} lượt đã nộp`),
  student.attempts.length === 0 ? el('p', {}, 'Chưa có lượt làm.') : el('ul', { class: 'row-list' }, student.attempts.map((item) => el('li', { class: 'row' },
    el('div', { class: 'row__body' }, item.status === 'in_progress' ? item.title : el('a', { href: siteUrl(resultPath(item.id)) }, item.title), el('p', {}, formatDateTime(item.submitted_at))),
    item.status === 'in_progress' ? badge('Đang làm', 'doing') : badge(formatScore(item.score, item.max_score), 'active')))));

await runPage(async () => {
  setTitle('Kết quả lớp');
  const classes = await listTeacherClasses();
  const report = el('div', {});
  const open = async (id) => {
    history.replaceState(null, '', `?lop=${id}`);
    report.replaceChildren(el('p', { class: 'loading' }, 'Đang tải…'));
    try {
      const { name, students } = await getClassReport(id);
      report.replaceChildren(el('h2', {}, `Lớp ${name}`), students.length === 0 ? emptyState('Lớp chưa có học sinh') : el('div', { class: 'students' }, students.map(studentPanel)));
    } catch (error) {
      report.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  const selected = classes.find((item) => item.id === params.get('lop')) ?? classes[0];
  if (selected) open(selected.id);
  return [section(el('h1', {}, 'Kết quả lớp'), classes.length === 0 ? emptyState('Bạn chưa được phân công lớp nào', 'Quản trị phân công giáo viên ở trang Quản trị.')
    : el('label', { class: 'field field--inline' }, el('span', {}, 'Lớp'), el('select', { onchange: (event) => open(event.target.value) },
      classes.map((item) => el('option', { value: item.id, selected: item === selected }, `${item.name} (${item.year}), ${item.students} học sinh`)))), report)];
});
