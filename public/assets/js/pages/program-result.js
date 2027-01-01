/** Kết quả của kỳ thi riêng: ket-qua-ky-thi.html?luot=<id> cho cả bộ; ket-qua.html gọi partResult cho một phần làm riêng. */
import { el, icon, siteUrl } from '../components/dom.js';
import { passageView } from '../components/passage.js';
import { programReview } from '../components/program-question.js';
import { contextMembers } from '../components/question-view.js';
import { remarkBlock } from '../components/remark.js';
import { actionButton, alertBox, breadcrumb, linkButton } from '../components/ui.js';
import { programByCode, programPart } from '../config/programs.js';
import { getPinnedPositions, getResult } from '../repositories/learning-repository.js';
import { getPartReview, getSetReview, startWeakPractice } from '../repositories/program-repository.js';
import { formatClock, formatDateTime } from '../services/format.js';
import { attemptPath, examPath, examSetPath, notebookPath, programPath, setAttemptPath, setResultPath } from '../services/navigation.js';
import { estimateReview, estimateRows, isStopped, LEVELS, programStats, progressRows, weakest } from '../services/program-stats.js';
import { fromProgram, getRemark, programRemarks } from '../services/remark-service.js';
import { showTsa, tsaRank } from '../services/tsa-score.js';
import { freeNext } from './free-next.js';
import { pinButton } from './notebook-panel.js';
import { loadReports, reportButton } from './report-panel.js';
import { section, setTitle } from './shell.js';

const FILTERS = { all: 'Tất cả', wrong: 'Câu sai', blank: 'Bỏ trống', one: 'Sai đúng một ý', flagged: 'Đã đánh dấu' };
const TESTS = { all: () => true, wrong: (item) => !item.correct && !item.blank, blank: (item) => item.blank, one: (item) => item.missed_one, flagged: (item) => item.flagged };
const STATE = { right: { text: 'đúng', icon: 'check' }, wrong: { text: 'sai', icon: 'cross' }, blank: { text: 'bỏ trống', icon: 'dash' } };
const stateOf = (item) => (item.correct ? 'right' : item.blank ? 'blank' : 'wrong');
const nameOf = (subject) => programPart(subject).part.shortName;
const table = (head, rows) => el('div', { class: 'table-scroll' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, head.map((label) => el('th', { scope: 'col' }, label)))), el('tbody', {}, rows)));
const barRow = (label, correct, questions, text = `${correct}/${questions}`) => el('li', {}, el('span', {}, label), el('span', { class: 'stat-bars__bar', 'aria-hidden': 'true', vars: { '--done': `${questions > 0 ? (correct / questions) * 100 : 0}%` } }), el('b', {}, text));
const panel = (title, ...content) => el('section', { class: 'panel' }, el('h2', {}, title), ...content);

const groupTable = (label, groups, withPart) => table([label, 'Đúng', 'Sai', 'Bỏ trống', ''], groups.map((group) => el('tr', {}, el('th', { scope: 'row' }, group.title, withPart ? el('small', {}, ` (${nameOf(group.subject)})`) : null),
  el('td', {}, `${group.correct}/${group.questions}`), el('td', {}, group.wrong), el('td', {}, group.blank), el('td', {}, group.few ? 'ít câu' : ''))));

/** Xem lại từng câu: lọc, bảng câu, câu đang mở. load(lượt): kết quả từng câu của một phần, tải khi cần. */
function questionViewer(stats, { mine }) {
  const cache = new Map();
  const load = (attempt) => {
    if (!cache.has(attempt)) cache.set(attempt, Promise.all([getResult(attempt), mine ? getPinnedPositions(attempt) : [], mine ? loadReports(attempt) : []])
      .then(([result, pinned, reports]) => ({ items: result.items, pinned: new Set(pinned), reports })).catch((error) => { cache.delete(attempt); throw error; }));
    return cache.get(attempt);
  };
  const done = stats.parts.filter((part) => part.items.length > 0);
  let filter = 'all';
  let current = null;
  let list = [];
  const buttons = new Map();
  const palette = el('div', { class: 'palette palette--result' });
  const view = el('div', { class: 'result__question' });
  const tabs = el('div', { class: 'filters filters--chips', role: 'group', 'aria-label': 'Lọc câu' });

  async function open(item, scroll = true) {
    current = item;
    for (const [key, button] of buttons) if (key === item) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
    const at = list.indexOf(item);
    const heading = el('h2', { tabindex: '-1' }, `${done.length > 1 ? `${nameOf(item.subject)}, câu` : 'Câu'} ${item.position}`);
    view.replaceChildren(heading, el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    if (scroll) { view.scrollIntoView({ block: 'start' }); heading.focus({ preventScroll: true }); }
    let part;
    try { part = await load(item.attempt); } catch (error) { view.replaceChildren(heading, alertBox(error.message, 'error')); return; }
    if (current !== item) return;
    const full = part.items.find((entry) => entry.position === item.position);
    const facts = [item.seconds ? `Em xem câu này ${formatClock(item.seconds)}.` : null, LEVELS[item.level] ? `${LEVELS[item.level]}.` : null,
      full.share ? `${Math.round((full.share.correct / full.share.answered) * 100)}% trong ${full.share.answered} lượt trả lời làm đúng câu này.` : null].filter(Boolean).join(' ');
    const paragraph = full.evidence?.paragraph;
    view.replaceChildren(...[heading, facts ? el('p', { class: 'hint' }, facts) : null, el('div', { class: `review${full.context ? ' review--split' : ''}` },
      full.context ? el('div', {}, passageView(full.context, full.media, { members: contextMembers(full, part.items), evidence: full.evidence })) : null,
      el('div', {}, programReview(full), paragraph !== undefined && paragraph !== null ? el('p', { class: 'hint' }, `Căn cứ ở đoạn [${paragraph}], đã tô trong bài.`) : null)),
    el('div', { class: 'intro__actions' }, mine ? pinButton({ attempt: item.attempt, position: item.position, pinned: part.pinned.has(item.position), onChange: (on) => (on ? part.pinned.add(item.position) : part.pinned.delete(item.position)) }) : null,
      mine ? reportButton({ attempt: item.attempt, position: item.position, label: item.position, parts: full.parts.map(({ key }) => key), doing: false }, part.reports) : null),
    el('div', { class: 'player__nav' }, el('button', { type: 'button', class: 'button button--plain', disabled: at <= 0, onclick: () => open(list[at - 1]) }, 'Câu trước'),
      el('button', { type: 'button', class: 'button button--plain', disabled: at === list.length - 1, onclick: () => open(list[at + 1]) }, 'Câu tiếp'))].filter(Boolean));
  }

  function draw() {
    list = stats.items.filter(TESTS[filter]);
    tabs.replaceChildren(...Object.entries(FILTERS).map(([key, label]) => { const count = stats.items.filter(TESTS[key]).length; return el('button', { type: 'button', class: 'chip', 'aria-pressed': String(key === filter), disabled: count === 0 && key !== 'all', onclick: () => choose(key) }, `${label} (${count})`); }));
    buttons.clear();
    palette.replaceChildren(...done.flatMap((part) => {
      const own = list.filter((item) => item.attempt === part.attempt);
      if (own.length === 0) return [];
      return [done.length > 1 ? el('h3', {}, nameOf(part.subject)) : null, el('div', { class: 'palette__grid' }, own.map((item) => {
        const state = stateOf(item);
        const button = el('button', { type: 'button', class: 'palette__item', 'data-result': state, 'aria-label': `${nameOf(part.subject)}, câu ${item.position}, ${STATE[state].text}`, onclick: () => open(item) }, String(item.position), icon(STATE[state].icon, 'icon icon--tiny'));
        buttons.set(item, button);
        return button;
      }))].filter(Boolean);
    }));
  }
  function choose(key, scroll = false) {
    filter = key;
    draw();
    if (list.length > 0) open(list.includes(current) ? current : list[0], scroll);
  }
  const node = el('section', { class: 'result__layout', id: 'tung-cau' }, el('h2', { tabindex: '-1' }, 'Xem từng câu'), tabs, palette, view);
  const [, slot, position] = /^#(?:phan-(\d+)-)?cau-(\d+)$/.exec(location.hash) ?? [];
  const wanted = stats.items.find((item) => item.position === Number(position) && (!slot || item.slot === Number(slot)));
  draw();
  const first = wanted ?? list[0];
  if (first) open(first, Boolean(wanted));
  return { node, choose, open };
}

const timeLine = (part) => (part.seconds === null ? null : barRow(nameOf(part.subject), part.seconds, part.limit ?? part.seconds, part.limit ? `${Math.round(part.seconds / 60)}/${Math.round(part.limit / 60)} phút` : `${Math.round(part.seconds / 60)} phút`));

function timePanel(stats, viewer) {
  const lines = stats.parts.map(timeLine).filter(Boolean);
  const link = (item, text) => el('button', { type: 'button', class: 'link-button', onclick: () => viewer.open(item) }, `${stats.parts.length > 1 ? `${nameOf(item.subject)} ` : ''}câu ${item.position}${text}`);
  const joined = (nodes) => nodes.flatMap((node, index) => [index > 0 ? ', ' : null, node]).filter(Boolean);
  const late = stats.parts.filter((part) => part.unfinished > 0);
  if (lines.length + stats.slowest.length === 0) return null;
  return panel('Thời gian', lines.length > 0 ? el('ul', { class: 'stat-bars' }, lines) : null,
    stats.slowest.length > 0 ? el('p', {}, 'Lâu nhất: ', ...joined(stats.slowest.map((item) => link(item, ` (${formatClock(item.seconds)})`))), '.') : null,
    stats.hasty.length > 0 ? el('p', {}, `Trả lời dưới 15 giây mà sai (${stats.hasty.length} câu): `, ...joined(stats.hasty.slice(0, 10).map((item) => link(item, ''))), stats.hasty.length > 10 ? '…' : '.') : null,
    late.map((part) => el('p', {}, `Phần ${nameOf(part.subject)}: ${part.unfinished} câu cuối chưa làm.`)));
}

const rankText = (score) => { const rank = tsaRank(score); return rank >= 99 ? ' Thuộc nhóm 1% cao nhất.' : rank < 10 ? '' : ` Cao hơn khoảng ${rank}% thí sinh năm 2026.`; };

/** Đầu trang của lượt trọn bộ, bố cục phiếu điểm: thẻ điểm, thông tin bài thi, dòng lưu ý. onReview: tới phần xem từng câu. */
function scoreSheet(review, stats, onReview) {
  const { total, parts } = stats;
  const estimate = estimateReview(review, stats);
  const stopped = isStopped(review, stats);
  const worked = parts.filter((part) => part.seconds !== null);
  const facts = [['Đề', review.title], ['Bắt đầu', formatDateTime(review.started_at)], ['Nộp bài', formatDateTime(review.submitted_at)],
    worked.length > 0 ? ['Thời gian làm', worked.map((part) => el('span', {}, `${nameOf(part.subject)}: ${Math.round(part.seconds / 60)}${part.limit ? `/${Math.round(part.limit / 60)}` : ''} phút`))] : null,
    ['Kết quả', `Đúng ${total.correct}, sai ${total.wrong}, bỏ trống ${total.blank}`]].filter(Boolean);
  return [el('div', { class: 'panel sheet-score' },
    el('div', { class: 'sheet-score__card' },
      el('div', { class: 'sheet-score__total' }, el('p', {}, estimate === null ? 'Tổng số câu đúng' : 'Điểm TSA ước tính'), el('b', {}, estimate === null ? `${total.correct}/${total.questions}` : showTsa(estimate))),
      el('div', { class: 'sheet-score__parts' }, el('p', {}, 'Số câu đúng:'), el('ul', {}, parts.map((part) => el('li', {}, `${programPart(part.subject).part.sheetName}: `, el('b', {}, `${part.correct}/${part.questions}`))))),
      el('button', { type: 'button', class: 'button', onclick: onReview }, 'Xem từng câu')),
    el('div', { class: 'sheet-score__info' }, el('h2', {}, 'Thông tin bài thi'), el('dl', { class: 'facts' }, facts.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value)))))),
  estimate === null ? null : el('p', { class: 'hint sheet-score__note' }, `Có thể lệch khoảng 5 điểm so với thi thật.${stopped ? '' : rankText(estimate)}`),
  stopped ? alertBox(estimate === null ? 'Bài dừng giữa chừng, phần chưa làm tính là bỏ trống.' : 'Bài dừng giữa chừng, phần chưa làm tính là bỏ trống nên điểm thấp hơn sức thật.') : null];
}

function historyPanel(review) {
  const estimates = estimateRows(review);
  const name = (row) => (row.id === review.id ? el('b', {}, `${row.title} (lần này)`) : el('a', { href: siteUrl(setResultPath(row.id)) }, row.title));
  const rows = progressRows(review);
  if (rows.length === 0) return null;
  return panel('So với các lần trước', el('p', { class: 'hint' }, estimates.length > 0 ? 'Điểm TSA ước tính và số câu đúng từng phần, lần cũ ở trên.' : 'Số câu đúng từng phần, lần cũ ở trên.'),
    el('div', { class: 'program-history' }, estimates.length > 0 ? el('div', { class: 'program-history__score' }, el('h3', {}, 'Điểm TSA ước tính'), el('ul', { class: 'stat-bars' }, estimates.map((row) => barRow(name(row), row.score, 100, showTsa(row.score))))) : null, rows.map((part) => el('div', {}, el('h3', {}, nameOf(part.subject)), el('ul', { class: 'stat-bars' }, part.rows.map((row) =>
      barRow(name(row), row.correct, row.questions)))))));
}

function nextPanel(review, stats) {
  const target = review.mine && !review.is_preview ? weakest(stats) : null;
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một bộ
  const again = review.code ? linkButton(review.kind === 'set' ? examSetPath(review.code) : examPath(review.code), 'Làm lại đề này', 'button--plain') : null;
  const wrong = stats.items.find((item) => !item.correct);
  return panel('Việc tiếp theo', target ? el('p', {}, `Phần ${nameOf(target.part.subject)} đang thấp nhất, yếu nhất là ${target.topic.title} (đúng ${target.topic.correct}/${target.topic.questions} câu).`) : null,
    el('div', { class: 'intro__actions' }, target ? actionButton('Luyện 10 câu phần yếu nhất', async () => location.assign(siteUrl(attemptPath(await startWeakPractice(target.part.attempt, target.topic.code, clientId))))) : null,
      review.mine && !review.is_preview && wrong ? linkButton(notebookPath(wrong.subject), 'Mở sổ câu sai', 'button--plain') : null, again),
    review.mine && !review.is_preview && wrong ? el('p', { class: 'hint' }, 'Câu sai đã tự vào sổ câu sai. Khi còn trong gói, em luyện lại được bất cứ lúc nào.') : null);
}

/** review: kết quả của program_review. subject, examCode: đề của lượt làm riêng, để mời xem khóa khi đó là đề miễn phí. */
async function resultView(review, { subject = null, examCode = null } = {}) {
  const program = programByCode(review.program);
  setTitle(`Kết quả ${review.title}`);
  const crumbs = breadcrumb([[program.name, programPath(program.code)], ['Kết quả']]);
  if (!review.open) {
    return [section(crumbs, el('h1', { class: 'page-title' }, review.title), alertBox('Bài nộp trống nên không mở đáp án và kết quả.'), linkButton(programPath(program.code), `Về khóa ${program.name}`))];
  }
  const stats = programStats(review);
  const { total, missedOne, parts } = stats;
  const isSet = review.kind === 'set';
  const viewer = questionViewer(stats, { mine: review.mine && !review.is_preview });
  const remark = review.is_preview ? null : await getRemark(fromProgram({ review, stats, name: program.name }), { subject: program.code, remember: review.mine });
  const extra = programRemarks(stats, nameOf);
  const toReview = () => { viewer.node.scrollIntoView({ block: 'start' }); viewer.node.querySelector('h2').focus({ preventScroll: true }); };
  const notes = [review.is_preview ? alertBox('Lượt làm thử của quản trị, không tính vào thống kê.') : null, parts.some((part) => part.timedOut) ? alertBox('Có phần được chốt khi hết giờ, tính các câu đã lưu.') : null];
  return [section(crumbs,
    ...(isSet ? [el('h1', { class: 'page-title' }, review.title), ...scoreSheet(review, stats, toReview), ...notes]
      : [el('div', { class: 'result__head' }, el('div', { class: 'score' }, el('b', {}, total.correct), el('span', {}, `trên ${total.questions} câu đúng`)),
        el('div', {}, el('h1', { class: 'page-title' }, review.title), el('p', {}, `Đúng ${total.correct}, sai ${total.wrong}, bỏ trống ${total.blank}. ${review.mode === 'practice' ? 'Bài luyện tập' : 'Nộp lúc'} ${formatDateTime(review.submitted_at)}.`), ...notes))]),
    review.mine && examCode ? freeNext(subject, examCode) : null,
    el('div', { class: 'program-result' },
      isSet ? el('details', { class: 'panel sheet-details' }, el('summary', {}, 'Đúng, sai, bỏ trống từng phần'), table(['Phần', 'Đúng', 'Sai', 'Bỏ trống'], parts.map((part) => el('tr', {}, el('th', { scope: 'row' }, programPart(part.subject).part.name), el('td', {}, `${part.correct}/${part.questions}`), el('td', {}, part.wrong), el('td', {}, part.blank))))) : null,
      missedOne.length > 0 ? el('section', { class: 'panel program-missed' }, el('h2', {}, 'Mất vì thiếu một ý'), el('p', {}, el('b', {}, `${missedOne.length} câu`), ' em làm đúng gần hết, chỉ sai hoặc thiếu đúng một ý nên không được tính.'),
        el('button', { type: 'button', class: 'button', onclick: () => { viewer.choose('one', true); } }, 'Xem các câu này')) : null,
      panel('Theo chủ đề', stats.topics.length > 0 ? groupTable('Chủ đề', stats.topics, isSet) : el('p', {}, 'Các câu này chưa xếp chủ đề.'), stats.skills.length > 0 ? [el('h3', {}, 'Theo kỹ năng'), groupTable('Kỹ năng', stats.skills, isSet)] : null,
        el('p', { class: 'hint' }, 'Yếu nhất ở trên cùng. "Ít câu" là dưới 3 câu, chưa đủ để kết luận.')),
      stats.levels.length > 0 ? panel('Theo mức tư duy', el('ul', { class: 'stat-bars' }, stats.levels.map((level) => barRow(level.title, level.correct, level.questions, `${level.correct}/${level.questions} câu`)))) : null,
      timePanel(stats, viewer),
      remark || extra.length > 0 ? el('section', { class: 'panel next-up' }, remark ? remarkBlock(remark) : el('h2', {}, 'Nhận xét'), extra.map((item) => el('p', { 'data-remark': item.code }, item.text))) : null,
      nextPanel(review, stats), historyPanel(review)),
    viewer.node)];
}

export async function setResult(id) {
  const review = await getSetReview(id);
  if (review.status === 'in_progress') { location.replace(siteUrl(setAttemptPath(id))); return []; }
  return resultView(review);
}

/** result: kết quả attempt_result của một lượt làm riêng, hoặc một phần thuộc đề trọn bộ. */
export async function partResult(result) {
  if (result.set) { location.replace(siteUrl(setResultPath(result.set.id))); return []; }
  if (result.status === 'in_progress') { setTitle(result.title); return [section(el('h1', {}, 'Bài chưa nộp'), alertBox('Lượt làm này vẫn đang mở, chưa có kết quả.'), linkButton(attemptPath(result.id), 'Làm tiếp'))]; }
  return resultView(await getPartReview(result.id), { subject: result.subject, examCode: result.exam_code });
}
