/** Mục Tài khoản: mỗi người một dòng, mọi thao tác nằm trong khung chi tiết mở bằng nút Quản lý. */
import { el, icon } from '../components/dom.js';
import { actionButton, alertBox, badge, emptyState, field, selectBox } from '../components/ui.js';
import * as admin from '../repositories/admin-repository.js';
import { fromVietnamTime } from '../services/class-service.js';
import { formatDateTime } from '../services/format.js';
import { grantChoices, historyBox, revokeButton } from './admin-classes.js';

const PAGE = 25;
const ROLES = { student: 'Học sinh', teacher: 'Giáo viên', admin: 'Quản trị' };
const roleText = (person) => person.roles.map((role) => ROLES[role]).join(', ') || 'Chưa có vai trò';
const nameOf = (person) => person.full_name || 'Chưa đặt tên';
const statusBadge = (person) => (person.status === 'suspended' ? badge('Đang khóa', 'danger') : badge('Hoạt động', 'active'));
const part = (title, ...children) => el('section', {}, el('h3', {}, title), ...children);

/** Quyền qua lớp chỉ thu hồi được ở lớp. */
async function classAccess(person) {
  const { access, classes } = await admin.getPerson(person.user_id);
  const shared = access.filter((rule) => rule.class);
  return [part('Quyền qua lớp', shared.length === 0 ? el('p', {}, 'Không có.') : el('ul', { class: 'row-list' }, shared.map((rule) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, rule.title, el('p', {}, `Lớp ${rule.class}${rule.expires_at ? `, đến ${formatDateTime(rule.expires_at)}` : ''}${rule.active ? '' : ', đã hết hạn'}`)))))),
    part('Lớp đã ở', classes.length === 0 ? el('p', {}, 'Chưa vào lớp nào.') : el('ul', { class: 'row-list' }, classes.map((item) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, item.name, el('p', {}, `Từ ${formatDateTime(item.joined_at)}${item.left_at ? ` đến ${formatDateTime(item.left_at)}` : ''}`)))))),
    historyBox({ userId: person.user_id })];
}

/** refresh: tải lại danh sách phía sau rồi trả về dữ liệu mới của người đang mở. */
function openPerson(first, access, refresh) {
  const body = el('div', { class: 'stack' });
  const close = el('button', { type: 'button', class: 'icon-button', 'aria-label': 'Đóng', onclick: () => dialog.close() }, icon('close'));
  const dialog = el('dialog', { class: 'side-sheet', 'aria-label': `Quản lý ${nameOf(first)}`, onclose: () => dialog.remove(), onclick: (event) => { if (event.target === dialog) dialog.close(); } }, el('div', { class: 'side-sheet__inner' }, el('div', { class: 'side-sheet__head' }, el('h2', {}, nameOf(first)), close), body));
  const draw = (person) => {
    const reload = async () => { const next = await refresh(person.user_id); if (next) draw(next); else dialog.close(); };
    const isTeacher = person.roles.includes('teacher');
    const course = selectBox({ 'aria-label': `Quyền cho ${person.full_name}` }, access.options);
    const until = el('input', { type: 'date' });
    const shared = el('div', { class: 'stack' }, el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    classAccess(person).then((nodes) => shared.replaceChildren(...nodes), (error) => shared.replaceChildren(alertBox(error.message, 'error')));
    body.replaceChildren(el('dl', { class: 'facts' }, [['Email', person.email ?? 'Không có'], ['Lớp', person.classes.join(', ') || 'Chưa vào lớp'], ['Vai trò', roleText(person)], ['Trạng thái', statusBadge(person)]].map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
      el('div', { class: 'button-row' }, actionButton(isTeacher ? 'Bỏ vai trò giáo viên' : 'Đặt làm giáo viên', async () => { await admin.setTeacher(person.user_id, !isTeacher); await reload(); }, { variant: 'button--small button--plain' }),
        person.roles.includes('admin') ? null : actionButton(person.status === 'active' ? 'Khóa tài khoản' : 'Mở lại', async () => { await admin.setPersonStatus(person.user_id, person.status === 'active' ? 'suspended' : 'active'); await reload(); }, { variant: 'button--small button--plain', confirm: person.status === 'active' ? { title: 'Khóa tài khoản?', body: 'Người này sẽ không xem được học liệu cho tới khi bạn mở lại.' } : undefined })),
      part(`Quyền cấp riêng (${person.access.length})`, person.access.length === 0 ? el('p', {}, 'Chưa cấp riêng quyền nào.') : el('ul', { class: 'row-list' }, person.access.map((rule) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, rule.title, rule.expires_at ? el('p', {}, `Đến ${formatDateTime(rule.expires_at)}`) : null), revokeButton(rule, reload)))),
        access.options.length === 0 ? null : el('div', { class: 'inline-form' }, course, field('Hết hạn (để trống là không hạn)', until), actionButton('Cấp quyền', async () => { await access.grant(course.value, { studentId: person.user_id, expiresAt: fromVietnamTime(until.value) }); await reload(); }, { variant: 'button--small', confirm: { title: 'Cấp quyền cho riêng người này?', body: 'Để trống ngày hết hạn thì quyền không có thời hạn.' } }))),
      shared);
  };
  draw(first);
  document.body.append(dialog);
  dialog.showModal();
}

/** usedCourses: hàm lấy các khóa chưa lưu trữ. */
export const peopleTab = (usedCourses) => async () => {
  const list = el('div', {});
  const access = await grantChoices(await usedCourses());
  let search = ''; let offset = 0; let timer;
  const load = async () => {
    const page = await admin.listPeople(search, offset);
    const move = (step) => { offset += step; show(); };
    list.replaceChildren(...(page.total === 0 ? [emptyState('Không tìm thấy tài khoản')] : [
      el('div', { class: 'table-scroll table-cards' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, ['Tên', 'Email', 'Lớp', 'Vai trò', 'Trạng thái', ''].map((label) => el('th', { scope: 'col' }, label)))),
        el('tbody', {}, page.items.map((person) => el('tr', {}, el('th', { scope: 'row' }, nameOf(person)), el('td', { 'data-label': 'Email' }, person.email ?? 'Không có'), el('td', { 'data-label': 'Lớp' }, person.classes.join(', ') || 'Chưa vào lớp'), el('td', { 'data-label': 'Vai trò' }, roleText(person)), el('td', { 'data-label': 'Trạng thái' }, statusBadge(person)),
          el('td', {}, el('button', { type: 'button', class: 'button button--small button--plain', 'aria-label': `Quản lý ${nameOf(person)}`, onclick: () => openPerson(person, access, async (id) => (await load()).find((item) => item.user_id === id)) }, 'Quản lý'))))))),
      page.total > PAGE ? el('div', { class: 'pager' }, el('button', { type: 'button', class: 'button button--plain', disabled: offset === 0, onclick: () => move(-PAGE) }, 'Trang trước'), el('span', {}, `${offset + 1} đến ${offset + page.items.length} trong ${page.total}`),
        el('button', { type: 'button', class: 'button button--plain', disabled: offset + PAGE >= page.total, onclick: () => move(PAGE) }, 'Trang sau')) : el('p', { class: 'hint' }, `${page.total} tài khoản`)]));
    return page.items;
  };
  const show = () => load().catch((error) => { if (error.status === undefined) console.error(error); list.replaceChildren(alertBox(error.message, 'error')); });
  await load();
  return [el('input', { class: 'search', type: 'search', placeholder: 'Tìm theo tên hoặc email', 'aria-label': 'Tìm tài khoản', oninput: (event) => { clearTimeout(timer); timer = setTimeout(() => { search = event.target.value; offset = 0; show(); }, 300); } }), list];
};
