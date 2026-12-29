/** Kiểm tra đầu vào: ba bài 12 câu, tổng kết và môn nên bắt đầu. */
import { askEntryChoice } from '../components/entry-dialog.js';
import { el, siteUrl } from '../components/dom.js';
import { subjectIcon } from '../components/subject-card.js';
import { actionButton, field, linkButton, selectBox } from '../components/ui.js';
import { countEntryStep, countTrial, getTrial, saveStudyGoals, submitTrial } from '../repositories/learning-repository.js';
import { freeView } from '../services/access-service.js';
import { canRetry, compactResult, loadBlocks, loadEntry, planOf, saveChoice, saveResult, startWith, weakest } from '../services/entry-service.js';
import { entryPath, loginPath } from '../services/navigation.js';
import { fromEntry, getRemark } from '../services/remark-service.js';
import { getVisibleSubjects } from '../services/subject-service.js';
import { getOffers, TrialDraft } from '../services/trial-service.js';
import { main, params, runPage, section, setTitle } from './shell.js';
import { trialResult, trialRoom } from './trial-room.js';

const CRUMBS = [['Trang chủ', 'index.html'], ['Kiểm tra đầu vào', entryPath()]];
const [subjects, offers] = await Promise.all([getVisibleSubjects(), getOffers()]);
const bySubject = new Map(subjects.map((subject) => [subject.code, subject]));
const nameOf = (item) => bySubject.get(item.subject).name;
const remarkOf = (result) => getRemark(fromEntry(result, nameOf(result)), { subject: `dau-vao:${result.subject}` });
const nextOf = (plan, results) => plan.find((item) => !results.has(item.subject));
const draftOf = (item) => new TrialDraft(`dau-vao:${item.subject}${item.track ? `:${item.track}` : ''}`);
const swap = (nodes) => { main.replaceChildren(...nodes); scrollTo({ top: 0, behavior: 'instant' }); main.querySelector('h1').focus({ preventScroll: true }); };

async function openChooser(entry) {
  const choice = await askEntryChoice({ groups: await loadBlocks(), subjects, offers, current: entry.choice });
  if (!choice) return;
  await saveChoice(choice, entry);
  location.assign(siteUrl(entryPath(nextOf(planOf(choice, offers), entry.results)?.subject)));
}

/** Điểm mục tiêu và số phút mỗi ngày, hỏi một lần sau khi đã lưu vào tài khoản. */
function goalPanel(entry, plan) {
  if (!entry.signedIn || entry.choice.minutes_per_day || localStorage.getItem('on-thi-bo-qua-muc-tieu')) return null;
  const scores = [['', 'Chưa đặt'], ...Array.from({ length: 11 }, (_, i) => String(5 + i / 2)).map((value) => [value, value.replace('.', ',')])];
  const inputs = plan.map((item) => [item.subject, selectBox({}, scores, String(entry.choice.goals?.[item.subject] ?? ''))]);
  const minutes = selectBox({}, [['15', '15 phút'], ['30', '30 phút'], ['45', '45 phút'], ['60', '1 giờ'], ['90', '1 giờ 30 phút'], ['120', '2 giờ']], '45');
  const panel = el('section', { class: 'panel entry-goals' }, el('h2', {}, 'Mục tiêu của bạn'), el('div', { class: 'entry-goals__fields' }, inputs.map(([code, input]) => field(`Điểm ${bySubject.get(code).name}`, input)), field('Học mỗi ngày', minutes)),
    el('div', { class: 'intro__actions' }, actionButton('Lưu mục tiêu', async () => {
      await saveStudyGoals(Object.fromEntries(inputs.filter(([, input]) => input.value).map(([code, input]) => [code, Number(input.value)])), Number(minutes.value));
      panel.replaceChildren(el('h2', {}, 'Mục tiêu của bạn'), el('p', { role: 'status' }, 'Đã lưu.'));
    }, { variant: 'button--plain' }), el('button', { type: 'button', class: 'button button--plain', onclick: () => { localStorage.setItem('on-thi-bo-qua-muc-tieu', '1'); panel.remove(); } }, 'Bỏ qua')));
  return panel;
}

async function summary(entry, plan) {
  setTitle('Kiểm tra đầu vào');
  const done = plan.filter((item) => entry.results.has(item.subject));
  const next = nextOf(plan, entry.results);
  const start = startWith(plan, entry.results);
  const part = start && weakest(start);
  const free = start && plan.find((item) => item.subject === start.subject).free;
  const remarks = await Promise.all(done.map((item) => remarkOf(entry.results.get(item.subject))));
  const primary = next ? linkButton(entryPath(next.subject), done.length === 0 ? `Bắt đầu với môn ${nameOf(next)}` : `Làm tiếp môn ${nameOf(next)}`)
    : !entry.signedIn ? linkButton(loginPath(entryPath()), 'Đăng nhập để lưu kết quả') : free ? linkButton(freeView(free, start.subject).path, `Làm đề miễn phí môn ${nameOf(start)}`) : linkButton('hoc-tap.html', 'Vào góc học tập');
  const card = (item, index) => {
    const result = entry.results.get(item.subject);
    const remark = remarks[done.indexOf(item)];
    const topic = result && weakest(result);
    return el('li', { class: 'entry-card', vars: { '--subject': bySubject.get(item.subject).color } }, el('div', { class: 'entry-card__head' }, subjectIcon(bySubject.get(item.subject)), el('h2', {}, nameOf(item)), el('b', {}, result ? `${result.correct}/${result.count}` : `Môn ${index + 1}/${plan.length}`)),
      result ? [remark ? el('p', { class: 'entry-card__title' }, remark.title) : null, topic ? el('p', {}, `Học trước: ${topic}`) : null, result.first ? el('p', { class: 'hint' }, `Lần đầu: ${result.first.correct}/${result.first.count}`) : null,
        el('div', { class: 'intro__actions' }, el('a', { class: 'more-link', href: siteUrl(entryPath(item.subject, true)) }, 'Xem lời giải'), canRetry(result) ? el('a', { class: 'more-link', href: siteUrl(entryPath(item.subject)) }, 'Làm lại') : null)]
        : el('p', {}, `${item.trial.questions} câu, khoảng ${item.trial.minutes} phút`));
  };
  return [section(el('div', { class: 'page-head' }, el('div', {}, el('h1', { tabindex: '-1' }, next || !start ? 'Kiểm tra đầu vào' : `Nên bắt đầu từ môn ${nameOf(start)}${part ? `, phần ${part}` : ''}`),
    el('p', { class: 'lead' }, next ? `Đã xong ${done.length}/${plan.length} môn.` : `Đã xong ${plan.length} môn.`))),
  el('div', { class: 'intro__actions entry-main' }, primary, actionButton('Đổi khối, đổi môn', () => openChooser(entry), { variant: 'button--plain' })),
  el('ul', { class: 'entry-cards' }, plan.map(card)), next ? null : goalPanel(entry, plan))];
}

/** Kết quả một môn, kèm lời giải. Lời giải do máy chủ trả lại từ câu trả lời đã có, không lưu trên máy. */
async function subjectResult(entry, plan, item, result, graded) {
  const next = nextOf(plan, entry.results);
  setTitle(`Kết quả môn ${nameOf(item)}`);
  return trialResult({ result: graded, remark: await remarkOf(result), title: `Kết quả môn ${nameOf(item)}`, crumbs: [...CRUMBS, [nameOf(item)]],
    next: next ? linkButton(entryPath(next.subject), `Làm tiếp môn ${nameOf(next)}`) : linkButton(entryPath(), 'Xem tổng kết'),
    others: next ? linkButton(entryPath(), 'Nghỉ, làm sau', 'button--plain') : null });
}

async function room(entry, plan, item) {
  const subject = bySubject.get(item.subject);
  const trial = await getTrial(item.subject, item.track);
  const draft = draftOf(item);
  setTitle(`Kiểm tra đầu vào môn ${subject.name}`);
  return trialRoom({ subject, track: trial.track, trial, draft, title: `Kiểm tra đầu vào: ${subject.name}`, step: `Môn ${plan.indexOf(item) + 1}/${plan.length}`, crumbs: [...CRUMBS, [subject.name]],
    onEvent: (event) => { countTrial(subject.code, event); countEntryStep(plan.indexOf(item) + 1, event); }, onDone: async (graded, work) => {
    const result = await saveResult(compactResult({ ...graded, subject: item.subject }, work), entry);
    draft.clear();
    entry.results.set(item.subject, result);
    history.replaceState(null, '', siteUrl(entryPath(item.subject, true)));
    swap(await subjectResult(entry, plan, item, result, graded));
  } });
}

await runPage(async () => {
  const entry = await loadEntry();
  if (!entry.choice) {
    setTitle('Kiểm tra đầu vào');
    setTimeout(() => openChooser(entry).catch(() => {}));
    return [section(el('h1', {}, 'Kiểm tra đầu vào'), el('p', { class: 'lead' }, 'Chọn khối và môn thi, làm ba bài 12 câu, rồi biết nên bắt đầu học từ đâu.'), el('div', { class: 'intro__actions' }, actionButton('Chọn khối và môn thi', () => openChooser(entry))))];
  }
  const plan = planOf(entry.choice, offers);
  const item = plan.find((one) => one.subject === params.get('mon'));
  if (!item) return summary(entry, plan);
  const result = entry.results.get(item.subject);
  if (!result || (canRetry(result) && !params.get('xem'))) return room(entry, plan, item);
  try {
    return await subjectResult(entry, plan, item, result, await submitTrial(item.subject, result.answers, result.track));
  } catch (error) {
    if (error.status !== 409) throw error;
    return summary(entry, plan); // bộ câu đã đổi: vẫn còn điểm và nhận xét ở trang tổng kết
  }
}, { needsLogin: false, isStudy: true });
