/** Tab Lượt làm (15 lượt cho mỗi chuyên đề hoặc đề) và tab Lộ trình (chuyên đề bắt buộc trước khi mở đề). */
import { el } from '../components/dom.js';
import { actionButton, alertBox, badge, emptyState, field, selectBox } from '../components/ui.js';
import * as admin from '../repositories/admin-repository.js';
import { formatDateTime } from '../services/format.js';
import { getVisibleSubjects } from '../services/subject-service.js';

const FLAGS = { unmapped: 'Chưa gắn chuyên đề', duplicate: 'Có lượt trống bị trùng', over_limit: 'Quá 15 lượt từ dữ liệu cũ', exhausted_not_done: 'Hết lượt mà chưa hoàn thành' };
const loading = () => el('p', { class: 'loading', role: 'status' }, 'Đang tải…');

/** Các lượt của một học sinh ở một chuyên đề hoặc đề. Chỉ loại được lượt trống bị tạo trùng. */
function attemptDetails(row, reload) {
  const body = el('div', {});
  const draw = async () => {
    body.replaceChildren(loading());
    try {
      const attempts = await admin.listAttemptsOf(row.user_id, row.resource_id);
      body.replaceChildren(el('ul', { class: 'issue-list' }, attempts.map((attempt) => {
        const reason = el('input', { type: 'text', maxlength: 300, placeholder: 'Lý do, ví dụ: mạng lỗi nên tạo hai lượt', 'aria-label': 'Lý do loại lượt' });
        return el('li', {}, el('p', {}, `${formatDateTime(attempt.started_at)}: `, attempt.is_open ? 'đang làm' : attempt.is_graded ? 'đã nộp, đã chấm' : 'đã nộp, chờ chấm', attempt.has_answer ? '' : ', chưa trả lời câu nào'),
          attempt.correction ? el('p', { class: 'hint' }, `Đã loại khỏi bộ đếm: ${attempt.correction.reason}. `, actionButton('Tính lại lượt này', async () => { await admin.correctAttempt(attempt.id, '', true); reload(); }, { variant: 'button--small button--plain' }))
            : attempt.is_duplicate ? el('div', { class: 'inline-form' }, reason, actionButton('Loại lượt trùng', async () => { await admin.correctAttempt(attempt.id, reason.value); reload(); }, { variant: 'button--small button--plain' })) : null);
      })));
    } catch (error) {
      body.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  return el('details', { ontoggle: (event) => { if (event.target.open && !body.firstChild) draw(); } }, el('summary', {}, 'Xem từng lượt'), body);
}

export async function attemptsTab() {
  const list = el('div', {});
  const filter = { search: '', only: 'all', offset: 0 };
  const load = async () => {
    list.replaceChildren(loading());
    try {
      const page = await admin.listAttemptCounts(filter);
      list.replaceChildren(...(page.total === 0 ? [emptyState(filter.only === 'all' && !filter.search ? 'Chưa có lượt làm nào' : 'Không có mục nào khớp')] : [
        el('ul', { class: 'units' }, page.items.map((row) => el('li', { class: 'unit' }, el('div', { class: 'unit__body' }, el('h3', {}, row.name || 'Chưa đặt tên'),
          el('p', {}, `${row.title ?? row.resource_id ?? 'Bài cũ chưa xác định được chuyên đề'}: đã dùng ${row.consumed}/${page.limit} lượt, còn ${Math.max(page.limit - row.consumed, 0)}. Lần gần nhất ${formatDateTime(row.last_at)}.`),
          row.flags.length > 0 ? el('p', {}, row.flags.map((flag) => badge(FLAGS[flag], 'danger'))) : null, attemptDetails(row, load))))),
        el('div', { class: 'pager' }, el('button', { type: 'button', class: 'button button--plain', disabled: filter.offset === 0, onclick: () => { filter.offset -= 25; load(); } }, 'Trang trước'),
          el('button', { type: 'button', class: 'button button--plain', disabled: filter.offset + 25 >= page.total, onclick: () => { filter.offset += 25; load(); } }, 'Trang sau'))]));
    } catch (error) {
      list.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  let timer;
  load();
  return [el('p', { class: 'hint' }, 'Mỗi học sinh có 15 lượt cho từng chuyên đề và từng đề. Mở lại bài dở, xem lý thuyết và xem lại bài không trừ lượt.'),
    el('div', { class: 'filters filters--grid' }, field('Tìm', el('input', { type: 'search', placeholder: 'Tên học sinh, chuyên đề hoặc đề', oninput: (event) => { clearTimeout(timer); timer = setTimeout(() => { Object.assign(filter, { search: event.target.value, offset: 0 }); load(); }, 400); } })),
      field('Hiện', selectBox({ onchange: (event) => { Object.assign(filter, { only: event.target.value, offset: 0 }); load(); } }, [['all', 'Tất cả'], ['problem', 'Cần xem'], ['unmapped', 'Bài cũ chưa gắn chuyên đề']], filter.only))), list];
}

const STATES = { released: ['Đang mở', 'active'], archived: ['Đã lưu trữ', ''] };

function pathEditor(subject, { active, draft, catalog }, reload) {
  const known = new Map(catalog.map((topic) => [topic.resource_id, topic]));
  const source = draft ?? active;
  const saved = (source?.items ?? []).filter((item) => known.has(item.resource_id));
  const left = catalog.filter((topic) => !saved.some((item) => item.resource_id === topic.resource_id));
  // Lần đầu lập lộ trình thì mọi chuyên đề đều bắt buộc; chuyên đề thêm sau phải do quản trị tự đánh dấu.
  let rows = [...saved.map((item) => ({ ...item, used: true })), ...left.map((topic) => ({ resource_id: topic.resource_id, required: !source, reason: '', used: !source }))];
  const list = el('ol', { class: 'units' });
  const draw = () => list.replaceChildren(...rows.map((row, index) => {
    const topic = known.get(row.resource_id);
    const move = (step) => { rows = rows.with(index, rows[index + step]).with(index + step, row); draw(); };
    const [state, kind] = STATES[topic.release_state] ?? ['Chưa mở', ''];
    return el('li', { class: 'unit' }, el('div', { class: 'unit__body' }, el('h3', {}, `${index + 1}. ${topic.title}`), el('p', {}, badge(state, kind)),
      el('label', { class: 'field' }, el('span', {}, 'Vai trò'), selectBox({ onchange: (event) => { row.used = event.target.value !== 'none'; row.required = event.target.value === 'required'; draw(); } },
        [['required', 'Bắt buộc trước khi mở đề'], ['optional', 'Không bắt buộc'], ['none', 'Chưa xếp vào lộ trình']], !row.used ? 'none' : row.required ? 'required' : 'optional')),
      row.used && !row.required ? field('Lý do không bắt buộc', el('input', { type: 'text', maxlength: 300, value: row.reason, oninput: (event) => { row.reason = event.target.value; } })) : null),
    el('div', { class: 'unit__move' }, el('button', { type: 'button', class: 'button button--small button--plain', disabled: index === 0, 'aria-label': `Đưa ${topic.title} lên`, onclick: () => move(-1) }, 'Lên'),
      el('button', { type: 'button', class: 'button button--small button--plain', disabled: index === rows.length - 1, 'aria-label': `Đưa ${topic.title} xuống`, onclick: () => move(1) }, 'Xuống')));
  }));
  draw();
  const problems = draft?.problems ?? [];
  return [active ? alertBox(`Lộ trình phiên bản ${active.version} đang áp dụng từ ${formatDateTime(active.activated_at)}, ${active.students} học sinh đang theo. Đề luyện chỉ mở khi học sinh hoàn thành đủ chuyên đề bắt buộc.`, 'success')
    : alertBox('Chưa bật lộ trình nên chuyên đề không khóa đề luyện của môn này.'),
  active ? actionButton('Tắt lộ trình', async () => { await admin.activateLearningPath(subject, null); reload(); }, { variant: 'button--small button--plain', confirm: { title: 'Tắt lộ trình?', body: 'Đề luyện mở theo quyền học, không cần hoàn thành chuyên đề.' } }) : null,
  catalog.length === 0 ? emptyState('Môn này chưa có chuyên đề nào') : [el('h2', {}, draft ? `Bản nháp phiên bản ${draft.version}` : 'Soạn lộ trình'),
    el('p', { class: 'hint' }, 'Hoàn thành một chuyên đề nghĩa là nộp ít nhất một bài đã chấm và có câu trả lời, không cần đạt mức điểm nào. Học sinh đã theo một phiên bản thì giữ nguyên phiên bản đó.'), list,
    el('div', { class: 'intro__actions' }, actionButton('Lưu bản nháp', async () => {
      await admin.saveLearningPath(subject, rows.filter((row) => row.used).map(({ resource_id: id, required, reason }) => ({ resource_id: id, required, reason })));
      reload();
    }, { variant: draft ? 'button--plain' : '' }),
    draft && problems.length === 0 ? actionButton(`Bật phiên bản ${draft.version}`, async () => { await admin.activateLearningPath(subject, draft.version); reload(); },
      { confirm: { title: 'Bật lộ trình?', body: `Học sinh phải hoàn thành ${draft.items.filter((item) => item.required).length} chuyên đề bắt buộc mới mở được đề luyện. Hãy lưu các thay đổi trước khi bật.` } }) : null),
    problems.length > 0 ? el('div', { class: 'alert alert--warning' }, el('p', {}, 'Chưa bật được bản nháp này:'), el('ul', { class: 'dialog__list' }, problems.map((problem) => el('li', {}, problem)))) : null]].flat().filter(Boolean);
}

export async function learningPathTab() {
  const subjects = await getVisibleSubjects();
  const panel = el('div', { class: 'stack' });
  const load = async (subject) => {
    panel.replaceChildren(loading());
    try {
      const data = await admin.getLearningPath(subject);
      panel.replaceChildren(...pathEditor(subject, data, () => load(subject)));
    } catch (error) {
      panel.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  load(subjects[0].code);
  return [field('Môn', selectBox({ onchange: (event) => load(event.target.value) }, subjects.map((subject) => [subject.code, subject.name]), subjects[0].code)), panel];
}
