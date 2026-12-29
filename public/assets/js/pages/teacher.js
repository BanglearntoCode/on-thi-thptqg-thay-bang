/** Kết quả lớp và giao bài, dành cho giáo viên được phân công. teacher/index.html?lop=<id>&mon=<mã>#bao-cao */
import { el, icon, siteUrl } from '../components/dom.js';
import { statsView } from '../components/study-stats.js';
import { actionButton, alertBox, askConfirm, badge, download, emptyState, field, hashPages, selectBox } from '../components/ui.js';
import { getClassBoard, getClassFocus, getClassStats, getMyLearning, getTaskChoices, getTaskReadiness, listClassTasks, listTeacherClasses, saveTask, setTaskStatus } from '../repositories/learning-repository.js';
import { ApiError } from '../repositories/supabase-client.js';
import { blockedText, cellStatus, countStates, fromVietnamTime, LATE_RULES, taskStatus, toCsv, toVietnamInput } from '../services/class-service.js';
import { classNumbers, needAttention, scoreTable, soonText } from '../services/class-overview.js';
import { formatDateTime, formatNumber, tidyTitle } from '../services/format.js';
import { readingResultPath, resultPath } from '../services/navigation.js';
import { attemptCounts, averageText, dayRange } from '../services/stats-service.js';
import { getVisibleSubjects } from '../services/subject-service.js';
import { openArea, params, runPage, section, setQuery, setTitle } from './shell.js';

const resultLink = ({ engine, attempt_id: id }, text) => (id ? el('a', { href: siteUrl(engine === 'reading' ? readingResultPath(id) : resultPath(id)) }, text) : text);
/** Mọi bài đã nộp của một mục, để xem được cả các lần trước. Chỉ một bài thì tên mục đã là liên kết. */
const attemptLinks = (cell) => (cell.submitted.length < 2 ? null : el('p', {}, cell.submitted.flatMap((item, index) => [index > 0 ? ', ' : '', resultLink({ engine: cell.engine, attempt_id: item.id }, `lần ${index + 1}: ${item.score === null ? 'chờ điểm' : `${formatNumber(item.score)}/10`}`)])));
const nameOf = (student) => student.name || 'Chưa đặt tên';

const tile = (name, label, value, note, warn = false) => el('div', { class: `tile ${warn ? 'tile--warn' : ''}`.trim() }, icon(name), el('dt', {}, label), el('dd', { class: 'tile__value' }, value), note ? el('dd', { class: 'tile__note' }, note) : null);
const tiles = (board, tasks) => {
  const { students, worked, idle, soon } = classNumbers(board, tasks);
  return el('dl', { class: 'tiles' }, tile('people', 'Sĩ số', students), tile('task-done', 'Đã làm bài', `${worked}/${students}`), tile('deadline', 'Bài sắp hết hạn', soon === null ? '?' : soon.length, soonText(soon), soon?.length > 0), tile('warning', 'Chưa làm bài', idle, null, idle > 0));
};

/** Chuyên đề chọn sẵn khi bấm Giao bài ở phần Cả lớp hay sai. */
let wantedResource = null;
const SHOWN = 5;
/** Mỗi em một dòng kèm lý do. Bấm Xem bài làm thì mở đúng em đó ở phần dưới. */
function attentionBox(data, openStudent) {
  const { students, noData, enough } = needAttention(data);
  const row = ({ student, reasons }) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('b', {}, nameOf(student)), el('ul', { class: 'reasons' }, reasons.map((reason) => el('li', {}, badge(reason.label, { late: 'danger', idle: 'doing' }[reason.kind]), ` ${reason.text}`)))),
    el('button', { type: 'button', class: 'button button--small button--plain', 'aria-label': `Xem bài làm của ${nameOf(student)}`, onclick: () => openStudent(student.id) }, 'Xem bài làm'));
  return el('section', { class: 'panel attention' }, el('h2', {}, `Cần quan tâm (${students.length})`),
    students.length === 0 ? el('p', {}, 'Không có em nào nghỉ học lâu, quá hạn, giảm điểm hay yếu dạng nào.') : el('ul', { class: 'row-list' }, students.slice(0, SHOWN).map(row)),
    students.length > SHOWN ? el('p', { class: 'hint' }, `Đang hiện ${SHOWN} em cần xem trước. Các em khác xem ở phần Theo học sinh.`) : null,
    data.tasks === null ? el('p', { class: 'hint' }, 'Chưa tải được bài giao nên chưa xét quá hạn.') : null,
    noData > 0 ? el('p', { class: 'hint' }, `${noData} em chưa đủ dữ liệu để xét dạng yếu, cần ít nhất ${enough} lần trả lời ở một dạng.`) : null);
}

/** Dạng cả lớp đạt điểm thấp nhất trong 30 ngày. Nút giao bài chỉ có khi giáo viên được giao và dạng đó có chuyên đề đang mở. */
function mistakesBox({ mistakes }, choices) {
  if (mistakes.length === 0) return null;
  const open = new Set(choices.map((item) => item.resource_id));
  return el('section', { class: 'panel' }, el('h2', {}, 'Cả lớp hay sai'), el('ul', { class: 'row-list' }, mistakes.map((item) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('b', {}, tidyTitle(item.title)),
    el('p', {}, `Đạt ${Math.floor(item.share * 100)}% số điểm trong ${item.answered} lần trả lời, ${item.wrong_students}/${item.students} em có câu sai.`)),
  open.has(item.resource_id) ? el('button', { type: 'button', class: 'button button--small button--plain', 'aria-label': `Giao bài ${tidyTitle(item.title)}`, onclick: () => { wantedResource = item.resource_id; location.hash = 'giao-bai'; } }, 'Giao bài') : null))), el('p', { class: 'hint' }, 'Tính trong 30 ngày qua.'));
}

/** Bảng học sinh x bài. Cột tên đứng yên khi cuộn ngang. */
function scoreGrid(board, tasks) {
  const host = el('div', {});
  const draw = (showAll) => {
    const { resources, rows, hidden } = scoreTable(board, tasks, showAll);
    host.replaceChildren(...[resources.length === 0 ? emptyState('Chưa có bài nào được làm hoặc được giao') : [
      el('ul', { class: 'legend', 'aria-label': 'Chú thích màu' }, [['high', 'Từ 8 điểm'], ['middle', 'Từ 5 đến dưới 8'], ['low', 'Dưới 5'], ['pending', 'Chờ điểm, đang làm'], ['todo', 'Chưa làm']].map(([band, text]) => el('li', {}, el('span', { class: 'score-cell', 'data-band': band }, { high: '8+', middle: '5+', low: '<5', pending: '…', todo: '–' }[band]), text))),
      el('div', { class: 'score-scroll', tabindex: '0', role: 'region', 'aria-label': 'Bảng điểm học sinh theo bài, cuộn ngang để xem thêm' }, el('table', { class: 'score-table' }, el('caption', { class: 'visually-hidden' }, 'Điểm cao nhất của từng học sinh ở từng bài'),
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Học sinh'), resources.map((item) => el('th', { scope: 'col' }, tidyTitle(item.title))))),
        el('tbody', {}, rows.map(({ student, cells }) => el('tr', {}, el('th', { scope: 'row' }, nameOf(student)), cells.map(({ cell, state, band }) => el('td', {}, el('span', { class: 'score-cell', 'data-band': band },
          state === 'todo' ? [el('span', { 'aria-hidden': 'true' }, '–'), el('span', { class: 'visually-hidden' }, 'Chưa làm')] : state === 'graded' ? resultLink(cell, formatNumber(cell.best)) : state === 'pending' ? resultLink(cell, 'Chờ điểm') : 'Đang làm'))))))))].flat(),
    hidden > 0 ? el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: showAll, onchange: (event) => { draw(event.target.checked); host.querySelector('input').focus(); } }), el('span', {}, `Hiện cả ${hidden} mục chưa ai làm và chưa giao`)) : null].flat().filter(Boolean));
  };
  draw(false);
  return host;
}

/** Báo cáo: theo học sinh, hoặc theo từng chuyên đề, đề. Mọi số từ class_board và class_stats, cùng định nghĩa với trang học sinh. */
async function reportTab({ klass, subject, canAssign }) {
  const period = selectBox({}, [['', 'Mọi lúc'], ['7', '7 ngày qua'], ['30', '30 ngày qua']]);
  const kind = selectBox({}, [['table', 'Bảng điểm'], ['student', 'Theo học sinh'], ['topic', 'Theo chuyên đề'], ['exam', 'Theo đề luyện']]);
  const body = el('div', { 'aria-live': 'polite' });
  const top = el('div', { class: 'stack', 'aria-live': 'polite' });
  let board; let stats; let tasks; let focus; let choices = [];
  const cellsOf = (key, value) => board.cells.filter((cell) => cell[key] === value);

  const byStudent = () => el('div', { class: 'students' }, stats.map((student) => {
    const mine = cellsOf('student', student.id);
    const titles = new Map(board.resources.map((item) => [item.resource_id, item.title]));
    const total = mine.reduce((sum, cell) => sum + cell.attempts, 0);
    const detail = el('div', {});
    return el('details', { class: 'student', 'data-student': student.id, ontoggle: (event) => { if (event.target.open && detail.children.length === 0) detail.append(...(total === 0 ? [el('p', {}, 'Chưa có lượt làm trong khoảng này.')] : [
      el('ul', { class: 'row-list' }, mine.map((cell) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, resultLink(cell, tidyTitle(titles.get(cell.resource))), el('p', {}, `${cell.attempts} lượt${cell.last_at ? `, nộp gần nhất ${formatDateTime(cell.last_at)}` : ''}`), attemptLinks(cell)), badge(cellStatus(cell).text, cellStatus(cell).kind)))), statsView(student.stats, subject)])); } },
    el('summary', {}, el('b', {}, nameOf(student)), ` ${total} lượt. Đề luyện: ${averageText(student.stats.attempts.exam)}`), detail);
  }));
  const byResource = (type) => {
    const list = board.resources.filter((item) => item.resource_id.split(':')[1] === type);
    return list.length === 0 ? emptyState('Chưa có mục nào được mở') : el('div', { class: 'students' }, list.map((item) => {
      const cells = new Map(cellsOf('resource', item.resource_id).map((cell) => [cell.student, cell]));
      const states = board.students.map((student) => ({ student, cell: cells.get(student.id), ...cellStatus(cells.get(student.id)) }));
      return el('details', { class: 'student' }, el('summary', {}, el('b', {}, tidyTitle(item.title)), ` ${countStates(states)}`),
        el('ul', { class: 'row-list' }, states.map(({ student, cell, text, kind: color }) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, cell ? resultLink(cell, nameOf(student)) : nameOf(student), cell ? el('p', {}, `${cell.attempts} lượt`) : null, cell ? attemptLinks(cell) : null), badge(text, color)))));
    }));
  };
  const draw = () => {
    if (board.students.length === 0) { top.replaceChildren(); body.replaceChildren(emptyState('Lớp chưa có học sinh')); return; }
    const attempts = board.cells.reduce((sum, cell) => sum + cell.attempts, 0);
    const worked = new Set(board.cells.map((cell) => cell.student)).size;
    body.replaceChildren(el('p', {}, `Sĩ số ${board.students.length}, ${worked} học sinh đã làm bài, tổng ${attempts} lượt.`), kind.value === 'table' ? scoreGrid(board, tasks) : kind.value === 'student' ? byStudent() : byResource(kind.value));
  };
  const openStudent = (id) => {
    kind.value = 'student';
    draw();
    const box = body.querySelector(`[data-student='${id}']`);
    box.open = true;
    box.scrollIntoView({ block: 'start' });
    box.querySelector('summary').focus({ preventScroll: true });
  };
  const load = async () => {
    body.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    try {
      const range = dayRange(period.value);
      const [first, second, third, fourth] = await Promise.all([getClassBoard(klass.id, subject, range), getClassStats(klass.id, subject, range), listClassTasks(klass.id, subject).catch(() => null), getClassFocus(klass.id, subject).catch(() => null)]);
      board = first; stats = second.students; tasks = third; focus = fourth;
      if (canAssign && focus?.mistakes.length > 0) choices = await getTaskChoices(klass.id, subject).catch(() => []);
      top.replaceChildren(...(board.students.length > 0 ? [tiles(board, tasks), attentionBox({ board, stats, tasks, focus }, openStudent), focus ? mistakesBox(focus, choices) : null].filter(Boolean) : []));
      draw();
    } catch (error) {
      top.replaceChildren();
      body.replaceChildren(alertBox(error.message, 'error'), el('button', { type: 'button', class: 'button', onclick: load }, 'Thử lại'));
    }
  };
  period.addEventListener('change', load);
  kind.addEventListener('change', draw);
  await load();
  const save = () => download(`ket-qua-${klass.name}-${subject}.csv`, toCsv([['ten', 'muc', 'trang_thai', 'so_luot', 'diem_cao_nhat', 'nop_gan_nhat'],
    ...board.students.flatMap((student) => board.resources.map((item) => { const cell = board.cells.find((entry) => entry.student === student.id && entry.resource === item.resource_id);
      return [nameOf(student), item.title, { todo: 'Chưa làm', in_progress: 'Đang làm', pending: 'Chờ điểm', graded: 'Đã nộp' }[cellStatus(cell).state], cell?.attempts ?? 0, cell?.best ?? '', formatDateTime(cell?.last_at)]; }))]));
  return [top, el('div', { class: 'filters' }, field('Xem', kind), field('Thời gian', period), el('button', { type: 'button', class: 'button button--plain', onclick: () => board && save() }, 'Tải bảng CSV')), body];
}

/** Đổi lịch của bài đã giao, hoặc giao bài mới. Xem trước học sinh chưa làm được rồi mới giao. */
function taskForm({ klass, choices = [], wanted = null, task, done }) {
  const id = task?.id ?? crypto.randomUUID(); // bấm giao hai lần vẫn là một bài giao
  const now = Date.now();
  const groups = [['Chuyên đề', 'topic'], ['Đề luyện', 'exam']].map(([label, type]) => [label, choices.filter((item) => item.resource_id.split(':')[1] === type)]).filter(([, items]) => items.length > 0);
  const resource = task ? null : el('select', {}, groups.map(([label, items]) => el('optgroup', { label }, items.map((item) => el('option', { value: item.resource_id, selected: item.resource_id === wanted }, tidyTitle(item.title))))));
  const opens = el('input', { type: 'datetime-local', required: true, value: toVietnamInput(task?.opens_at ?? now) });
  const due = el('input', { type: 'datetime-local', required: true, value: toVietnamInput(task?.due_at ?? now + 7 * 86_400_000) });
  const late = selectBox({}, [['block', 'Không nhận lượt mới sau hạn'], ['allow', 'Vẫn nhận, ghi là nộp muộn']], task?.late ?? 'block');
  const rule = el('small', {}, LATE_RULES[late.value]);
  late.addEventListener('change', () => { rule.textContent = LATE_RULES[late.value]; });
  const note = el('textarea', { rows: 2, maxlength: 1000 }, task?.note ?? '');
  const submit = async () => {
    const target = task?.resource_id ?? resource.value;
    if (!opens.value || !due.value) throw new Error('Chọn giờ mở và hạn nộp');
    if (due.value <= opens.value) throw new Error('Hạn nộp phải sau giờ mở');
    const { students, blocked } = await getTaskReadiness(klass.id, target);
    const lines = blockedText(blocked);
    const yes = await askConfirm({ title: task ? 'Đổi lịch bài giao?' : `Giao bài cho ${students} học sinh lớp ${klass.name}?`, accept: task ? 'Đổi lịch' : 'Giao bài', body: el('div', { class: 'stack' },
      el('p', {}, `${task?.title ?? resource.selectedOptions[0].textContent}. Hạn nộp ${formatDateTime(fromVietnamTime(due.value))}, giờ Việt Nam.`), el('p', {}, LATE_RULES[late.value]),
      el('p', {}, 'Mỗi lượt làm vẫn tính vào 15 lượt của bài. Chỉ lượt bắt đầu sau giờ mở mới tính cho bài giao.'),
      lines.length > 0 ? el('div', { class: 'alert alert--warning' }, el('p', {}, `${blocked.length}/${students} học sinh hiện chưa làm được bài này. Giao bài không tự cấp quyền.`), el('ul', {}, lines.map((line) => el('li', {}, line)))) : el('p', {}, 'Mọi học sinh trong lớp đều làm được bài này.')) });
    if (!yes) return;
    await saveTask({ id, classId: klass.id, resource: target, opensAt: fromVietnamTime(opens.value), dueAt: fromVietnamTime(due.value), late: late.value, note: note.value });
    done();
  };
  return el('div', { class: 'form form--wide' }, resource ? field('Bài', resource) : null, field('Giờ mở', opens, 'Giờ Việt Nam'), field('Hạn nộp', due, 'Giờ Việt Nam'), el('label', { class: 'field' }, el('span', {}, 'Nộp muộn'), late, rule), field('Lời dặn', note), actionButton(task ? 'Lưu lịch mới' : 'Xem trước và giao', submit));
}

async function tasksTab({ klass, subject, canAssign }, reload) {
  const wanted = wantedResource;
  wantedResource = null;
  const [tasks, choices] = await Promise.all([listClassTasks(klass.id, subject), canAssign ? getTaskChoices(klass.id, subject) : []]);
  return [canAssign ? el('details', { class: 'panel fold-box', open: Boolean(wanted) }, el('summary', {}, 'Giao bài mới'), choices.length === 0 ? el('p', {}, 'Môn này chưa có bài nào được phát hành.') : taskForm({ klass, choices, wanted, done: reload }))
    : el('p', { class: 'hint' }, 'Bạn xem được bài đã giao. Muốn giao bài, nhờ quản trị bật quyền giao bài cho bạn ở lớp này.'),
  tasks.length === 0 ? emptyState('Chưa giao bài nào') : el('div', { class: 'students' }, tasks.map((task) => el('details', { class: 'student' },
    el('summary', {}, el('b', {}, tidyTitle(task.title)), task.status === 'archived' ? ' (đã ngừng giao)' : '', ` Hạn ${formatDateTime(task.due_at)}. ${countStates(task.students)}`),
    el('p', {}, `Mở lúc ${formatDateTime(task.opens_at)}${task.by ? `, giao bởi ${task.by}` : ''}. ${LATE_RULES[task.late]}`), task.note ? el('p', {}, `Lời dặn: ${task.note}`) : null,
    el('ul', { class: 'row-list' }, task.students.map((student) => { const status = taskStatus(student); return el('li', { class: 'row' }, el('div', { class: 'row__body' }, student.submitted_at ? resultLink(student, nameOf(student)) : nameOf(student), student.submitted_at ? el('p', {}, `Nộp ${formatDateTime(student.submitted_at)}, ${student.attempts} lượt`) : null), badge(status.text, status.kind)); })),
    canAssign ? el('div', { class: 'task-tools' }, task.status === 'archived' ? actionButton('Giao lại', async () => { await setTaskStatus(task.id, 'published'); reload(); }, { variant: 'button--small button--plain' })
      : [el('details', {}, el('summary', {}, 'Đổi lịch'), taskForm({ klass, task, done: reload })), actionButton('Ngừng giao', async () => { await setTaskStatus(task.id, 'archived'); reload(); }, { variant: 'button--small button--plain', confirm: { title: 'Ngừng giao bài này?', body: 'Học sinh không còn thấy bài trong mục được giao. Bài đã làm vẫn giữ, bạn giao lại được.' } })]) : null)))];
}

await runPage(async () => {
  setTitle('Lớp của tôi');
  const { roles } = await getMyLearning();
  if (!roles?.some((role) => role === 'teacher' || role === 'admin')) throw new ApiError('Trang này dành cho giáo viên.', 403);
  openArea(roles);
  const [classes, subjects] = await Promise.all([listTeacherClasses(), getVisibleSubjects()]);
  const open = classes.filter((item) => item.subjects.length > 0);
  if (open.length === 0) return [section(el('h1', {}, 'Lớp của tôi'), emptyState('Bạn chưa được phân công lớp nào', 'Quản trị phân công giáo viên ở trang Quản trị.'))];
  const names = new Map(subjects.map((item) => [item.code, item.name]));
  const klassBox = selectBox({}, open.map((item) => [item.id, `${item.name} (${item.year}), ${item.students} học sinh`]), params.get('lop') ?? '');
  const subjectBox = el('select', {});
  const body = el('div', {});
  let drawPage = () => {};
  let view;
  const draw = () => {
    const klass = open.find((item) => item.id === klassBox.value);
    const wanted = subjectBox.value || params.get('mon');
    const chosen = klass.subjects.find((item) => item.code === wanted) ?? klass.subjects[0];
    subjectBox.replaceChildren(...klass.subjects.map((item) => el('option', { value: item.code, selected: item === chosen }, names.get(item.code) ?? item.code)));
    setQuery({ lop: klass.id, mon: chosen.code });
    view = { klass, subject: chosen.code, canAssign: chosen.can_assign };
    drawPage();
  };
  const render = async (key, panel = el('div', { class: 'tab-panel' })) => {
    if (!panel.isConnected) body.replaceChildren(panel);
    panel.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    try {
      panel.replaceChildren(...await (key === 'giao-bai' ? tasksTab : reportTab)(view, () => render(key, panel)));
    } catch (error) {
      if (error.status === undefined) console.error(error);
      panel.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  const title = el('h1', {});
  klassBox.addEventListener('change', draw);
  subjectBox.addEventListener('change', draw);
  draw();
  drawPage = hashPages(['bao-cao', 'giao-bai'], (key) => { title.textContent = key === 'giao-bai' ? 'Giao bài' : 'Báo cáo lớp'; setTitle(title.textContent); render(key); });
  return [section(title, el('div', { class: 'filters' }, field('Lớp', klassBox), field('Môn', subjectBox)), body)];
}, { area: { area: 'teacher', isHome: true } });
