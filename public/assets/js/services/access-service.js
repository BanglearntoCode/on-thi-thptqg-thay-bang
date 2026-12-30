/** Lời báo quyền học, dùng chung mọi trang. Mọi con số và lý do lấy từ máy chủ (study_access, study_home); ở đây chỉ chọn chữ và đường dẫn. */
import { attemptPath, courseHomePath, examPath, freeListPath, learningPath, loginPath, modulePath, readingAttemptPath, readingPracticePath, topicPath, topicPracticePath } from './navigation.js';

export const codePath = `${learningPath}#ma-hoc`;
export const historyPath = `${learningPath}#bai-da-lam`;
export const attemptUrl = ({ engine, id }) => (engine === 'reading' ? readingAttemptPath(id) : attemptPath(id));

const LOCKED = { not_released: 'Đang chuẩn bị', archived: 'Đã cất', not_found: 'Không còn', no_access: 'Cần mã học', paused: 'Đang sửa nội dung' };

/** Nhãn của một chuyên đề hoặc đề: { text, kind, locked }. kind là màu của nhãn. */
export function accessStatus(access) {
  if (access.allowed_actions.includes('resume')) return { text: 'Đang làm dở', kind: 'doing', locked: false };
  if (access.access_reason === 'locked') return { text: `Còn ${access.missing_topics.length} chuyên đề`, kind: '', locked: true };
  if (access.access_reason === 'no_attempts_left') return { text: 'Hết lượt', kind: '', locked: true };
  if (access.access_reason !== 'ok') return { text: LOCKED[access.access_reason] ?? 'Đang khóa', kind: '', locked: true };
  return { text: `Còn ${access.remaining}/${access.limit} lượt`, kind: access.consumed > 0 ? 'active' : '', locked: false };
}

/** Một câu nói rõ lượt còn lại và lượt đó tính cho cái gì. scope: "đề này", "chuyên đề này, chung cho mọi bộ luyện". */
export const attemptsText = (access, scope) => (access.remaining === 0 ? `Bạn đã dùng hết ${access.limit} lượt của ${scope}.` : `Bạn còn ${access.remaining}/${access.limit} lượt cho ${scope}.`);

const TOPIC_STATES = { new: 'chưa làm bài nào', doing: 'đang làm dở, chưa nộp', waiting: 'đã nộp, đang chờ chấm', exhausted: 'đã hết lượt, bạn báo thầy nhé' };
export const topicStateText = (topic) => TOPIC_STATES[topic.state] ?? '';

/** Trang của một chuyên đề còn thiếu. */
export function missingTopicPath(topic) {
  const [engine, , code] = topic.resource_id.split(':');
  return engine === 'reading' ? topicPath(code) : topic.module ? modulePath(topic.module) : null;
}

/** Lối luyện chuyên đề lấy câu từ khóa đề (withPractice). units là số chuyên đề đủ câu, null khi chưa đếm. */
function practiceView({ course, state, units }) {
  const home = topicPracticePath(course);
  if (state !== 'open') return { text: 'Cần mã học', path: state === 'guest' ? loginPath(home) : codePath };
  if (units === 0) return { text: 'Đang chuẩn bị', path: null };
  return { text: units === null ? 'Luyện theo chuyên đề' : `Luyện ${units} chuyên đề`, path: home };
}

const UNITS = { topic: 'chuyên đề', exam: 'đề' };
/** Một lối vào của môn: { text, path, resume }. path null nghĩa là chưa có gì để mở. */
export function entryView(entry, subject) {
  if (!entry || entry.state === 'preparing') return { text: 'Đang chuẩn bị', path: null };
  if (entry.style === 'practice') return practiceView(entry);
  const home = entry.style === 'skills' ? readingPracticePath(subject) : courseHomePath({ engine: entry.engine, kind: entry.kind, code: entry.course }, subject);
  const some = `${entry.granted}/${entry.units} ${UNITS[entry.kind]}`;
  return {
    guest: { text: 'Cần mã học', path: loginPath(home) },
    code: { text: 'Cần mã học', path: codePath },
    resume: { text: 'Tiếp tục bài', path: home, resume: entry.resume },
    locked: { text: `Còn ${entry.missing} chuyên đề`, path: home },
    open: { text: entry.granted < entry.units ? `Được học ${some}` : entry.style === 'skills' ? 'Luyện theo dạng bài' : `${entry.units} ${UNITS[entry.kind]}`, path: home },
  }[entry.state];
}

/** Đề miễn phí của môn (phần free trong trial_home): { text, path }. Khách thì đăng nhập xong quay lại đúng đề. */
export function freeView(free, subject) {
  const home = free.engine === 'reading' ? freeListPath(subject) : examPath(free.code);
  if (!free.access) return { text: 'Đăng nhập, không cần mã', path: loginPath(home) };
  if (free.access.resume_attempt_id) return { text: 'Đang làm dở', path: attemptUrl({ engine: free.engine, id: free.access.resume_attempt_id }) };
  return { text: `Còn ${free.access.remaining}/${free.access.limit} lượt`, path: home };
}
