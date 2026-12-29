/** Tab Quản lý học liệu: chọn môn, chuyên đề hoặc đề luyện, xem tình trạng từng đề, phát hành và lưu trữ nhiều đề một lần. */
import { el, icon, siteUrl } from '../components/dom.js';
import { alertBox, askConfirm, actionButton, emptyState, field, selectBox } from '../components/ui.js';
import { libraryReport } from './admin-library-report.js';
import { freeExamsPanel } from './admin-free.js';
import * as admin from '../repositories/admin-repository.js';
import { formatNumber } from '../services/format.js';
import { LIBRARY_STATES, libraryLabels, RELEASE_ACTIONS, releasedWarning } from '../services/library-service.js';
import { adminExamPath, adminReadingPath, reviewPath } from '../services/navigation.js';
import { getVisibleSubjects } from '../services/subject-service.js';

const PAGE = 20;
const CHUNK = 10;
const FILTER_KEY = 'on-thi-loc-hoc-lieu';
const ICONS = { ok: 'check', none: 'dash', unknown: 'question', wait: 'clock', bad: 'cross' };
const MEANING = { ok: 'đạt', none: 'không áp dụng', unknown: 'chưa kiểm tra', wait: 'chờ duyệt', bad: 'có lỗi' };

const isReading = (item) => item.engine === 'reading';
const unitPath = (item, question) => (isReading(item) ? adminReadingPath(item.code, question) : question ? reviewPath(question) : adminExamPath(item.code));

const labelChip = (item, label) => {
  const content = [icon(ICONS[label.state], 'icon icon--tiny'), `${label.label}: ${label.text}`];
  const title = label.detail || MEANING[label.state];
  return el('li', {}, ['ok', 'none'].includes(label.state) ? el('span', { class: 'state-label', 'data-state': label.state, title }, content)
    : el('a', { class: 'state-label', 'data-state': label.state, title, href: siteUrl(unitPath(item, label.first)) }, content));
};

/** Chọn sẵn môn và đề chờ xử lý trước khi mở mục này. */
export const openLibrary = (subject) => sessionStorage.setItem(FILTER_KEY, JSON.stringify({ subject, kind: 'exam', state: 'todo' }));

function unitRow(item, box) {
  const warning = releasedWarning(item);
  return el('li', { class: 'unit' }, el('label', { class: 'unit__pick' }, box, el('span', { class: 'visually-hidden' }, `Chọn ${item.title}`)),
    el('div', { class: 'unit__body' }, el('h3', {}, el('a', { href: siteUrl(unitPath(item)) }, item.title)),
      el('p', { class: 'hint' }, `${item.code}, ${item.course}, ${formatNumber(item.questions)} câu, phiên bản ${item.version}`),
      el('ul', { class: 'state-labels' }, libraryLabels(item).map((label) => labelChip(item, label)),
        el('li', {}, el('span', { class: 'state-label', 'data-state': item.state === 'released' ? 'ok' : 'none' }, icon(item.state === 'released' ? 'check' : 'dash', 'icon icon--tiny'),
          `Phát hành: ${{ todo: 'chưa', ready: 'chưa', released: 'đang mở', admin_only: 'chỉ quản trị viên', archived: 'đã lưu trữ' }[item.state]}`))),
      warning ? el('p', { class: `alert alert--${warning.isBroken ? 'error' : 'warning'}` }, warning.text, ' ', el('a', { href: siteUrl(unitPath(item, warning.first)) }, 'Xem xét')) : null,
      item.state === 'released' && !item.course_open ? el('p', { class: 'hint' }, 'Khóa học đang đóng nên học sinh chưa thấy.') : null));
}

/** Bước 1 xem trước trên máy chủ, bước 2 mới ghi. Đề không đạt được bỏ qua kèm lý do. */
async function runRelease(action, chosen) {
  const { label } = RELEASE_ACTIONS[action];
  const titles = new Map(chosen.map((item) => [item.id, item.title]));
  const picks = chosen.map(({ id, mark }) => ({ id, mark }));
  // Máy chủ kiểm tra từng câu của từng đề, nên gửi từng nhóm nhỏ.
  const send = async (rows, apply) => {
    const done = [];
    for (let from = 0; from < rows.length; from += CHUNK) done.push(...await admin.releaseUnits(rows.slice(from, from + CHUNK), action, apply));
    return done;
  };
  const preview = await send(picks, false);
  const fine = preview.filter((row) => row.ok);
  const skipped = preview.filter((row) => !row.ok);
  const skippedList = (list) => (list.length === 0 ? null : [el('p', {}, `Bỏ qua ${list.length}:`), el('ul', { class: 'dialog__list' }, list.map((row) => el('li', {}, el('b', {}, titles.get(row.id) ?? row.id), `: ${row.reason}`)))]);
  const body = el('div', {}, el('p', {}, fine.length === 0 ? 'Không có mục nào đủ điều kiện.' : `${fine.length}/${chosen.length} mục đủ điều kiện.`),
    action === 'publish' && fine.length > 0 ? el('p', {}, 'Học sinh có quyền học sẽ làm được ngay khi khóa học đang mở.') : null, skippedList(skipped));
  const accepted = await askConfirm({ title: `${label} ${chosen.length} mục đã chọn?`, body, accept: fine.length === 0 ? 'Đã hiểu' : `${label} ${fine.length} mục` });
  if (!accepted || fine.length === 0) return null;
  const result = await send(picks.filter(({ id }) => fine.some((row) => row.id === id)), true);
  const failed = result.filter((row) => !row.ok);
  return el('div', { class: `alert alert--${failed.length > 0 ? 'warning' : 'success'}`, role: 'status' }, el('p', {}, `${result.length - failed.length} mục ${RELEASE_ACTIONS[action].done}.`), skippedList(failed));
}

export async function libraryTab() {
  const subjects = await getVisibleSubjects();
  const filter = { subject: subjects[0].code, kind: 'topic', state: 'todo', search: '', offset: 0, ...JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? '{}') };
  const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Trạng thái' });
  const list = el('div', {});
  const report = libraryReport();
  let ticket = 0;

  const load = async (message = null) => {
    sessionStorage.setItem(FILTER_KEY, JSON.stringify(filter));
    const mine = ++ticket;
    list.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang kiểm tra học liệu…'));
    try {
      const page = await admin.listLibrary(filter);
      if (mine === ticket) draw(page, message); // bỏ kết quả của bộ lọc cũ về muộn
    } catch (error) {
      if (mine === ticket) list.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  const set = (changes) => { Object.assign(filter, { offset: 0 }, changes); load(); };

  /** Mở cả môn: gom đủ các trang của đúng môn và loại đang chọn, không theo ô tìm kiếm. */
  const openWholeSubject = async () => {
    const items = [];
    for (let page; !page || items.length < page.total && page.items.length > 0;) items.push(...(page = await admin.listLibrary({ ...filter, search: '', offset: items.length })).items);
    const report = await runRelease('publish', items);
    if (report) await load(report);
  };

  const draw = (page, message) => {
    tabs.replaceChildren(...LIBRARY_STATES.map(([state, label]) => el('button', { type: 'button', 'aria-pressed': String(state === filter.state), onclick: () => set({ state }) }, `${label} (${page.counts[state]})`)));
    const boxes = page.items.map((item) => [item, el('input', { type: 'checkbox' })]);
    const chosen = () => boxes.filter(([, box]) => box.checked).map(([item]) => item);
    const all = el('input', { type: 'checkbox', onchange: () => { for (const [, box] of boxes) box.checked = all.checked; count(); } });
    const status = el('span', { class: 'hint', role: 'status' });
    const count = () => { status.textContent = `Đang chọn ${chosen().length}`; all.checked = chosen().length === boxes.length; };
    const actions = Object.entries(RELEASE_ACTIONS).filter(([, action]) => action.states.includes(filter.state)).map(([key, action]) => actionButton(action.label, async () => {
      if (chosen().length === 0) throw new Error('Bạn chọn ít nhất một mục');
      const report = await runRelease(key, chosen());
      if (report) await load(report);
    }, { variant: `button--small${key === 'publish' ? '' : ' button--plain'}` }));
    if (filter.state === 'admin_only') actions.push(actionButton(`Mở cả môn (${page.counts.admin_only} mục)`, openWholeSubject, { variant: 'button--small button--plain' }));
    list.replaceChildren(...[message, page.total === 0 ? emptyState(filter.search ? 'Không có mục nào khớp' : 'Không có mục nào ở trạng thái này') : [
      el('div', { class: 'bulk' }, el('label', { class: 'check' }, all, el('span', {}, 'Chọn cả trang')), status, actions),
      el('ul', { class: 'units', onchange: count }, boxes.map(([item, box]) => unitRow(item, box))),
      el('div', { class: 'pager' }, el('button', { type: 'button', class: 'button button--plain', disabled: filter.offset === 0, onclick: () => { filter.offset -= PAGE; load(); } }, 'Trang trước'),
        el('span', {}, `${filter.offset + 1} đến ${filter.offset + page.items.length} trong ${page.total}`),
        el('button', { type: 'button', class: 'button button--plain', disabled: filter.offset + page.items.length >= page.total, onclick: () => { filter.offset += PAGE; load(); } }, 'Trang sau'))]].flat().filter(Boolean));
    if (page.total > 0) count();
  };

  let timer;
  load();
  report.show(filter.subject);
  return [freeExamsPanel(), el('p', { class: 'hint' }, 'Duyệt và phát hành là hai bước riêng: duyệt trong từng câu, phát hành ở đây. Mục "Chỉ quản trị viên" không hiện với học sinh, kể cả khi có đường dẫn. Máy chủ kiểm tra lại mọi điều kiện trước khi mở.'),
    el('div', { class: 'filters filters--grid' }, field('Môn', selectBox({ onchange: (event) => { report.show(event.target.value); set({ subject: event.target.value }); } }, subjects.map((subject) => [subject.code, subject.name]), filter.subject)),
      field('Loại', selectBox({ onchange: (event) => set({ kind: event.target.value }) }, [['topic', 'Chuyên đề'], ['exam', 'Đề luyện']], filter.kind)),
      field('Tìm', el('input', { type: 'search', value: filter.search, placeholder: 'Mã hoặc tên', oninput: (event) => { clearTimeout(timer); timer = setTimeout(() => set({ search: event.target.value }), 400); } }))), report.node, tabs, list];
}
