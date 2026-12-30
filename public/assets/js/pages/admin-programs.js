/** Mục TSA, HSA của quản trị: bật tắt kỳ thi, mở đề trọn bộ, đặt đề miễn phí. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, badge } from '../components/ui.js';
import { programByCode } from '../config/programs.js';
import { listAdminPrograms, setFreeSet, setProgramStatus, setSetStatus } from '../repositories/program-repository.js';
import { examSetPath, programPath } from '../services/navigation.js';

const STATES = { hidden: ['Đang ẩn', ''], coming_soon: ['Đang chuẩn bị', 'doing'], active: ['Đang mở', 'active'] };
const SET_STATES = { draft: ['Nháp', ''], admin_only: ['Chỉ quản trị viên', 'doing'], published: ['Đang mở', 'active'], archived: ['Đã cất', ''] };
const small = 'button--small button--plain';

export const programsTab = async (reload) => {
  const list = await listAdminPrograms();
  const act = (work) => async () => { await work(); await reload(); };
  const switches = (program) => [
    ['hidden', 'Ẩn', { title: `Ẩn ${program.name}?`, body: 'Học sinh không thấy và không bắt đầu được bài mới. Bài đang làm vẫn nộp được.' }],
    ['coming_soon', 'Hiện "Đang chuẩn bị"', { title: `Báo ${program.name} đang chuẩn bị?`, body: 'Mọi người thấy tên kỳ thi, ngày thi và cấu trúc đề, chưa vào được.' }],
    ['active', 'Mở cho học sinh', { title: `Mở ${program.name}?`, body: 'Mục TSA, HSA hiện trên website. Học sinh có gói vào được các đề đang mở; đề miễn phí thì ai đăng nhập cũng làm được.' }],
  ].filter(([status]) => status !== program.status).map(([status, label, confirm]) => actionButton(label, act(() => setProgramStatus(program.code, status)), { variant: status === 'active' ? 'button--small' : small, confirm }));
  const setRow = (set) => el('li', { class: 'row', 'data-set': set.code }, el('div', { class: 'row__body' }, el('h3', {}, set.title), set.problems.length > 0 && set.status !== 'archived' ? el('p', {}, `Chưa mở được: ${set.problems.join('; ')}.`) : null),
    set.free ? badge('Miễn phí', 'active') : null, badge(...SET_STATES[set.status]),
    el('div', { class: 'intro__actions' }, ['admin_only', 'published'].includes(set.status) ? el('a', { class: `button ${small}`, href: siteUrl(examSetPath(set.code)) }, 'Làm thử') : null,
      set.status === 'published' ? actionButton('Đóng', act(() => setSetStatus(set.code, 'draft')), { variant: small })
        : set.problems.length === 0 && set.status !== 'archived' ? actionButton('Mở', act(() => setSetStatus(set.code, 'published')), { variant: small, confirm: { title: `Mở ${set.title}?`, body: 'Học sinh có gói thi được cả bộ này.' } }) : null,
      set.status === 'published' ? actionButton(set.free ? 'Bỏ miễn phí' : 'Cho miễn phí', act(() => setFreeSet(set.code, !set.free)), { variant: small, confirm: set.free ? undefined : { title: 'Cho làm miễn phí?', body: 'Mọi tài khoản đăng nhập làm được đề này mà không cần gói.' } }) : null));
  return list.map((program) => el('section', { class: 'panel', 'data-program': program.code }, el('h2', {}, `${program.name}: ${programByCode(program.code)?.fullName ?? ''} `, badge(...STATES[program.status])),
    el('div', { class: 'intro__actions' }, switches(program), program.parts.length > 0 ? el('a', { class: `button ${small}`, href: siteUrl(programPath(program.code)) }, 'Xem trang') : null),
    program.parts.length > 0 ? el('p', {}, `Đề từng phần đang mở: ${program.parts.map((part) => `${part.name} ${part.open}/${part.total}`).join('; ')}.`) : el('p', { class: 'hint' }, 'Chưa có phần thi nào.'),
    program.sets.length > 0 ? el('ul', { class: 'row-list' }, program.sets.map(setRow)) : null));
};
