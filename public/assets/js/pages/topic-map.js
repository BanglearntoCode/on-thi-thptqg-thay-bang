/** Bản đồ chuyên đề của học sinh ở trang môn học: mỗi chuyên đề một trạng thái, bấm vào thấy vì sao và nút luyện. */
import { el, siteUrl } from '../components/dom.js';
import { badge } from '../components/ui.js';
import { getTopicMap } from '../repositories/learning-repository.js';
import { tidyTitle } from '../services/format.js';
import { levelReason, LEVELS, topicAction } from '../services/mission-service.js';

function topicItem(topic, subject) {
  const { label, kind } = LEVELS[topic.state];
  const action = topicAction(topic, subject);
  return el('li', {}, el('details', { class: 'topic-map__item', 'data-state': topic.state }, el('summary', {}, el('span', {}, tidyTitle(topic.title)), badge(label, kind)),
    el('div', { class: 'topic-map__why' }, el('p', {}, levelReason(topic)), action.path ? el('a', { class: 'button button--small button--plain', href: siteUrl(action.path) }, 'Luyện chuyên đề này') : badge(action.text, 'locked'))));
}

/** Trả về null khi môn chưa có chuyên đề nào mở. */
export async function topicMap(subject) {
  const topics = await getTopicMap(subject);
  if (topics.length === 0) return null;
  const known = Object.keys(LEVELS).filter((state) => state !== 'unknown').flatMap((state) => topics.filter((topic) => topic.state === state));
  const unknown = topics.filter((topic) => topic.state === 'unknown');
  const list = (items) => el('ul', { class: 'topic-map' }, items.map((topic) => topicItem(topic, subject)));
  return el('section', { class: 'panel', id: 'ban-do' }, el('h2', {}, 'Bản đồ chuyên đề'), known.length > 0 ? list(known) : el('p', {}, 'Trả lời từ 10 câu ở một chuyên đề thì trạng thái sẽ hiện ở đây.'),
    unknown.length > 0 ? el('details', { class: 'topic-map__rest' }, el('summary', {}, `${unknown.length} chuyên đề chưa đủ dữ liệu`), list(unknown)) : null);
}
