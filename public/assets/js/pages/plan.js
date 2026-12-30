/** Lộ trình tới ngày thi: lo-trinh.html. Mỗi tuần một mục, tuần này mở sẵn; học sinh dời được chuyên đề sang tuần khác. */
import { el, siteUrl } from '../components/dom.js';
import { subjectIcon } from '../components/subject-card.js';
import { actionButton, badge, emptyState, field, linkButton, progress, selectBox } from '../components/ui.js';
import { getMyLearning, getMyTasks, getStudyPlan, movePlanTopic } from '../repositories/learning-repository.js';
import { tidyTitle } from '../services/format.js';
import { entryPath, goalPath } from '../services/navigation.js';
import { examCountdown } from '../services/news-service.js';
import { isDone, itemAction, itemSize, itemTitle, mergeItems, PHASES, weekDates, weekName, weekProgress } from '../services/plan-service.js';
import { getVisibleSubjects } from '../services/subject-service.js';
import { countTasks, openArea, runPage, section, setTitle } from './shell.js';

/** Hộp chọn tuần. Trả về lộ trình mới, hoặc null khi bấm Quay lại. */
function askWeek(plan, item) {
  return new Promise((resolve) => {
    let changed = null;
    const now = plan.weeks.findIndex((week) => week.items.some((other) => other.topic === item.topic));
    const week = selectBox({}, plan.weeks.map((other, index) => [other.start, `${weekName(index)}, ${weekDates(other.start)}`]), plan.moves[item.topic] ?? plan.weeks[Math.max(0, now)].start);
    const send = (value) => async () => { changed = await movePlanTopic(item.topic, value()); dialog.close(); };
    const dialog = el('dialog', { class: 'dialog', 'aria-labelledby': 'doi-tuan', onclose: () => { dialog.remove(); resolve(changed); } }, el('h2', { id: 'doi-tuan' }, `Dời ${itemTitle(item, plan.names)}`),
      field('Học vào', week), el('p', { class: 'hint' }, 'Các chuyên đề khác tự xếp lại cho vừa thời gian của bạn.'),
      el('div', { class: 'dialog__actions' }, el('button', { type: 'button', class: 'button button--plain', onclick: () => dialog.close() }, 'Quay lại'),
        plan.moves[item.topic] ? actionButton('Bỏ dời', send(() => null), { variant: 'button--plain' }) : null, actionButton('Dời', send(() => week.value))));
    document.body.append(dialog);
    dialog.showModal();
  });
}

function weekView(plan, week, index, bySubject, redraw) {
  const isNow = index === 0;
  const items = mergeItems(isNow ? plan.now : week.items);
  const row = (item) => {
    const subject = bySubject.get(item.subject);
    const action = isNow && !isDone(item) ? itemAction(item) : null;
    return el('li', { class: 'plan-item', 'data-topic': item.topic }, subjectIcon(subject),
      el('div', { class: 'plan-item__body' }, el('b', {}, `${subject.shortName ?? subject.name}: ${itemTitle(item, plan.names)}`), el('small', {}, isNow && item.done > 0 && !isDone(item) ? `Đã làm ${item.done}/${item.questions} câu` : itemSize(item))),
      el('div', { class: 'plan-item__actions' }, isNow && isDone(item) ? badge('Xong', 'active') : null, action ? (action.path ? el('a', { class: 'button button--small button--plain', href: siteUrl(action.path) }, action.text) : badge(action.text, 'locked')) : null,
        item.kind === 'topic' && !isDone(item) ? el('button', { type: 'button', class: 'link-button', 'aria-label': `Dời ${itemTitle(item, plan.names)} sang tuần khác`, onclick: async () => { const next = await askWeek(plan, item); if (next) redraw(next); } }, 'Dời') : null));
  };
  const { done, count } = isNow ? weekProgress(items) : {};
  return el('li', {}, el('details', { class: 'panel plan-week', open: isNow }, el('summary', {}, el('h2', {}, weekName(index)), el('span', {}, weekDates(week.start)), el('span', { class: 'plan-week__phase' }, PHASES[week.phase])),
    isNow ? progress(done, count, 'việc của tuần') : null, items.length > 0 ? el('ul', { class: 'plan-items' }, items.map(row)) : el('p', {}, 'Tuần này ngắn, bạn làm nhiệm vụ mỗi ngày là đủ.')));
}

const laterView = (plan, bySubject) => (plan.later.length === 0 ? null : el('section', { class: 'panel', id: 'de-sau' }, el('h2', {}, 'Để sau'),
  el('p', {}, `Thời gian còn lại chưa đủ cho ${plan.later.length} chuyên đề ít ra trong đề hơn. `, el('a', { href: siteUrl(goalPath) }, 'Tăng số phút mỗi ngày'), ' thì lộ trình tự thêm vào.'),
  el('ul', { class: 'plan-later' }, plan.later.map((item) => el('li', {}, `${bySubject.get(item.subject)?.name}: ${tidyTitle(plan.names[item.topic] ?? '')}`)))));

function planView(plan, bySubject, redraw) {
  const head = (text) => el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Lộ trình tới ngày thi'), text ? el('p', { class: 'lead' }, text) : null));
  if (plan.state === 'over') return [head(null), emptyState('Kỳ thi đã bắt đầu', 'Chúc bạn làm bài thật tốt.')];
  const count = examCountdown(plan.exam);
  if (plan.state === 'no_choice') return [head(count?.text), emptyState('Bạn chưa chọn môn thi', 'Chọn môn thì website xếp việc từng tuần cho bạn.', linkButton('hoc-tap.html#mon-thi', 'Chọn môn thi'))];
  const missing = plan.no_entry.map((code) => bySubject.get(code)?.name).filter(Boolean);
  return [head(count?.text), el('p', { class: 'plan-pace' }, `Đang xếp theo ${plan.minutes} phút mỗi ngày. `, el('a', { href: siteUrl(goalPath) }, plan.has_minutes ? 'Đổi số phút' : 'Đặt số phút của bạn')),
    plan.carried ? el('p', { class: 'notice', role: 'status' }, 'Phần chưa xong tuần trước đã chia đều vào các tuần tới.') : null,
    missing.length > 0 ? el('div', { class: 'panel plan-entry' }, el('p', {}, `Làm bài đầu vào môn ${missing.join(', ')} để lộ trình sát với bạn hơn. Mỗi môn 12 câu.`), linkButton(entryPath(plan.no_entry[0]), 'Làm bài đầu vào', 'button--small button--plain')) : null,
    el('ol', { class: 'plan-weeks' }, plan.weeks.map((week, index) => weekView(plan, week, index, bySubject, redraw))), laterView(plan, bySubject)].filter(Boolean);
}

await runPage(async () => {
  const [data, plan, subjects] = await Promise.all([getMyLearning(), getStudyPlan(), getVisibleSubjects()]);
  openArea(data.roles, { name: data.name });
  getMyTasks().then(countTasks, () => {});
  setTitle('Lộ trình tới ngày thi');
  const bySubject = new Map(subjects.map((subject) => [subject.code, subject]));
  const host = el('div', { class: 'plan' });
  const draw = (next) => host.replaceChildren(...planView(next, bySubject, draw));
  draw(plan);
  return [section(host)];
}, { area: { area: 'student', current: 'hom-nay' } });
