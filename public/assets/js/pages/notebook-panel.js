/** Sổ câu sai: danh sách câu, bộ lọc giữ trên địa chỉ, ghim và tạo bộ luyện. Dùng ở trang sổ và tab "Câu sai" của trang luyện tập. */
import { richText as mathText } from '../components/content-view.js';
import { el, siteUrl } from '../components/dom.js';
import { plainText } from '../components/rich-text.js';
import { actionButton, alertBox, badge, emptyState, field, selectBox } from '../components/ui.js';
import { getNotebook, pinQuestion, setMistakeReason, startDuePractice, startNotebookPractice } from '../repositories/learning-repository.js';
import { accessStatus, attemptUrl } from '../services/access-service.js';
import { formatDateTime, tidyTitle } from '../services/format.js';
import { dueText, encounterPath, PLAN_GROUPS, planText, practicePlan, REASONS, reasonSummary, STATE_FILTERS, STATES } from '../services/notebook-service.js';
import { vietnamDay } from '../services/news-service.js';
import { params, setQuery } from './shell.js';

/** Máy chủ lấy tối đa số câu này cho một lần ôn. */
const DUE_MAX = 20;
const PERIODS = [['', 'Mọi lúc'], ['7', '7 ngày qua'], ['30', '30 ngày qua']];

/** Nút ghim một câu ở một vị trí trong bài đã nộp. */
export function pinButton({ attempt, position, pinned, onChange }) {
  const label = () => (pinned ? 'Bỏ ghim' : 'Ghim câu này');
  const holder = actionButton(label(), async () => {
    pinned = await pinQuestion(attempt, position, !pinned);
    const button = holder.querySelector('button');
    button.textContent = label();
    button.setAttribute('aria-pressed', String(pinned));
    onChange?.(pinned);
  }, { variant: 'button--small button--plain' });
  holder.querySelector('button').setAttribute('aria-pressed', String(pinned));
  return holder;
}

function stemPreview(item) {
  const text = (item.stem ?? []).filter((block) => block.kind === 'text').map((block) => block.text).join(' ');
  if (text) return el('div', { class: 'notebook__stem' }, mathText(text));
  return item.stem_html ? el('div', { class: 'notebook__stem', lang: 'en' }, plainText(item.stem_html)) : null;
}

const encounterLine = (entry) => el('li', {}, el('a', { href: siteUrl(encounterPath(entry)) }, `Câu ${entry.position}, ${tidyTitle(entry.title)}`), `: ${STATES[entry.result].word}, ${formatDateTime(entry.at)}`);

/** Chọn nhanh vì sao sai; đổi là lưu ngay. */
function reasonPicker(item) {
  const error = el('small', { role: 'alert' });
  const select = selectBox({}, [['', 'Chưa ghi'], ...REASONS], item.why ?? '');
  select.addEventListener('change', async () => {
    error.textContent = '';
    try { await setMistakeReason(item.attempt_id, item.position, select.value || null); item.why = select.value; } catch (problem) { error.textContent = problem.message; select.value = item.why ?? ''; }
  });
  return el('label', { class: 'notebook__reason' }, el('span', {}, 'Vì sao sai?'), select, error);
}

function entryRow(item) {
  const latest = item.encounters.find((entry) => entry.attempt_id === item.attempt_id && entry.position === item.position);
  const state = STATES[item.state];
  return el('li', { class: 'notebook__item' },
    el('div', { class: 'notebook__head' }, badge(state.label, state.kind), item.changed ? badge('Bản cũ') : null, pinButton({ attempt: item.attempt_id, position: item.position, pinned: item.pinned })),
    el('h3', {}, el('a', { href: siteUrl(encounterPath(latest)) }, `Câu ${latest.position}, ${tidyTitle(latest.title)}`)), stemPreview(item),
    el('p', { class: 'hint' }, [tidyTitle(item.topic), item.skill !== item.topic ? item.skill : null, item.wrong_count > 0 ? `sai ${item.wrong_count} lần, gần nhất ${formatDateTime(item.last_wrong_at)}` : null, item.withdrawn ? null : dueText(item, vietnamDay())].filter(Boolean).map((text) => text.charAt(0).toUpperCase() + text.slice(1)).join('. ')),
    item.step ? reasonPicker(item) : null,
    item.withdrawn ? el('p', { class: 'hint' }, 'Câu này đang được thầy kiểm tra lại nên không đưa vào bộ luyện mới. Bài cũ của bạn vẫn xem được.')
      : item.changed ? el('p', { class: 'hint' }, 'Thầy đã sửa nội dung câu này sau lần bạn làm. Bộ luyện mới dùng bản đã sửa.') : null,
    item.encounters.length > 1 ? el('details', {}, el('summary', {}, `Đã gặp ${item.encounters.length} lần`), el('ul', {}, item.encounters.map(encounterLine))) : null);
}

/** Hộp chọn số câu. Nói rõ số câu thật trước khi tạo bài; bấm Quay lại thì không mất gì. */
function practiceDialog(subject, topic) {
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một lượt
  const count = selectBox({}, [['5', '5 câu'], ['10', '10 câu'], ['20', '20 câu'], ['40', '40 câu']], '10');
  const fixed = el('input', { type: 'checkbox', checked: topic.ready === 0 });
  const note = el('p', { role: 'status' });
  const begin = actionButton('Bắt đầu', async () => {
    const attempt = await startNotebookPractice(subject, topic.resource_id, Number(count.value), clientId, fixed.checked);
    location.assign(siteUrl(attemptUrl(attempt)));
  });
  const draw = () => {
    const plan = practicePlan(topic, Number(count.value), fixed.checked);
    note.textContent = plan.text;
    begin.querySelector('button').disabled = plan.size === 0;
  };
  const dialog = el('dialog', { class: 'dialog', 'aria-label': 'Luyện từ sổ câu sai', onclose: () => dialog.remove() }, el('h2', {}, tidyTitle(topic.title)),
    field('Số câu', count), el('label', { class: 'check' }, fixed, 'Ôn cả câu đã khắc phục'), note,
    el('p', { class: 'hint' }, 'Luyện câu sai không trừ lượt.'),
    el('div', { class: 'dialog__actions' }, el('button', { type: 'button', class: 'button button--plain', onclick: () => dialog.close() }, 'Quay lại'), begin));
  count.addEventListener('change', draw);
  fixed.addEventListener('change', draw);
  draw();
  document.body.append(dialog);
  dialog.showModal();
}

function topicRow(subject, topic) {
  const { access } = topic;
  const engine = topic.resource_id.split(':')[0];
  const status = accessStatus(access);
  const action = access.allowed_actions.includes('resume') ? el('a', { class: 'button button--small', href: siteUrl(attemptUrl({ engine, id: access.resume_attempt_id })) }, 'Tiếp tục bài')
    : !['ok', 'no_attempts_left'].includes(access.access_reason) ? badge(status.text, 'locked')
      : topic.ready_all === 0 ? badge('Chưa có câu để luyện') : el('button', { type: 'button', class: 'button button--small button--plain', onclick: () => practiceDialog(subject, topic) }, 'Luyện lại');
  return el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('h3', {}, tidyTitle(topic.title)), el('p', {}, `${topic.ready} câu cần luyện`)), action);
}

/** Lịch ôn: ba nhóm và nút ôn câu đến hạn. onPick: xem các câu của một nhóm. */
function planPanel(subject, schedule, current, onPick) {
  const clientId = crypto.randomUUID();
  const total = PLAN_GROUPS.reduce((sum, [key]) => sum + schedule[key], 0);
  if (total === 0) return null;
  const text = schedule.due > 0 ? 'Mỗi câu sai quay lại sau 1, 3, 7 và 14 ngày. Không trừ lượt.' : planText(schedule);
  return el('section', { class: 'panel plan', 'aria-label': 'Lịch ôn' },
    el('div', { class: 'plan__groups' }, PLAN_GROUPS.map(([key, label]) => el('button', { type: 'button', class: 'plan__group', 'aria-pressed': String(current === key), onclick: () => onPick(current === key ? 'open' : key) }, el('b', {}, String(schedule[key])), el('span', {}, label)))),
    text ? el('p', {}, text) : null,
    schedule.due > 0 ? actionButton(schedule.due > DUE_MAX ? `Ôn ${DUE_MAX} trong ${schedule.due} câu đến hạn` : `Ôn ${schedule.due} câu đến hạn`, async () => location.assign(siteUrl(attemptUrl(await startDuePractice(subject, clientId))))) : null);
}

/** subjects: [{ code, name }]. Chỉ có một môn thì không hiện ô chọn môn. */
export function notebookPanel(subjects) {
  const known = (key, list) => (list.some(([value]) => value === params.get(key)) ? params.get(key) : '');
  const subject = selectBox({}, subjects.map(({ code, name }) => [code, name]), params.get('mon') ?? '');
  const state = selectBox({}, STATE_FILTERS, known('trang_thai', STATE_FILTERS) || 'open');
  const period = selectBox({}, PERIODS, known('ngay', PERIODS));
  const topic = el('select', {}); const skill = el('select', {});
  const wanted = { topic: params.get('chuyen_de') ?? '', skill: params.get('dang') ?? '' };
  const planHost = el('div', { 'aria-live': 'polite' }); // nằm trên bộ lọc, chỉ phụ thuộc môn
  const body = el('div', { 'aria-live': 'polite' });
  let request = 0;

  const fill = (select, first, options, value) => select.replaceChildren(...[['', first], ...options].map(([key, label]) => el('option', { value: key, selected: key === value }, label)));
  const drawChoices = (data) => {
    fill(topic, 'Mọi chuyên đề', data.topics.map((item) => [item.resource_id, tidyTitle(item.title)]), wanted.topic);
    fill(skill, 'Mọi dạng', data.skills.filter((item) => !wanted.topic || item.topic === wanted.topic).map((item) => [item.skill, item.title]), wanted.skill);
  };
  const filters = () => ({ subject: subject.value, topic: wanted.topic || null, skill: wanted.skill || null, state: state.value, days: period.value ? Number(period.value) : null });

  const draw = async () => {
    const mine = ++request;
    setQuery({ mon: subject.value, trang_thai: state.value === 'open' ? '' : state.value, ngay: period.value, chuyen_de: wanted.topic, dang: wanted.skill });
    body.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    try {
      const data = await getNotebook(filters());
      if (mine !== request) return;
      drawChoices(data);
      if (data.topics.length === 0) { planHost.replaceChildren(); body.replaceChildren(emptyState('Sổ câu sai đang trống', 'Câu sai, câu đúng một phần, câu bỏ trống và câu bạn ghim sẽ nằm ở đây sau khi nộp bài.')); return; }
      const { counts } = data;
      const list = el('ul', { class: 'notebook' }, data.items.map(entryRow));
      const seen = el('p', { class: 'hint' });
      const more = actionButton('Xem thêm', async () => {
        list.append(...(await getNotebook(filters(), list.children.length)).items.map(entryRow));
        count();
      }, { variant: 'button--plain' });
      const count = () => { seen.textContent = `Đang xem ${list.children.length}/${data.total} câu`; more.hidden = list.children.length >= data.total; };
      count();
      const topics = data.topics.filter((item) => !wanted.topic || item.resource_id === wanted.topic);
      const reasons = reasonSummary(data.reasons);
      planHost.replaceChildren(...[planPanel(subject.value, data.schedule, state.value, (key) => { state.value = key; draw(); })].filter(Boolean));
      body.replaceChildren(...[el('p', { class: 'lead' }, `${counts.wrong} câu sai, ${counts.partial} câu đúng một phần, ${counts.blank} câu bỏ trống, ${counts.fixed} câu đã khắc phục, ${counts.pinned} câu ghim.`), reasons ? el('p', {}, reasons) : null,
        el('details', { class: 'panel', open: true }, el('summary', {}, 'Luyện lại theo chuyên đề'), el('ul', { class: 'row-list' }, topics.map((item) => topicRow(subject.value, item)))),
        ...(data.total === 0 ? [emptyState('Không có câu nào khớp bộ lọc', 'Bạn đổi bộ lọc để xem câu khác.')] : [seen, list, more])].filter(Boolean));
    } catch (error) {
      if (error.status === undefined) console.error(error);
      if (mine === request) body.replaceChildren(alertBox(error.message, 'error'), el('button', { type: 'button', class: 'button', onclick: draw }, 'Thử lại'));
    }
  };
  subject.addEventListener('change', () => { planHost.replaceChildren(); wanted.topic = ''; wanted.skill = ''; draw(); });
  topic.addEventListener('change', () => { wanted.topic = topic.value; wanted.skill = ''; draw(); });
  skill.addEventListener('change', () => { wanted.skill = skill.value; draw(); });
  for (const control of [state, period]) control.addEventListener('change', draw);
  drawChoices({ topics: [], skills: [] });
  draw();
  return el('div', {}, subjects.length > 1 ? el('div', { class: 'filters' }, field('Môn', subject)) : null, planHost, el('div', { class: 'filters' }, field('Tình trạng', state), field('Chuyên đề', topic), field('Dạng', skill), field('Sai gần nhất', period)), body);
}
