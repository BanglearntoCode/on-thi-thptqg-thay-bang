/** Nút "Luyện lại câu sai". Mỗi bộ luyện chỉ thuộc một chuyên đề, vì lượt làm tính cho chuyên đề đó; có nhiều chuyên đề thì cho chọn. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton } from '../components/ui.js';
import { listMistakeTopics, startMistakePractice } from '../repositories/learning-repository.js';
import { attemptPath } from '../services/navigation.js';

const describe = ({ questions, access }) => (access.allowed_actions.includes('start') ? `${questions} câu, còn ${access.remaining} lượt`
  : access.allowed_actions.includes('resume') ? `${questions} câu, đã hết lượt, còn một bài làm dở` : access.access_reason === 'no_attempts_left' ? `${questions} câu, đã hết lượt` : `${questions} câu, đang khóa`);
const canOpen = ({ access }) => access.allowed_actions.some((action) => action === 'start' || action === 'resume');

export function mistakeButton(subject, options = {}) {
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một lượt
  const open = async (topic) => location.assign(siteUrl(attemptPath(topic.access.allowed_actions.includes('start') ? await startMistakePractice(subject, clientId, topic.code) : topic.access.resume_attempt_id)));
  return actionButton('Luyện lại câu sai', async () => {
    const topics = await listMistakeTopics(subject);
    if (topics.length === 0) throw new Error('Không còn câu sai nào cần luyện lại');
    if (topics.length === 1) {
      if (!canOpen(topics[0])) throw new Error(`${topics[0].title}: ${describe(topics[0])}`);
      await open(topics[0]);
      return;
    }
    const dialog = el('dialog', { class: 'dialog', 'aria-label': 'Chọn chuyên đề', onclose: () => dialog.remove() }, el('h2', {}, 'Chọn chuyên đề'), el('p', {}, 'Lượt luyện được tính cho chuyên đề bạn chọn.'),
      el('ul', { class: 'row-list' }, topics.map((topic) => el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('h3', {}, topic.title), el('p', {}, describe(topic))),
        canOpen(topic) ? actionButton('Luyện', () => open(topic), { variant: 'button--small' }) : null))),
      el('div', { class: 'dialog__actions' }, el('button', { type: 'button', class: 'button button--plain', onclick: () => dialog.close() }, 'Đóng')));
    document.body.append(dialog);
    dialog.showModal();
  }, options);
}
