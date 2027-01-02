/** Mục Tổng quan của quản trị: việc cần xử lý, bảng môn học, dung lượng hệ thống. */
import { el, icon, siteUrl } from '../components/dom.js';
import { subjectIcon } from '../components/subject-card.js';
import { actionButton, alertBox, badge, emptyState } from '../components/ui.js';
import * as admin from '../repositories/admin-repository.js';
import { getShopAttention } from '../repositories/shop-repository.js';
import { buildTodo, coursesBySubject } from '../services/admin-todo.js';
import { formatNumber } from '../services/format.js';
import { newsReminders } from '../services/news-service.js';
import { adminBankPath } from '../services/navigation.js';
import { getVisibleSubjects } from '../services/subject-service.js';
import { describeUsage, formatSize } from '../services/usage-service.js';
import { openClass } from './admin-classes.js';
import { openLibrary } from './admin-library.js';
import { openReports } from './admin-reports.js';

const settled = (promise) => promise.catch((error) => { if (error.status === undefined) console.error(error); return null; }); // một phần lỗi thì phần khác vẫn hiện

function todoCard(item) {
  const text = item.count === null ? 'Chưa tải được, bạn thử lại sau.' : item.detail;
  const prepare = () => { if (item.classId) openClass(item.classId, item.part); if (item.subject) openLibrary(item.subject); if (item.reports) openReports(item.reports); };
  return el('li', {}, el('a', { class: `todo ${item.count > 0 ? 'todo--open' : ''}`.trim(), href: siteUrl(`admin/#${item.key}`), onclick: prepare },
    icon(item.icon), el('span', { class: 'todo__body' }, el('span', { class: 'todo__title' }, item.title), el('b', { class: 'todo__count' }, item.count === null ? '?' : formatNumber(item.count)), el('small', {}, text))));
}

function courseDetails(course, reload) {
  const isOpen = course.status === 'active';
  return el('section', { class: 'overview' },
    el('div', { class: 'overview__head' }, el('h3', {}, course.title), badge({ active: 'Đang mở', archived: 'Đã lưu trữ' }[course.status] ?? 'Chưa mở', isOpen ? 'active' : ''),
      isOpen ? actionButton('Đóng khóa', async () => { await admin.setCourseStatus(course.code, 'draft'); reload(); }, { variant: 'button--plain button--small', confirm: { title: 'Đóng khóa học?', body: 'Học sinh sẽ không bắt đầu được bài mới. Bài đang làm vẫn tiếp tục.' } })
        : actionButton('Mở khóa', async () => { await admin.setCourseStatus(course.code, 'active'); reload(); }, { variant: 'button--small', confirm: { title: 'Mở khóa học?', body: 'Học sinh đã được cấp quyền sẽ vào được các bài đã phát hành. Bài chưa duyệt vẫn khóa.' } })),
    course.status === 'archived' ? el('p', {}, 'Khóa đã được thay bằng khóa mới. Học sinh không thấy, dữ liệu vẫn giữ.')
      : course.engine === 'reading' ? [el('p', {}, `${course.open_exams}/${course.exams} ${course.kind === 'topic' ? 'chuyên đề' : 'đề'} sẵn sàng${isOpen ? '' : ', học sinh thấy khi khóa mở'}.`), el('a', { class: 'button button--small button--plain', href: siteUrl(adminBankPath(course.subject_code)) }, 'Quản lý đề và đáp án')]
        : el('dl', { class: 'stats' }, [
          ['Câu hỏi', course.questions], ['Sẵn sàng dùng', course.ready], ['Nội dung đã duyệt', course.approved], ['Bị chặn', course.blocked], ['Có đáp án duyệt', course.with_key],
          ['Có đáp án nháp', course.with_draft_key], ['Còn cờ kiểm tra', course.with_issues], ['Thiếu ảnh', course.missing_media], ['Bài đang mở', `${course.open_exams}/${course.exams}`], ['Lý thuyết đang mở', `${course.open_lessons}/${course.lessons}`],
        ].map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, typeof value === 'number' ? formatNumber(value) : value)))));
}

const OPEN_KEY = 'on-thi-mon-dang-mo';
/** Mỗi môn một dòng, mở ra mới thấy từng khóa. Môn đang mở được nhớ để đổi trạng thái khóa xong không bị gập lại. */
function subjectRow({ subject, courses, used, open, units, openUnits }, reload) {
  const body = el('div', { class: 'subject-row__body' });
  const fill = () => { if (body.children.length === 0) body.append(...courses.map((course) => courseDetails(course, reload))); };
  const isOpen = sessionStorage.getItem(OPEN_KEY) === subject.code;
  if (isOpen) fill();
  return el('details', { class: 'subject-row', open: isOpen, ontoggle: (event) => { if (event.target.open) { fill(); sessionStorage.setItem(OPEN_KEY, subject.code); } else if (sessionStorage.getItem(OPEN_KEY) === subject.code) sessionStorage.removeItem(OPEN_KEY); } },
    el('summary', {}, subjectIcon(subject), el('b', { class: 'subject-row__name' }, subject.name), el('span', { class: 'subject-row__cell' }, el('small', {}, 'Khóa đang mở '), `${open}/${used}`),
      el('span', { class: 'subject-row__cell' }, el('small', {}, 'Đề, bài đang mở '), `${formatNumber(openUnits)}/${formatNumber(units)}`),
      open > 0 ? badge('Đang mở', 'active') : badge('Chưa mở'), icon('right', 'icon subject-row__arrow')), body);
}

function usagePanel(usage) {
  const { rows, isHigh } = describeUsage(usage);
  return el('section', { class: 'panel' }, el('div', { class: 'overview__head' }, el('h2', {}, 'Dung lượng hệ thống'), badge(isHigh ? 'Sắp đầy' : 'Còn chỗ', isHigh ? '' : 'active')),
    rows.map((row) => el('p', {}, `${row.label}: ${formatSize(row.used)} trên ${formatSize(row.limit)} của gói miễn phí (${formatNumber(Math.round(row.share * 100))}%)`)),
    usage.copy_bytes > 0 ? el('p', {}, `Trong đó ${formatSize(usage.copy_bytes)} là bản chép dữ liệu cũ, có thể dọn khi không cần quay lại nữa.`) : null,
    el('p', {}, `${formatNumber(usage.attempts)} lượt làm bài, ${formatNumber(usage.attempts_week)} lượt trong 7 ngày qua.`),
    isHigh ? alertBox('Đã dùng hơn 70% một mức của gói. Nên dọn bản chép cũ hoặc tính việc nâng gói trước khi đầy.', 'error') : null);
}

export const overviewTab = async (reload) => {
  const [courses, subjects, usage, reports, classes, attention, news, backup, shop] = await Promise.all([admin.getOverview(), getVisibleSubjects(), settled(admin.getUsage()), settled(admin.listReports({ state: 'open', search: '', offset: 0 })), settled(admin.listClasses()), settled(admin.getAttention()), settled(admin.getNewsDesk().then(newsReminders)), settled(admin.getBackupState()), settled(getShopAttention())]);
  const todo = buildTodo({ reports, groups: coursesBySubject(courses, subjects), classes, attention, news, backup, shop, usage: usage && describeUsage(usage) });
  const groups = coursesBySubject(courses, subjects);
  return [el('section', {}, el('h2', {}, 'Việc cần xử lý'), todo.length === 0 ? el('p', {}, 'Không có việc gấp') : el('ul', { class: 'todo-list' }, todo.map(todoCard))),
    el('section', {}, el('h2', {}, 'Môn học'), groups.length === 0 ? emptyState('Chưa có khóa học', 'Nhập gói học liệu bằng công cụ import để bắt đầu.') : el('div', { class: 'subject-table' }, groups.map((entry) => subjectRow(entry, reload)))),
    usage ? usagePanel(usage) : null].filter(Boolean);
};
