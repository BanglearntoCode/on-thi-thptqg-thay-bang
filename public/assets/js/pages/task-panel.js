/** Bài được giao, ở góc học tập. Còn nhận lượt mới hay không do máy chủ quyết định. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, badge, linkButton } from '../components/ui.js';
import { startTask } from '../repositories/learning-repository.js';
import { accessStatus, attemptUrl } from '../services/access-service.js';
import { taskStatus } from '../services/class-service.js';
import { formatDateTime, tidyTitle } from '../services/format.js';
import { modulePath, readingPracticePath, readingResultPath, resultPath, topicPath } from '../services/navigation.js';

const topicPage = (task) => {
  const [engine, , code] = task.resource_id.split(':');
  if (engine === 'standard') return task.module ? modulePath(task.module) : null;
  return task.is_skill ? readingPracticePath(task.subject) : topicPath(code);
};

export function taskAction(task) {
  const { mine, access } = task;
  if (mine.state === 'graded' || mine.state === 'pending') return linkButton(mine.engine === 'reading' ? readingResultPath(mine.attempt_id) : resultPath(mine.attempt_id), 'Xem kết quả', 'button--small button--plain');
  const actions = access.allowed_actions;
  const isTopic = task.resource_id.split(':')[1] === 'topic';
  const open = actions.includes('resume') || (task.can_start && actions.includes('start'));
  if (!open) return badge(task.can_start ? accessStatus(access).text : new Date(task.opens_at) > new Date() ? 'Chưa tới giờ mở' : 'Đã đóng');
  const path = isTopic ? topicPage(task) : null;
  if (path) return linkButton(path, 'Vào chuyên đề', 'button--small');
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một lượt
  return actionButton(actions.includes('resume') ? 'Làm tiếp' : 'Bắt đầu làm', async () => { location.assign(siteUrl(attemptUrl(await startTask(task.id, clientId)))); }, { variant: 'button--small',
    confirm: actions.includes('resume') ? undefined : { title: `Bắt đầu ${tidyTitle(task.title)}?`, body: `Hạn nộp ${formatDateTime(task.due_at)}. Bắt đầu là dùng một lượt, bạn còn ${access.remaining}/${access.limit} lượt.` } });
}

/** names: mã môn sang tên môn. Trả về null khi chưa được giao bài nào. */
export function taskPanel(tasks, names) {
  if (tasks.length === 0) return null;
  const isDone = (task) => ['graded', 'pending'].includes(task.mine.state);
  const row = (task) => { const status = taskStatus(task.mine); return el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('h3', {}, tidyTitle(task.title)), el('p', {}, `${names.get(task.subject) ?? ''}, hạn ${formatDateTime(task.due_at)}`), task.note ? el('p', {}, `Thầy cô dặn: ${task.note}`) : null),
    badge(status.text, status.kind), taskAction(task)); };
  const [waiting, done] = [tasks.filter((task) => !isDone(task)), tasks.filter(isDone)];
  return el('section', { class: 'panel task-panel', id: 'bai-duoc-giao' }, el('h2', {}, 'Bài được giao'), waiting.length === 0 ? el('p', {}, 'Bạn đã làm hết bài được giao.') : el('ul', { class: 'row-list' }, waiting.map(row)),
    done.length > 0 ? el('details', {}, el('summary', {}, `Đã làm (${done.length})`), el('ul', { class: 'row-list' }, done.map(row))) : null);
}
