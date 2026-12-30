/** Tab Lớp và quyền học: từng lớp, danh sách học sinh, nhập CSV, chuyển lớp, quyền, giáo viên, lịch sử. */
import { el } from '../components/dom.js';
import { actionButton, alertBox, askConfirm, badge, download, emptyState, field, innerTabs, selectBox } from '../components/ui.js';
import { PROGRAMS } from '../config/programs.js';
import * as admin from '../repositories/admin-repository.js';
import { grantProgram } from '../repositories/program-repository.js';
import { eventText, fromVietnamTime, impactText, MEMBER_TEMPLATE, parseMembers, toCsv } from '../services/class-service.js';
import { formatDateTime } from '../services/format.js';
import { getVisibleSubjects } from '../services/subject-service.js';

const PAGE = 25;
const table = (head, rows, kind = '') => el('div', { class: `table-scroll ${kind}`.trim() }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, head.map((label) => el('th', { scope: 'col' }, label)))), el('tbody', {}, rows)));
const untilText = (value) => (value ? `Đến ${formatDateTime(value)}` : 'Không thời hạn');

/** Những gì cấp được: cả môn, cả khóa, hoặc một chuyên đề. grant() gọi đúng lệnh theo lựa chọn. */
export async function grantChoices(courses) {
  const [subjects, paths] = await Promise.all([getVisibleSubjects(), Promise.all([...new Set(courses.map((course) => course.subject_code))].map((subject) => admin.getLearningPath(subject)))]);
  const used = new Set(courses.map((course) => course.subject_code));
  const topics = paths.flatMap((path) => path.catalog.map((topic) => [topic.resource_id, `Chuyên đề: ${topic.title}`]));
  const grant = (value, target) => (value.startsWith('subject:') ? admin.grantSubject(value.slice(8), target) : value.startsWith('program:') ? grantProgram(value.slice(8), target) : value.includes(':') ? admin.grantResource(value, target) : admin.grantCourse(value, target));
  return { options: [...PROGRAMS.filter((program) => program.parts.length > 0).map((program) => [`program:${program.code}`, `Gói ${program.name}: đủ ${program.parts.length} phần thi`]), ...subjects.filter((subject) => used.has(subject.code)).map((subject) => [`subject:${subject.code}`, `Cả môn: ${subject.name}`]), ...courses.map((course) => [course.code, `Khóa: ${course.title}`]), ...topics], grant };
}

/** Hỏi trước khi thu hồi, nói rõ bao nhiêu học sinh vẫn còn quyền từ nguồn khác. */
export const revokeButton = (rule, reload) => actionButton('Thu hồi', async () => {
  const { students, keep } = await admin.getRevokeImpact(rule.id);
  const yes = await askConfirm({ title: 'Thu hồi quyền học?', body: `${students} học sinh đang có quyền này. ${keep > 0 ? `${keep} em vẫn học được nhờ quyền khác, ${students - keep} em sẽ` : 'Các em sẽ'} không bắt đầu được bài mới của mục này. Kết quả đã làm vẫn giữ.` });
  if (yes) { await admin.revokeAccess(rule.id); reload(); }
}, { variant: 'button--small button--plain' });

/** Danh sách lịch sử theo lớp hoặc theo người, mỗi lần 30 dòng. */
export function historyBox(target, { open = false } = {}) {
  const list = el('ul', { class: 'row-list' });
  const box = el('div', {});
  const load = async () => {
    const { total, items } = await admin.getClassHistory(target, list.children.length);
    list.append(...items.map((item) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, eventText(item), el('p', {}, `${formatDateTime(item.at)}, ${item.actor ? `do ${item.actor}` : 'tự động'}${item.expires_at ? `, hạn ${formatDateTime(item.expires_at)}` : ''}`)))));
    box.replaceChildren(...(total === 0 ? [el('p', {}, 'Chưa có thay đổi nào.')] : [list, ...(list.children.length < total ? [actionButton('Xem thêm', load, { variant: 'button--small button--plain' })] : [])]));
  };
  if (open) { load().catch((error) => box.replaceChildren(alertBox(error.message, 'error'))); return box; }
  return el('details', { class: 'class-history', ontoggle: (event) => { if (event.target.open && list.children.length === 0) load().catch((error) => box.replaceChildren(alertBox(error.message, 'error'))); } }, el('summary', {}, 'Lịch sử thay đổi'), box);
}

const ACTIONS = { add: ['Thêm', 'active'], move: ['Chuyển', 'active'], wait: ['Chờ', 'doing'], skip: ['Bỏ qua', ''], error: ['Lỗi', 'danger'] };
const countText = (counts) => [['add', 'thêm'], ['move', 'chuyển lớp'], ['wait', 'chờ đăng nhập'], ['skip', 'bỏ qua'], ['error', 'lỗi']].map(([key, label]) => `${counts[key]} ${label}`).join(', ');

/** Xem trước rồi mới ghi. Mỗi lần xem trước có một mã công việc, nên bấm ghi hai lần không làm lại. */
async function previewChange(rows, box, done) {
  const job = crypto.randomUUID();
  const plan = await admin.changeMembers(rows, job);
  const useful = plan.counts.add + plan.counts.move + plan.counts.wait;
  box.replaceChildren(alertBox(`Xem trước, chưa ghi gì: ${countText(plan.counts)}.`, plan.counts.error > 0 ? 'warning' : 'success'),
    table(['Dòng', 'Học sinh', 'Lớp', 'Sẽ làm', 'Ghi chú'], plan.rows.map((row) => el('tr', {}, el('td', {}, row.line ?? ''), el('td', {}, row.name || row.email, row.name && row.email ? el('small', {}, ` ${row.email}`) : null),
      el('td', {}, row.from ? `${row.from} sang ${row.class}` : row.class), el('td', {}, badge(...ACTIONS[row.action])), el('td', {}, row.message ?? impactText(row))))),
    useful === 0 ? el('p', {}, 'Không có gì để ghi.') : actionButton(plan.counts.error > 0 ? `Ghi ${useful} dòng hợp lệ, bỏ qua dòng lỗi` : `Ghi ${useful} dòng`, async () => {
      const { counts } = await admin.changeMembers(rows, job, plan.digest);
      box.replaceChildren(alertBox(`Đã ghi: ${countText(counts)}.`, 'success'));
      done();
    }));
}

function importBox(done) {
  const text = el('textarea', { rows: 5, placeholder: 'email,lop\nhocsinh1@example.com,12A1' });
  const result = el('div', { class: 'stack' });
  return el('details', { class: 'panel fold-box' }, el('summary', {}, 'Nhập danh sách từ Excel (CSV)'),
    el('p', {}, 'Cột bắt buộc: email, lop. Thêm nam_hoc khi có hai lớp trùng tên, chuyen_tu khi muốn chuyển từ lớp cũ. Email là tài khoản Google học sinh dùng để đăng nhập. Em nào chưa đăng nhập lần nào sẽ vào danh sách chờ và tự vào lớp khi đăng nhập.'),
    el('p', {}, el('button', { type: 'button', class: 'link-button', onclick: () => download('mau-danh-sach-lop.csv', toCsv(MEMBER_TEMPLATE)) }, 'Tải tệp mẫu'), '. Trong Excel, chọn Lưu thành, kiểu CSV UTF-8.'),
    el('div', { class: 'form form--wide' }, field('Chọn tệp CSV', el('input', { type: 'file', accept: '.csv,.txt,.tsv', onchange: async (event) => { text.value = await event.target.files[0]?.text() ?? ''; } })), field('Hoặc dán danh sách', text),
      actionButton('Xem trước danh sách', () => previewChange(parseMembers(text.value), result, done))), result);
}

function memberList(klass, classes, reload) {
  const box = el('div', {});
  const result = el('div', { class: 'stack' });
  const others = classes.filter((item) => item.id !== klass.id && item.status === 'active');
  let search = ''; let offset = 0; let timer;
  const load = async () => {
    try {
      const { total, items, waiting } = await admin.listMembers(klass.id, search, offset, PAGE);
      const move = (step) => { offset += step; load(); };
      box.replaceChildren(...[total === 0 ? el('p', {}, search ? 'Không có học sinh nào khớp.' : 'Lớp chưa có học sinh. Tạo ở mục Mã học hoặc nhập danh sách bên dưới.')
        : table(['Tên', 'Email', 'Lớp khác', 'Vào lớp', ''], items.map((student) => {
          const target = selectBox({ 'aria-label': `Lớp mới của ${student.name}` }, others.map((item) => [item.id, `${item.name} (${item.year})`]));
          return el('tr', {}, el('th', { scope: 'row' }, student.name || 'Chưa đặt tên', student.own_access > 0 ? el('small', {}, ` có ${student.own_access} quyền riêng`) : null), el('td', { 'data-label': 'Email' }, student.email ?? 'Không có'), el('td', { 'data-label': 'Lớp khác' }, student.other_classes.join(', ') || 'Không có'), el('td', { 'data-label': 'Vào lớp' }, formatDateTime(student.joined_at)),
            el('td', { class: 'table__actions' }, others.length === 0 ? null : el('span', { class: 'inline-form' }, target, actionButton('Chuyển lớp', () => previewChange([{ user_id: student.id, class_id: target.value, from_class_id: klass.id }], result, reload), { variant: 'button--small button--plain' })),
              actionButton('Cho ra khỏi lớp', async () => {
                const impact = await admin.getLeaveImpact(klass.id, student.id);
                if (!(await askConfirm({ title: 'Cho học sinh ra khỏi lớp?', body: `${impactText(impact)}. Kết quả đã làm vẫn được giữ.` }))) return;
                await admin.removeStudent(klass.id, student.id); reload();
              }, { variant: 'button--small button--plain' })));
        }), 'table-cards'),
      total > PAGE ? el('div', { class: 'pager' }, el('button', { type: 'button', class: 'button button--plain', disabled: offset === 0, onclick: () => move(-PAGE) }, 'Trang trước'), el('span', {}, `${offset + 1} đến ${offset + items.length} trong ${total}`),
        el('button', { type: 'button', class: 'button button--plain', disabled: offset + PAGE >= total, onclick: () => move(PAGE) }, 'Trang sau')) : null,
      waiting.length > 0 ? el('details', {}, el('summary', {}, `Đang chờ đăng nhập (${waiting.length})`), el('ul', { class: 'row-list' }, waiting.map((item) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, item.email),
        actionButton('Bỏ khỏi danh sách chờ', async () => { await admin.cancelWaiting(item.id); load(); }, { variant: 'button--small button--plain' }))))) : null].filter(Boolean));
    } catch (error) {
      box.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  load();
  return [el('div', { class: 'inline-form' }, el('input', { type: 'search', placeholder: 'Tìm tên hoặc email', 'aria-label': 'Tìm học sinh trong lớp', oninput: (event) => { clearTimeout(timer); timer = setTimeout(() => { search = event.target.value; offset = 0; load(); }, 300); } }),
    actionButton('Tải danh sách lớp', async () => {
      const { items } = await admin.listMembers(klass.id, '', 0, 500);
      download(`lop-${klass.name}.csv`, toCsv([['ten', 'email', 'lop', 'nam_hoc', 'vao_lop'], ...items.map((student) => [student.name, student.email, klass.name, klass.year, formatDateTime(student.joined_at)])]));
    }, { variant: 'button--small button--plain' })), result, box];
}

const OPEN_KEY = 'on-thi-lop';
const PART_KEY = 'on-thi-lop-muc';
/** Chọn sẵn lớp và phần cần xem trước khi mở mục này. */
export const openClass = (id, part) => { sessionStorage.setItem(OPEN_KEY, id); sessionStorage.setItem(PART_KEY, part); };

function classCard(item, { classes, access, teachers, subjects, reload }) {
  const accessPart = () => {
    const course = selectBox({ 'aria-label': 'Khóa học hoặc chuyên đề' }, access.options);
    const until = el('input', { type: 'date' });
    return [item.access.length === 0 ? alertBox('Lớp chưa được cấp môn, khóa hay chuyên đề nào, nên học sinh chưa mở được bài.') : el('ul', { class: 'row-list' }, item.access.map((rule) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, rule.course, el('p', {}, untilText(rule.expires_at))), revokeButton(rule, reload)))),
      el('div', { class: 'inline-form' }, field('Cấp thêm', course), field('Hết hạn', until, 'Để trống là không thời hạn'), actionButton('Cấp quyền', async () => { await access.grant(course.value, { classId: item.id, expiresAt: fromVietnamTime(until.value) }); reload(); }, { variant: 'button--small' }))];
  };
  const teacherPart = () => {
    const teacher = selectBox({}, teachers.map((person) => [person.user_id, person.full_name || person.email]));
    const subject = selectBox({}, subjects.map((entry) => [entry.code, entry.name]));
    return [item.teachers.length === 0 ? el('p', {}, 'Lớp chưa có giáo viên.') : el('ul', { class: 'row-list' }, item.teachers.map((entry) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, `${entry.name || 'Chưa đặt tên'}, ${entry.subject}`, el('p', {}, entry.can_assign ? 'Xem kết quả và giao bài' : 'Chỉ xem kết quả')),
      actionButton(entry.can_assign ? 'Bỏ quyền giao bài' : 'Cho giao bài', async () => { await admin.setCanAssign(entry.id, !entry.can_assign); reload(); }, { variant: 'button--small button--plain' }),
      actionButton('Bỏ phân công', async () => { await admin.removeTeacher(entry.id); reload(); }, { variant: 'button--small button--plain', confirm: { title: 'Bỏ phân công giáo viên?', body: 'Người này sẽ không xem được kết quả môn này của lớp. Bài đã giao vẫn giữ.' } })))),
    teachers.length === 0 ? el('p', { class: 'hint' }, 'Đặt vai trò giáo viên ở mục Tài khoản trước.') : el('div', { class: 'inline-form' }, field('Giáo viên', teacher), field('Môn', subject), actionButton('Phân công', async () => { await admin.assignTeacher(item.id, teacher.value, subject.value); reload(); }, { variant: 'button--small' }))];
  };
  const codePart = () => {
    const count = el('input', { type: 'number', min: 1, max: 100, value: 10 });
    const codes = el('div', { class: 'stack' });
    return [el('p', {}, `Còn ${item.unused_codes} mã học chưa dùng.`), el('div', { class: 'inline-form' }, field('Số mã', count), actionButton('Tạo mã học', async () => {
      const list = await admin.createCodes(item.id, Number(count.value), 30);
      codes.replaceChildren(alertBox('Chép các mã này ngay. Mỗi mã dùng một lần, hạn 30 ngày, và không xem lại được.'), el('textarea', { rows: Math.min(list.length + 1, 12), readonly: true, 'aria-label': 'Mã học mới' }, list.join('\n')));
    }, { variant: 'button--small' })), codes];
  };
  return el('section', { class: 'panel klass' }, el('h2', {}, `${item.name} (${item.year})`), ...innerTabs([
    ['hoc-sinh', `Học sinh (${item.students.length})`, () => [...memberList(item, classes, reload), importBox(reload)]], ['quyen', `Quyền học (${item.access.length})`, accessPart], ['giao-vien', `Giáo viên (${item.teachers.length})`, teacherPart],
    ['ma-hoc', 'Mã học', codePart], ['nhat-ky', 'Lịch sử lớp', () => historyBox({ classId: item.id }, { open: true })],
  ], sessionStorage.getItem(PART_KEY), (part) => sessionStorage.setItem(PART_KEY, part)));
}

/** usedCourses: hàm lấy các khóa chưa lưu trữ, dùng chung với các tab khác. */
export const classesTab = (usedCourses) => async (reload) => {
  const [classes, courses, subjects, teachers, attention] = await Promise.all([admin.listClasses(), usedCourses(), getVisibleSubjects(), admin.listTeachers(), admin.getAttention().catch(() => null)]);
  const access = await grantChoices(courses);
  const name = el('input', { type: 'text', placeholder: '12A1' });
  const now = new Date();
  const firstYear = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  const year = el('input', { type: 'text', value: `${firstYear}-${firstYear + 1}` });
  const body = el('div', {});
  const open = (id) => { sessionStorage.setItem(OPEN_KEY, id); body.replaceChildren(classCard(classes.find((item) => item.id === id), { classes, access, teachers, subjects, reload })); };
  const first = classes.find((item) => item.id === sessionStorage.getItem(OPEN_KEY)) ?? classes[0];
  if (first) open(first.id);
  const expiring = attention?.expiring ?? [];
  return [classes.length === 0 ? emptyState('Chưa có lớp nào', 'Tạo lớp đầu tiên ở bên dưới.') : null,
    expiring.length > 0 ? el('details', { class: 'panel fold-box expiring', open: true }, el('summary', {}, `Quyền hết hạn trong 7 ngày (${expiring.length})`), el('ul', { class: 'row-list' }, expiring.map((rule) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('b', {}, rule.class ? `Lớp ${rule.class}` : rule.student || 'Chưa đặt tên'), el('p', {}, `${rule.title}, hết hạn ${formatDateTime(rule.expires_at)}`)))))) : null,
    el('details', { class: 'panel fold-box', open: classes.length === 0 }, el('summary', {}, 'Tạo lớp mới'), el('div', { class: 'inline-form' }, field('Tên lớp', name), field('Năm học', year), actionButton('Tạo lớp', async () => { openClass(await admin.createClass(name.value, year.value), 'quyen'); reload(); }))),
    classes.length === 0 ? null : field('Đang xem lớp', selectBox({ onchange: (event) => open(event.target.value) }, classes.map((item) => [item.id, `${item.name} (${item.year}), ${item.students.length} học sinh${item.waiting > 0 ? `, ${item.waiting} đang chờ` : ''}`]), first.id)), body].filter(Boolean);
};
