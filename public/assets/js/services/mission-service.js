/** Chữ của nhiệm vụ hôm nay và bản đồ chuyên đề. Số liệu do máy chủ tính (mission_today, topic_map), không vẽ DOM ở đây. */
import { attemptUrl } from './access-service.js';
import { advicePath, percent } from './stats-service.js';

const MIX = [['due', 'câu đến hạn ôn'], ['weak', 'câu thuộc chuyên đề nên học'], ['new', 'câu mới'], ['again', 'câu ôn lại']];
export const mixText = (mix) => MIX.filter(([key]) => mix[key] > 0).map(([key, label]) => `${mix[key]} ${label}`).join(', ');

/** Dải "Học tiếp" cho nhiệm vụ. Trả về null khi hôm nay không có gì để giao hoặc đã làm xong. */
export function missionStep(mission, names) {
  if (mission.state !== 'ready' && mission.state !== 'doing') return null;
  const step = { kind: 'mission', label: 'Nhiệm vụ hôm nay', title: `${mission.count} câu ${names.get(mission.subject) ?? ''}`.trim(), reason: `${mixText(mission.mix)}. Không trừ lượt.` };
  return mission.state === 'doing' ? { ...step, reason: 'Bạn đang làm dở. Câu đã làm vẫn còn.', action: 'Làm tiếp', path: attemptUrl(mission.attempt) } : { ...step, action: 'Làm nhiệm vụ', choices: mission.choices };
}
export const doneText = (mission, names) => (mission.state === 'done' ? `Bạn đã xong nhiệm vụ hôm nay.${mission.tomorrow ? ` Ngày mai là môn ${names.get(mission.tomorrow) ?? ''}.` : ''}` : null);
/** result: phần mission của result_review. */
export const fixedText = ({ due, fixed }) => (due > 0 ? `Bạn sửa được ${fixed}/${due} câu đến hạn.` : null);

/** Trạng thái của một chuyên đề, theo thứ tự cần chú ý. Định nghĩa ở docs/STATISTICS.md. */
export const LEVELS = { review: { label: 'Cần ôn', kind: 'locked' }, rising: { label: 'Đang lên', kind: 'doing' }, solid: { label: 'Vững', kind: 'active' }, unknown: { label: 'Chưa đủ dữ liệu', kind: '' } };
export const ENOUGH = 10;

export function levelReason({ state, answered, last10, last20 }) {
  if (state === 'unknown') return answered > 0 ? `Mới có ${answered}/${ENOUGH} câu trả lời.` : 'Bạn chưa làm câu nào ở đây.';
  const recent = `Đạt ${percent(last10, 1)} số điểm ở 10 câu gần nhất`;
  if (state === 'review') return `${recent}, dưới mức 70%.`;
  if (state === 'solid') return `Đạt ${percent(last20, 1)} số điểm ở ${Math.min(answered, 20)} câu gần nhất.`;
  return `${recent}. Từ 85% ở 20 câu gần nhất là vững.`;
}
/** Nơi luyện một chuyên đề: { path, text }. */
export function topicAction(topic, subject) {
  const code = topic.resource_id.split(':')[2];
  return advicePath({ access: topic.access, topic: topic.resource_id, course: topic.course, skill: topic.resource_id.startsWith('standard:') || topic.is_skill ? code : null }, subject);
}
