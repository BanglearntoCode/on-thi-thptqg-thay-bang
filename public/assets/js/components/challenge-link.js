/** Nút "Thách bạn bè": chỉ hiện khi môn đã mở thách đấu. Hỏi máy chủ lỗi thì không hiện gì. */
import { challengePath } from '../services/navigation.js';
import { challengeSubjects } from '../services/challenge-service.js';
import { linkButton } from './ui.js';

export function challengeLink(subject) {
  const link = linkButton(challengePath({ subject }), 'Thách bạn bè', 'button--plain');
  link.hidden = true;
  challengeSubjects().then((codes) => { link.hidden = !codes.includes(subject); }, () => {});
  return link;
}
