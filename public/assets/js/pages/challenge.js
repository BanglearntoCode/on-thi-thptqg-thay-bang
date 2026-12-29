/** Thách đấu 5 câu. Có mã link: bạn bè làm ngay không cần đăng nhập. Không có mã: người đã đăng nhập tạo và quản lý link của mình. */
import { el, siteUrl } from '../components/dom.js';
import { subjectIcon } from '../components/subject-card.js';
import { actionButton, alertBox, badge, emptyState, field, linkButton, selectBox } from '../components/ui.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { createChallenge, getChallengeHome, getChallengeTable, nameChallenge, removeChallenge, reportChallenge, startChallenge, submitChallenge, viewChallenge } from '../repositories/challenge-repository.js';
import { freeView } from '../services/access-service.js';
import { CHALLENGE_STATES, ChallengeDraft, compare, inviteText, randomNickname } from '../services/challenge-service.js';
import { formatClock, formatDateTime } from '../services/format.js';
import { challengePath, trialPath } from '../services/navigation.js';
import { rememberChallenge } from '../services/signup-source.js';
import { getSubject, getVisibleSubjects } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';
import { main, params, runPage, section, setTitle } from './shell.js';
import { trialResult, trialRoom } from './trial-room.js';

const HOME = ['Thách đấu', 'thach-dau.html'];
const show = (nodes) => {
  main.replaceChildren(...nodes);
  scrollTo({ top: 0, behavior: 'instant' });
  main.querySelector('h1').focus({ preventScroll: true });
};
const nameInput = (value) => el('input', { type: 'text', maxlength: 20, autocomplete: 'off', value });

/** Bảng của link. onRemove: người tạo gỡ được từng dòng. */
function scoreTable(rows, onRemove = null) {
  return el('ol', { class: 'duel-table' }, rows.map((row) => el('li', { 'data-me': row.is_me },
    el('b', {}, row.nickname ?? 'Bạn'), row.is_creator ? badge('Người thách') : row.is_me && row.nickname ? badge('Bạn', 'active') : null,
    el('span', { class: 'duel-table__score' }, `${row.correct} câu, ${formatClock(row.seconds)}`),
    onRemove && !row.is_creator ? actionButton('Gỡ', () => onRemove(row), { variant: 'button--small button--plain', confirm: { title: `Gỡ ${row.nickname} khỏi bảng?`, body: 'Người này không tự vào lại bảng được.', accept: 'Gỡ' } }) : null)));
}

/** Gửi link bằng menu chia sẻ của máy, hoặc chép để dán. Học sinh sửa được lời mời, website không tự đăng thay. */
function sharePanel(code, text) {
  const url = new URL(siteUrl(challengePath({ code })), location.href).href;
  const words = el('textarea', { rows: 2, maxlength: 200 }, text);
  const address = el('input', { type: 'text', readonly: true, value: url, onfocus: () => address.select() });
  const status = el('p', { class: 'hint', role: 'status' });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${words.value.trim()} ${url}`.trim());
      status.textContent = 'Đã chép. Bạn dán vào Zalo hoặc Messenger để gửi.';
    } catch {
      address.focus();
      status.textContent = 'Bạn giữ ngón tay vào ô địa chỉ rồi chọn Sao chép.';
    }
  };
  const share = async () => {
    try { await navigator.share({ text: words.value.trim(), url }); } catch (error) { if (error.name !== 'AbortError') await copy(); }
  };
  const canShare = typeof navigator.share === 'function';
  return el('div', { class: 'duel-share' }, field('Lời mời', words), field('Địa chỉ link', address),
    el('div', { class: 'intro__actions' }, canShare ? el('button', { type: 'button', class: 'button', onclick: share }, 'Gửi cho bạn bè') : null,
      el('button', { type: 'button', class: `button ${canShare ? 'button--plain' : ''}`.trim(), onclick: copy }, 'Chép link')), status);
}

/** Ô đặt biệt danh sau khi làm xong. Không đặt thì không có tên trong bảng. */
function namePanel({ code, ticket, info }) {
  const host = el('section', { class: 'panel' });
  const draw = (table, name) => {
    const input = nameInput(name ?? randomNickname());
    const save = async () => { const rows = await nameChallenge(code, ticket, input.value); draw(rows, rows.find((row) => row.is_me).nickname); };
    host.replaceChildren(el('h2', {}, 'Bảng của link này'), scoreTable(table),
      ...(info.is_saved ? [el('div', { class: 'duel-name' }, field(name ? 'Biệt danh của bạn' : 'Đặt biệt danh để vào bảng', input, 'Đừng dùng họ tên thật.'), actionButton(name ? 'Đổi biệt danh' : 'Vào bảng', save, { variant: 'button--plain' }))]
        : [el('p', {}, 'Link này đã đủ 50 người nên điểm của bạn không vào bảng.')]));
  };
  draw(info.table, info.my_name);
  return host;
}

/** Trang sau khi nộp: người tạo nhận link, người nhận so điểm. */
async function resultPage(code, draft, result) {
  const info = result.challenge;
  const subject = await getSubject(result.subject);
  const crumbs = [['Trang chủ', 'index.html'], HOME, ['Kết quả']];
  const gone = 5 - result.count;
  const note = gone > 0 ? el('p', {}, `${gone} câu đã được thu hồi nên không tính điểm.`) : null;
  if (info.is_mine) {
    setTitle('Link thách đấu đã sẵn sàng');
    return trialResult({ result, title: 'Link của bạn đã sẵn sàng', crumbs, next: null, others: [linkButton(challengePath(), 'Xem các link của bạn', 'button--plain')],
      summary: [el('h2', {}, 'Gửi cho bạn bè'), el('p', {}, 'Bạn bè bấm vào là làm được ngay, không cần đăng nhập. Link mở trong 7 ngày, cho tối đa 50 người.'), note, sharePanel(code, inviteText({ correct: result.correct, count: result.count, subjectName: subject.name }))] });
  }
  const { title, me, rival } = compare(info.is_saved ? info.table : [...info.table, { is_me: true, correct: result.correct, seconds: info.seconds }]);
  const signedIn = looksSignedIn();
  const free = signedIn ? null : (await getOffers()).get(subject.code)?.free;
  setTitle(title);
  return trialResult({ result, title, crumbs, summary: [el('dl', { class: 'duel' }, el('div', {}, el('dt', {}, 'Bạn'), el('dd', {}, me)), el('div', {}, el('dt', {}, info.nickname), el('dd', {}, rival))), note],
    next: signedIn ? linkButton(challengePath(), 'Tạo thách đấu của bạn') : linkButton(free ? freeView(free, subject.code).path : trialPath(subject.code), free ? 'Làm đề miễn phí' : 'Làm thử 12 câu'),
    others: [linkButton(challengePath({ subject: subject.code }), 'Thách lại', 'button--plain')],
    after: namePanel({ code, ticket: draft.data.ticket, info }) });
}

async function playPage(code) {
  const draft = new ChallengeDraft(code);
  const content = await startChallenge(code);
  const subject = await getSubject(content.subject);
  const title = `Thách đấu môn ${subject.name}`;
  setTitle(title);
  draft.open(content.ticket);
  return trialRoom({ subject, trial: { ...content, version: content.ticket }, draft, title, crumbs: [['Trang chủ', 'index.html'], HOME, [subject.name]], onEvent: () => {},
    submit: (answers) => submitChallenge(code, draft.data.ticket, answers),
    onDone: async (result) => { draft.finish(); show(await resultPage(code, draft, result)); } });
}

/** Link không làm được nữa: nói rõ lý do và chỉ lối sang bài thử. */
async function closedPage({ state, subject: subjectCode }) {
  const TITLES = { missing: 'Không tìm thấy link thách đấu', expired: 'Link thách đấu đã hết hạn', full: 'Link này đã đủ 50 người', locked: 'Link này đã bị khóa', empty: 'Link này không còn câu nào' };
  const TEXTS = { missing: 'Link có thể bị chép thiếu hoặc người tạo đã xóa.', expired: 'Mỗi link mở trong 7 ngày.', full: 'Bạn nhờ người gửi tạo link mới, hoặc làm bài thử ngay bên dưới.', locked: 'Quản trị viên đã khóa link này.', empty: 'Các câu trong link đã được thu hồi để sửa.' };
  const subject = subjectCode ? await getSubject(subjectCode) : null;
  setTitle(TITLES[state]);
  return [section(el('h1', { tabindex: '-1' }, TITLES[state]), emptyState(TEXTS[state], null, el('div', { class: 'empty__actions' }, linkButton(trialPath(subject?.code), subject ? `Làm thử môn ${subject.name}` : 'Làm thử một môn'), linkButton(challengePath(), 'Tạo link thách đấu', 'button--plain'))))];
}

/** Người nhận mở link: một nút là vào làm. */
async function invitePage(code, view) {
  const subject = await getSubject(view.subject);
  const title = `${view.nickname} thách bạn`;
  setTitle(title);
  const isResuming = Boolean(new ChallengeDraft(code).saved());
  const report = actionButton('Báo xấu link này', async () => { await reportChallenge(code); report.replaceWith(el('p', { class: 'hint', role: 'status' }, 'Đã gửi. Quản trị viên sẽ xem link này.')); },
    { variant: 'button--small button--plain', confirm: { title: 'Báo xấu link này?', body: 'Dùng khi biệt danh trong link xúc phạm người khác hoặc không phù hợp.', accept: 'Báo xấu' } });
  return [section(el('div', { class: 'panel duel-invite', vars: { '--subject': subject.color } }, subjectIcon(subject), el('h1', { tabindex: '-1' }, title),
    el('p', { class: 'lead' }, `${view.count} câu ${subject.name}${view.topic ? `, phần ${view.topic}` : ''}, khoảng ${view.minutes} phút. Làm xong mới biết điểm của ${view.nickname}.`),
    el('div', { class: 'intro__actions' }, actionButton(isResuming ? 'Làm tiếp' : 'Làm ngay', async () => show(await playPage(code)))),
    el('p', { class: 'hint' }, `Không cần đăng nhập. Link mở đến ${formatDateTime(view.expires_at)}.`)), report)];
}

/** Người tạo mở lại link của mình. */
async function ownPage(code, view) {
  if (view.state === 'draft') return playPage(code);
  const subject = await getSubject(view.subject);
  setTitle('Link thách đấu của bạn');
  const board = el('div', {});
  const load = async () => {
    const rows = await getChallengeTable(code);
    board.replaceChildren(scoreTable(rows, async (row) => { await removeChallenge(code, row.id); await load(); }));
    return rows;
  };
  const mine = (await load()).find((row) => row.is_creator);
  return [section(el('h1', { tabindex: '-1' }, `Thách đấu môn ${subject.name}`),
    el('p', { class: 'lead' }, [view.topic, `${view.people} người đã làm`, view.state === 'open' ? `mở đến ${formatDateTime(view.expires_at)}` : CHALLENGE_STATES[view.state].toLowerCase()].filter(Boolean).join(', ')),
    el('div', { class: 'study-stack' }, view.state === 'open' ? el('section', { class: 'panel' }, el('h2', {}, 'Gửi cho bạn bè'), sharePanel(code, inviteText({ correct: mine.correct, count: view.count, subjectName: subject.name }))) : null,
      el('section', { class: 'panel' }, el('h2', {}, 'Bảng của link này'), el('p', { class: 'hint' }, 'Bảng có người đã đặt biệt danh.'), board),
      el('div', { class: 'intro__actions' }, linkButton(challengePath(), 'Các link của bạn', 'button--plain'), actionButton('Xóa link', async () => { await removeChallenge(code); location.assign(siteUrl(challengePath())); },
        { variant: 'button--plain', confirm: { title: 'Xóa link này?', body: 'Bạn bè không mở được link nữa và bảng điểm bị xóa. Không lấy lại được.', accept: 'Xóa link' } }))))];
}

async function challengePage(code) {
  const draft = new ChallengeDraft(code);
  const saved = draft.saved();
  if (saved?.isDone) {
    try {
      const result = await submitChallenge(code, saved.ticket, saved.answers);
      draft.open(saved.ticket);
      if (!result.challenge.is_mine) return await resultPage(code, draft, result);
    } catch (error) {
      if (![400, 404, 409].includes(error.status)) throw error; // link đã bị xóa, khóa: xem trạng thái bên dưới
    }
  }
  const view = await viewChallenge(code);
  if (view.is_mine) return ownPage(code, view);
  if (!looksSignedIn()) rememberChallenge();
  return view.state === 'open' ? invitePage(code, view) : closedPage(view);
}

/** Trang tạo link và danh sách link của mình. */
async function homePage() {
  const [home, all] = await Promise.all([getChallengeHome(), getVisibleSubjects()]);
  const subjects = all.filter((subject) => home.subjects.some((item) => item.code === subject.code));
  const nameOf = (code) => all.find((subject) => subject.code === code)?.name ?? '';
  setTitle('Thách bạn bè');
  const wanted = params.get('mon');
  const subject = selectBox({ onchange: () => drawTopics() }, subjects.map((item) => [item.code, item.name]), subjects.some((item) => item.code === wanted) ? wanted : subjects[0]?.code);
  const topic = el('select', {});
  const drawTopics = () => topic.replaceChildren(...[['', 'Cả môn'], ...home.subjects.find((item) => item.code === subject.value).topics.map((item) => [item.id, item.title])].map(([value, label]) => el('option', { value }, label)));
  const nickname = nameInput(randomNickname());
  const create = async () => { const { code } = await createChallenge(subject.value, topic.value || null, nickname.value); location.assign(siteUrl(challengePath({ code }))); };
  if (subjects.length > 0) drawTopics();
  const form = subjects.length === 0 ? emptyState('Chưa có môn nào mở thách đấu', 'Bạn quay lại sau nhé.')
    : home.left === 0 ? alertBox('Hôm nay bạn đã tạo đủ 10 link. Mai bạn tạo tiếp nhé.')
      : el('section', { class: 'panel' }, el('h2', {}, 'Tạo link mới'), wanted && !subjects.some((item) => item.code === wanted) ? alertBox(`Môn ${nameOf(wanted)} chưa mở thách đấu, bạn chọn môn khác nhé.`) : null,
        el('div', { class: 'form' }, field('Môn', subject), field('Phần', topic), field('Biệt danh của bạn', nickname, 'Bạn bè thấy tên này. Đừng dùng họ tên thật.'),
          el('div', { class: 'intro__actions' }, actionButton('Làm 5 câu rồi nhận link', create), el('button', { type: 'button', class: 'button button--plain', onclick: () => { nickname.value = randomNickname(); } }, 'Đổi biệt danh khác'))));
  const row = (item) => el('li', { class: 'unit' }, el('div', { class: 'unit__body' },
    el('p', {}, el('a', { href: siteUrl(challengePath({ code: item.code })) }, item.topic ? `${nameOf(item.subject)}: ${item.topic}` : nameOf(item.subject)), ' ', badge(CHALLENGE_STATES[item.state], item.state === 'open' ? 'active' : '')),
    el('p', { class: 'hint' }, `${item.nickname}, tạo lúc ${formatDateTime(item.created_at)}, ${item.people} người đã làm`)));
  return [section(el('h1', { tabindex: '-1' }, 'Thách bạn bè 5 câu'), el('p', { class: 'lead' }, 'Bạn làm trước, rồi gửi link cho bạn bè làm cùng 5 câu đó.'),
    el('div', { class: 'study-stack' }, form, el('section', { class: 'panel' }, el('h2', {}, 'Link của bạn'), home.mine.length === 0 ? el('p', {}, 'Bạn chưa tạo link nào.') : el('ul', { class: 'units' }, home.mine.map(row)))))];
}

const code = params.get('ma');
await runPage(() => (code ? challengePage(code) : homePage()), { needsLogin: !code });
