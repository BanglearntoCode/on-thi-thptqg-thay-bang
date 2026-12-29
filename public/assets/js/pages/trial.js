/** Làm thử 12 câu không cần đăng nhập. Máy chủ giữ đáp án và chỉ trả về sau khi nộp; không lưu gì của khách. */
import { contactBox } from '../components/contact.js';
import { el, siteUrl } from '../components/dom.js';
import { subjectIcon } from '../components/subject-card.js';
import { alertBox, emptyState, linkButton } from '../components/ui.js';
import { SITE } from '../config/site.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { getTrial } from '../repositories/learning-repository.js';
import { freeView } from '../services/access-service.js';
import { loginPath, trialPath } from '../services/navigation.js';
import { fromTrial, getRemark } from '../services/remark-service.js';
import { getSubject, getVisibleSubjects } from '../services/subject-service.js';
import { getOffers, listTrialQuestions, offerOf, TrialDraft } from '../services/trial-service.js';
import { main, params, runPage, section, setTitle } from './shell.js';
import { trialResult, trialRoom } from './trial-room.js';

/** Chọn môn khi địa chỉ chưa có môn, hoặc môn đó chưa có bài thử. Môn có bài riêng cho từng định hướng thì mỗi định hướng một ô. */
async function chooser(message = null) {
  const [offers, subjects] = await Promise.all([getOffers(), getVisibleSubjects()]);
  const open = subjects.filter((subject) => offers.get(subject.code)?.trial).flatMap((subject) => {
    const own = (subject.tracks ?? []).filter((track) => offers.get(subject.code).tracks?.some((item) => item.code === track.code && item.trial));
    return own.length > 0 ? own.map((track) => ({ subject, track, trial: offerOf(offers.get(subject.code), track.code).trial })) : [{ subject, trial: offers.get(subject.code).trial }];
  });
  setTitle('Làm thử');
  return [section(el('h1', {}, 'Chọn môn làm thử'), message ? alertBox(message) : null, open.length === 0 ? emptyState('Bài thử đang được cập nhật', 'Bạn quay lại sau nhé.', linkButton('index.html', 'Về trang chủ'))
    : el('ul', { class: 'trial-picks' }, open.map(({ subject, track, trial }) => el('li', {}, el('a', { class: 'trial-pick', href: siteUrl(trialPath(subject.code, track?.code)), vars: { '--subject': subject.color } }, subjectIcon(subject),
      el('span', {}, el('b', {}, track ? `${subject.name}: ${track.name}` : subject.name), el('small', {}, `${trial.questions} câu, khoảng ${trial.minutes} phút`)))))))];
}

async function trialPage(subject, track) {
  const [trial, offers] = await Promise.all([getTrial(subject.code, track), getOffers()]);
  const draft = new TrialDraft(subject.code + (trial.track ? `:${trial.track}` : ''));
  const title = `Làm thử môn ${subject.name}`;
  setTitle(title);
  const restart = async () => {
    draft.clear();
    location.assign(siteUrl(trialPath(subject.code, track)));
    if (location.hash) location.reload();
  };
  return trialRoom({ subject, track: trial.track, trial, draft, title, crumbs: [['Trang chủ', 'index.html'], ['Làm thử', 'lam-thu.html'], [subject.name]], onDone: async (result, { seconds, limit, id }) => {
    const remark = await getRemark(fromTrial({ id, subjectName: subject.name, result, questions: listTrialQuestions(result), seconds, limit }), { subject: subject.code });
    const offer = offerOf(offers.get(subject.code), trial.track);
    const free = offer?.free ? freeView(offer.free, subject.code) : null;
    const signedIn = looksSignedIn();
    setTitle(`Kết quả làm thử môn ${subject.name}`);
    main.replaceChildren(...trialResult({ result, remark, title: `Kết quả làm thử môn ${subject.name}`, crumbs: [['Trang chủ', 'index.html'], ['Làm thử', 'lam-thu.html'], ['Kết quả']],
      next: free ? linkButton(free.path, signedIn ? 'Làm 1 đề miễn phí' : 'Đăng nhập để làm 1 đề miễn phí') : signedIn ? null : linkButton(loginPath(), 'Đăng nhập'),
      tail: el('section', { class: 'panel trial-next' }, el('h2', {}, 'Học tiếp'),
        free ? el('p', {}, `Đề miễn phí: ${offer.free.title}, ${offer.free.questions} câu trong ${offer.free.minutes} phút. Chỉ cần đăng nhập Google, không cần mã học.`) : null,
        el('div', { class: 'intro__actions' }, el('button', { type: 'button', class: 'button button--plain', onclick: restart }, 'Làm lại từ đầu'), linkButton('lam-thu.html', 'Chọn môn khác', 'button--plain')),
        contactBox(`Muốn học cả khóa, bạn hỏi ${SITE.teacher} để nhận mã học`)) }));
    scrollTo({ top: 0, behavior: 'instant' });
    main.querySelector('h1').focus({ preventScroll: true });
  } });
}

await runPage(async () => {
  const code = params.get('mon');
  if (!code) return chooser();
  const subject = await getSubject(code);
  if (!subject) return chooser('Không tìm thấy môn này, bạn chọn một môn bên dưới.');
  try {
    return await trialPage(subject, params.get('dh'));
  } catch (error) {
    if ([404, 409].includes(error.status)) return chooser(error.message);
    throw error;
  }
}, { needsLogin: false, isStudy: true });
