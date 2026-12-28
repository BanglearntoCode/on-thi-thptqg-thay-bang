/** Tiến độ và bài đã làm, có bộ lọc môn, ngày, chuyên đề giữ trên địa chỉ. Dùng ở góc học tập và trang luyện tập. */
import { el, siteUrl } from '../components/dom.js';
import { statsView } from '../components/study-stats.js';
import { alertBox, badge, emptyState, field, linkButton, progress, selectBox } from '../components/ui.js';
import { getStudyHistory, getStudyStats } from '../repositories/learning-repository.js';
import { attemptUrl } from '../services/access-service.js';
import { formatDateTime, formatScore, tidyTitle } from '../services/format.js';
import { readingResultPath, resultPath } from '../services/navigation.js';
import { attemptCounts, averageText, dayRange } from '../services/stats-service.js';
import { params } from './shell.js';

const PERIODS = [['', 'Mọi lúc'], ['7', '7 ngày qua'], ['30', '30 ngày qua'], ['custom', 'Chọn ngày']];

const historyRow = (item, names) => {
  const open = item.state === 'in_progress';
  return el('li', { class: 'row' }, el('div', { class: 'row__body' },
    el('h4', {}, el('a', { href: siteUrl(open ? attemptUrl(item) : item.engine === 'reading' ? readingResultPath(item.id) : resultPath(item.id)) }, tidyTitle(item.title))),
    el('p', {}, [names.size > 1 ? names.get(item.subject) : null, formatDateTime(item.submitted_at ?? item.started_at)].filter(Boolean).join(', '))),
  open ? badge('Đang làm dở', 'doing') : item.state === 'pending' ? badge('Chờ điểm', 'doing') : badge(formatScore(item.score, item.max_score), 'active'));
};

function historyList(filters, names) {
  const list = el('ul', { class: 'row-list' });
  const box = el('div', {}, el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
  const more = el('button', { type: 'button', class: 'button button--plain', onclick: () => load() }, 'Xem thêm');
  const load = async () => {
    more.disabled = true;
    try {
      const { total, items } = await getStudyHistory(filters, list.children.length);
      list.append(...items.map((item) => historyRow(item, names)));
      if (total === 0) box.replaceChildren(emptyState('Chưa có lượt làm', filters.from || filters.to || filters.topic ? 'Không có bài nào khớp bộ lọc.' : 'Chọn một môn để bắt đầu.', linkButton('index.html#mon-hoc', 'Chọn môn học')));
      else box.replaceChildren(...[el('p', { class: 'hint' }, `Đang xem ${list.children.length}/${total} lượt`), list, list.children.length < total && items.length > 0 ? more : null].filter(Boolean));
    } catch (error) {
      box.replaceChildren(...[list.children.length > 0 ? list : null, alertBox(error.message, 'error'), more].filter(Boolean));
      more.textContent = 'Thử lại';
    } finally {
      more.disabled = false;
    }
  };
  load();
  return box;
}

const overviewCard = (subject, stats, choose) => {
  const done = stats.topics.filter((topic) => topic.state === 'done').length;
  return el('section', { class: 'panel stat-subject' }, el('h3', {}, subject.name),
    el('p', {}, 'Đề luyện: ', el('b', {}, averageText(stats.attempts.exam)), `. ${attemptCounts(stats.attempts.exam)}.`),
    stats.topics.length > 0 ? progress(done, stats.topics.length, 'chuyên đề hoàn thành') : null,
    el('button', { type: 'button', class: 'button button--small button--plain', onclick: () => choose(subject.code) }, 'Xem chi tiết'));
};

/** subjects: [{ code, name }]. Chỉ có một môn thì không hiện ô chọn môn. */
export function progressPanel(subjects, { history = true } = {}) {
  const names = new Map(subjects.map((subject) => [subject.code, subject.name]));
  const only = subjects.length === 1 ? subjects[0].code : null;
  const known = new Map(); // môn -> chuyên đề đã thấy, để ô lọc không mất mục khi đang lọc
  const subject = selectBox({}, [['', 'Mọi môn'], ...names], names.has(params.get('mon')) ? params.get('mon') : '');
  const period = selectBox({}, PERIODS, params.get('tu') || params.get('den') ? 'custom' : PERIODS.some(([key]) => key === params.get('ngay')) ? params.get('ngay') : '');
  const from = el('input', { type: 'date', value: params.get('tu') ?? '' });
  const to = el('input', { type: 'date', value: params.get('den') ?? '' });
  const days = el('div', { class: 'stat-days' }, field('Từ ngày', from), field('Đến ngày', to));
  const topic = el('select', {});
  const topicField = field('Chuyên đề', topic);
  let wanted = params.get('chuyen_de') ?? '';
  const body = el('div', { 'aria-live': 'polite' });
  let request = 0;

  const remember = (address) => {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(address)) if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
    globalThis.history.replaceState(null, '', url);
  };
  const drawTopics = (code) => {
    const options = known.get(code) ?? new Map();
    topicField.hidden = !code || options.size === 0;
    topic.replaceChildren(...[['', 'Mọi chuyên đề'], ...options].map(([key, label]) => el('option', { value: key, selected: key === wanted }, tidyTitle(label))));
  };
  const draw = async () => {
    const mine = ++request;
    const code = only ?? subject.value;
    days.hidden = period.value !== 'custom';
    const range = dayRange(period.value, { from: from.value, to: to.value });
    const filters = { subject: code || null, ...range, topic: code ? wanted || null : null };
    remember({ ...(only ? {} : { mon: code }), ngay: period.value === 'custom' ? '' : period.value, tu: period.value === 'custom' ? from.value : '', den: period.value === 'custom' ? to.value : '', chuyen_de: filters.topic });
    if (range.from && range.to && range.from > range.to) { body.replaceChildren(alertBox('Ngày bắt đầu đang sau ngày kết thúc.')); return; }
    body.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    try {
      const shown = code ? subjects.filter((item) => item.code === code) : subjects;
      const all = await Promise.all(shown.map((item) => getStudyStats({ ...filters, subject: item.code })));
      if (mine !== request) return;
      if (code) {
        const options = known.get(code) ?? new Map();
        for (const item of all[0].topics) options.set(item.resource_id, item.title);
        // Môn luyện theo dạng: mỗi dạng là một mục, không nằm trong danh mục chuyên đề.
        for (const item of all[0].skills) if (item.topic === `reading:topic:${item.skill}`) options.set(item.topic, item.title);
        known.set(code, options);
      }
      drawTopics(code);
      body.replaceChildren(...[code ? statsView(all[0], code) : el('div', { class: 'stat-subjects' }, shown.map((item, index) => overviewCard(item, all[index], (next) => { subject.value = next; wanted = ''; draw(); }))),
        history ? el('section', { class: 'stat-block', id: 'bai-da-lam' }, el('h3', {}, 'Bài đã làm'), historyList(filters, names)) : null].filter(Boolean));
    } catch (error) {
      if (error.status === undefined) console.error(error);
      if (mine === request) body.replaceChildren(alertBox(error.message, 'error'), el('button', { type: 'button', class: 'button', onclick: draw }, 'Thử lại'));
    }
  };
  subject.addEventListener('change', () => { wanted = ''; draw(); });
  topic.addEventListener('change', () => { wanted = topic.value; draw(); });
  for (const control of [period, from, to]) control.addEventListener('change', draw);
  drawTopics(only ?? subject.value);
  draw();
  return el('div', {}, el('div', { class: 'filters' }, only ? null : field('Môn', subject), field('Thời gian', period), days, topicField), body);
}
