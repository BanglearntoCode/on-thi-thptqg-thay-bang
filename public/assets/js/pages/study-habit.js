/** Phần đầu mục Chăm học: streak, lịch ngày học và so sánh bốn tuần gần nhất. */
import { el, icon } from '../components/dom.js';
import { alertBox, linkButton, progress } from '../components/ui.js';
import { getStudyCalendar, getStudyDay, getStudyWeeks } from '../repositories/learning-repository.js';
import { formatNumber } from '../services/format.js';
import { learningPath } from '../services/navigation.js';
import { showDay } from '../services/news-service.js';
import { percent } from '../services/stats-service.js';
import { badgesOf, levelOf, LEVELS, monthGrid, monthOf, monthTitle, ruleLines, shiftMonth, tonightText, weekLabel } from '../services/study-habit.js';
import { showStreakNews } from './streak-news.js';

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const MONTHS_BACK = 11; // máy chủ trả về 366 ngày gần nhất

function streakPanel({ chain, tonight, rule }) {
  const { won, next } = badgesOf(chain.longest);
  const minutes = tonight.state === 'done' ? rule.minutes : Math.min(tonight.minutes, rule.minutes);
  return el('section', { class: 'panel streak', 'aria-label': 'Streak' },
    el('div', { class: 'streak__now', 'data-on': chain.current > 0 }, icon('flame'), el('p', {}, el('b', {}, chain.current), ' streak')),
    el('dl', { class: 'facts-list' }, el('dt', {}, 'Chuỗi dài nhất'), el('dd', {}, `${chain.longest} ngày`), rule.misses > 0 ? [el('dt', {}, 'Tuần này còn được lỡ'), el('dd', {}, `${chain.misses_left} ngày`)] : null),
    el('div', { class: 'streak__tonight' }, ['open', 'done'].includes(tonight.state) ? progress(minutes, rule.minutes, 'phút tối nay') : null, el('p', {}, tonightText(tonight, rule)),
      linkButton(`${learningPath}#hom-nay`, 'Học tiếp')),
    el('div', { class: 'streak__badges' }, won.length > 0 ? el('ul', { 'aria-label': 'Huy hiệu đã nhận' }, won.map((days) => el('li', {}, icon('star', 'icon icon--small'), `${days} ngày`))) : null, next ? el('p', { class: 'hint' }, `Huy hiệu tiếp theo: ${next} ngày.`) : null),
    el('details', {}, el('summary', {}, 'Cách tính'), el('ul', { class: 'rules' }, ruleLines(rule).map((line) => el('li', {}, line)))));
}

function calendarPanel({ today, days }, names) {
  const known = new Map(days.map((item) => [item.day, item]));
  const wide = matchMedia('(min-width: 900px)');
  const thisMonth = monthOf(today);
  const first = shiftMonth(thisMonth, -MONTHS_BACK);
  let last = thisMonth;
  let picked = null;
  let request = 0;
  const months = el('div', { class: 'calendar__months' });
  const detail = el('p', { class: 'calendar__detail', role: 'status' }, 'Bấm một ngày để xem hôm đó bạn đã học gì.');

  const describe = async (day) => {
    const mine = ++request;
    picked = day;
    draw();
    months.querySelector(`[data-day="${day}"]`)?.focus();
    detail.textContent = 'Đang tải…';
    try {
      const { minutes, answers, subjects, streak } = await getStudyDay(day);
      if (mine !== request) return;
      const parts = [minutes > 0 ? `${minutes} phút` : null, answers > 0 ? `${answers} câu` : null, subjects.length > 0 ? subjects.map((code) => names.get(code) ?? code).join(', ') : null].filter(Boolean);
      detail.replaceChildren(el('b', {}, `${showDay(day)}: `), parts.length > 0 ? `${parts.join(', ')}.` : 'chưa có thời gian học.', streak ? ' Đạt streak.' : '');
    } catch (error) {
      if (mine === request) detail.textContent = error.message;
    }
  };
  const cell = (day) => {
    const { minutes = 0, streak = false } = known.get(day) ?? {};
    return el('button', { type: 'button', class: 'calendar__day', 'data-day': day, 'data-level': levelOf(minutes), disabled: day > today, 'aria-pressed': String(day === picked), 'aria-current': day === today ? 'date' : null,
      'aria-label': `${showDay(day)}, ${minutes > 0 ? `${minutes} phút` : 'chưa học'}${streak ? ', đạt streak' : ''}`, onclick: () => describe(day) }, String(Number(day.slice(8))), streak ? icon('flame', 'icon icon--tiny') : null);
  };
  const monthView = (month) => {
    const { lead, days: list } = monthGrid(month);
    return el('div', { class: 'calendar__month', role: 'group', 'aria-label': monthTitle(month) }, el('h3', {}, monthTitle(month)),
      el('div', { class: 'calendar__grid' }, WEEKDAYS.map((name) => el('span', { class: 'calendar__weekday', 'aria-hidden': 'true' }, name)), Array.from({ length: lead }, () => el('span')), list.map(cell)));
  };
  const step = (label, name, by) => el('button', { type: 'button', class: 'calendar__step', 'aria-label': label, onclick: () => { last = shiftMonth(last, by); draw(); } }, icon(name));
  const back = step('Tháng trước', 'previous', -1);
  const forward = step('Tháng sau', 'next', 1);
  function draw() {
    const count = wide.matches ? 3 : 1;
    const shown = Array.from({ length: count }, (_, index) => shiftMonth(last, index - count + 1));
    months.replaceChildren(...shown.map(monthView));
    back.disabled = shown[0] <= first;
    forward.disabled = last >= thisMonth;
  }
  wide.addEventListener('change', draw);
  draw();
  return el('section', { class: 'panel calendar', id: 'lich-hoc' }, el('div', { class: 'calendar__head' }, el('h2', {}, 'Lịch học'), el('div', {}, back, forward)), months, detail,
    el('ul', { class: 'calendar__legend', 'aria-label': 'Chú thích màu' }, LEVELS.map(([, label], level) => el('li', {}, el('span', { 'data-level': level }), label)), el('li', {}, icon('flame', 'icon icon--tiny'), 'Đạt streak')));
}

/** Bốn tuần gần nhất. Chưa có gì thì ẩn. */
function weeksPanel(weeks) {
  if (weeks.every((week) => week.minutes === 0 && week.answers === 0 && week.average === null)) return null;
  const rows = [['Phút học', (week) => String(week.minutes)], ['Số câu', (week) => String(week.answers)], ['Tỷ lệ đúng', (week) => (week.answers > 0 ? percent(week.correct, week.answers) : 'Chưa có')], ['Điểm đề', (week) => (week.average === null ? 'Chưa có' : formatNumber(week.average))]];
  return el('section', { class: 'panel' }, el('h2', {}, 'Bốn tuần gần nhất'), el('div', { class: 'weeks' }, weeks.map((week, index) => el('section', { class: 'weeks__item', 'aria-label': `Tuần ${weekLabel(week.start)}` },
    el('h3', {}, index === weeks.length - 1 ? 'Tuần này' : weekLabel(week.start)), el('dl', { class: 'facts-list' }, rows.flatMap(([label, value]) => [el('dt', {}, label), el('dd', {}, value(week))]))))));
}

/** names: mã môn -> tên môn. */
export function studyHabit(names) {
  const host = el('div', { class: 'habit' });
  const load = async () => {
    host.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    try {
      const [calendar, weeks] = await Promise.all([getStudyCalendar(), getStudyWeeks()]);
      host.replaceChildren(...[streakPanel(calendar), calendarPanel(calendar, names), weeksPanel(weeks)].filter(Boolean));
      if (calendar.days.some((item) => item.streak)) showStreakNews().catch(() => {});
    } catch (error) {
      if (error.status === undefined) console.error(error);
      host.replaceChildren(alertBox(error.message, 'error'), el('button', { type: 'button', class: 'button', onclick: load }, 'Thử lại'));
    }
  };
  load();
  return host;
}
