/** Đề trọn bộ: phong-thi.html?de=<mã> là hướng dẫn trước khi thi; ?luot=<id> là lượt đang thi, luôn mở đúng phần đang tới lượt. */
import { accessNote } from '../components/access-note.js';
import { el, icon, siteUrl } from '../components/dom.js';
import { accessTag } from '../components/exam-tag.js';
import { programGuide } from '../components/program-guide.js';
import { actionButton, alertBox, breadcrumb, linkButton } from '../components/ui.js';
import { programByCode, programPart } from '../config/programs.js';
import { getAttempt } from '../repositories/learning-repository.js';
import { enterSetPart, getProgram, getSetState, startSet, stopSet } from '../repositories/program-repository.js';
import { ApiError } from '../repositories/supabase-client.js';
import { formatMinutes } from '../services/format.js';
import { programPath, setAttemptPath, setResultPath } from '../services/navigation.js';
import { programTotals, visiblePrograms } from '../services/program-service.js';
import { mockGuard } from './mock-guard.js';
import { programRoom } from './program-room.js';
import { params, runPage, section, setTitle } from './shell.js';

// Trước khi thi ----------------------------------------------------------------------------

async function findSet(code) {
  for (const { code: program } of (await visiblePrograms()).filter(({ status }) => status !== 'coming_soon')) {
    const home = await getProgram(program);
    const set = home.sets.find((item) => item.code === code);
    if (set) return { home, set };
  }
  throw new ApiError('Không tìm thấy đề này, hoặc đề chưa mở.', 404);
}

const isSmall = () => matchMedia('(max-width: 899px), (pointer: coarse)').matches;

async function introPage() {
  const { home, set } = await findSet(params.get('de'));
  const program = programByCode(home.code);
  setTitle(set.title);
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một lượt
  const begin = (preview) => async () => location.assign(siteUrl(setAttemptPath(await startSet(set.code, clientId, preview))));
  const { questions, minutes } = programTotals(program);
  return [section(breadcrumb([[program.name, programPath(program.code)], [set.title]]), el('div', { class: 'intro intro--wide' },
    el('div', { class: 'panel' }, accessTag(set.free), el('h1', { class: 'page-title' }, set.title), el('p', {}, `${questions} câu, ${minutes} phút, làm liền ${program.parts.length} phần.`),
      el('ol', { class: 'sections' }, program.parts.map((part, index) => el('li', {}, el('b', {}, `Phần ${index + 1}: ${part.name}`), el('span', {}, `${part.questions} câu, ${part.minutes} phút`)))),
      el('ul', { class: 'rules' }, el('li', {}, 'Mỗi phần có đồng hồ riêng, bắt đầu khi bạn bấm vào phần đó. Hết giờ thì phần tự nộp.'), el('li', {}, 'Trong một phần, bạn đi tới lui giữa các câu tự do. Nộp phần rồi thì không quay lại được.'),
        el('li', {}, 'Mỗi câu một điểm. Câu nhiều ý phải đúng hết mới được tính, thiếu một ý là mất cả câu.'), el('li', {}, 'Mất mạng hay tải lại trang thì vào lại đúng phần đang làm. Nghỉ giữa hai phần quá 24 giờ thì đề kết thúc ở đó.'),
        el('li', {}, 'Chuyển tab hoặc thoát toàn màn hình thì đề bị che tới khi bạn quay lại.'), el('li', {}, 'Đáp án và kết quả mở khi xong cả bộ.')),
      isSmall() ? alertBox('Bài thi thật làm trên máy tính. Thi trọn bộ bạn nên dùng máy tính; điện thoại hợp với phần Luyện từng phần.') : null,
      set.open_attempt ? linkButton(setAttemptPath(set.open_attempt), 'Làm tiếp bài dở')
        : set.refusal === null ? [el('p', { class: 'hint' }, `Bạn còn ${set.remaining}/${set.limit} lượt cho đề này.`), actionButton('Bắt đầu thi thật', begin(false))]
          : home.can_preview ? alertBox('Học sinh chưa vào được đề này.') : accessNote({ access_reason: set.refusal, limit: set.limit }, { history: programPath(program.code), subject: program.code }),
      home.can_preview && !set.open_attempt ? actionButton('Làm thử (quản trị)', begin(true), { variant: 'button--plain' }) : null),
    programGuide(program.types)))];
}

// Đang thi ---------------------------------------------------------------------------------

const PART_STATES = { submitted: 'Đã nộp', expired: 'Hết giờ, đã nộp' };

/** Đếm số lần rời màn hình trên máy này. Máy chủ không ghi: đây là bài tự luyện. */
function leaveCounter(id) {
  const key = `on-thi-roi:${id}`;
  const read = () => { try { return Number(sessionStorage.getItem(key)) || 0; } catch { return 0; } };
  return { load: async () => ({ leaves: read(), limit: null }), report: async () => { const leaves = read() + 1; try { sessionStorage.setItem(key, String(leaves)); } catch { /* bộ nhớ bị tắt */ } return { leaves, limit: null }; },
    textOf: (leaves) => `${leaves > 0 ? `Bạn đã rời màn hình ${leaves} lần. ` : ''}Khi thi thật, rời màn hình thi là bị nhắc và ghi lại. Bài luyện này không bị trừ điểm.` };
}

/** Màn hình chuyển: các phần đã xong, phần tới lượt, nút bắt đầu. */
function partsScreen(state) {
  const program = programByCode(state.program);
  const current = state.parts.find((part) => part.slot === state.current_slot);
  const nameOf = (part) => programPart(part.choices[0].subject).part.name;
  let picked = current.choices.length === 1 ? current.choices[0].exam : null;
  const pick = current.choices.length === 1 ? null : el('fieldset', { class: 'choices' }, el('legend', {}, 'Chọn một lĩnh vực'), el('div', { class: 'choices__list choices__list--long' }, current.choices.map((choice) =>
    el('label', { class: 'choice' }, el('input', { type: 'radio', name: 'linh-vuc', onchange: () => { picked = choice.exam; } }), el('span', {}, choice.label)))));
  const enter = async () => {
    if (!picked) throw new Error('Bạn chọn một lĩnh vực trước');
    await enterSetPart(state.id, current.slot, picked);
    location.reload();
  };
  const isFirst = current.slot === 1;
  return [section(el('div', { class: 'intro' }, el('div', { class: 'panel' }, el('h1', { class: 'page-title' }, isFirst ? state.title : `Đã xong phần ${current.slot - 1}`), isFirst ? null : el('p', {}, `${state.title}. Kết quả mở khi xong cả bộ.`),
    el('ol', { class: 'set-parts' }, state.parts.map((part) => el('li', { 'data-state': part.attempt ? 'done' : part === current ? 'now' : 'later' }, icon(part.attempt ? 'check' : part === current ? 'clock' : 'lock', 'icon icon--small'), el('div', {}, el('b', {}, `Phần ${part.slot}: ${nameOf(part)}`),
      el('span', {}, part.attempt ? `${PART_STATES[part.status]}, đã trả lời ${part.answered}/${part.choices[0].questions} câu` : `${part.choices[0].questions} câu, ${formatMinutes(part.choices[0].seconds)}`))))),
    pick, el('p', { class: 'hint' }, 'Đồng hồ chạy ngay khi bạn bấm bắt đầu.'),
    el('div', { class: 'intro__actions' }, actionButton(`Bắt đầu phần ${current.slot}`, enter),
      actionButton(isFirst ? 'Bỏ lượt này' : 'Dừng ở đây, xem kết quả', async () => { await stopSet(state.id); location.replace(siteUrl(isFirst ? programPath(program.code) : setResultPath(state.id))); }, { variant: 'button--plain', confirm: { title: 'Dừng đề này?', body: 'Phần chưa làm tính là bỏ trống. Lượt này kết thúc và không làm tiếp được.' } })))))];
}

async function attemptPage() {
  const state = await getSetState(params.get('luot'));
  if (state.status !== 'in_progress') { location.replace(siteUrl(setResultPath(state.id))); return []; }
  setTitle(state.title);
  const current = state.parts.find((part) => part.slot === state.current_slot);
  if (!current.attempt) return partsScreen(state);
  const attempt = await getAttempt(current.attempt);
  const { part } = programPart(attempt.subject);
  const isLast = current.slot === state.parts.at(-1).slot;
  const leaving = leaveCounter(state.id);
  // Tải lại trang sau khi nộp: máy chủ cho biết phần tiếp theo hay đã xong cả bộ.
  const onDone = () => { history.replaceState(null, '', location.pathname + location.search); location.reload(); };
  return programRoom(attempt, { title: `Phần ${current.slot}: ${part.name}`, exitPath: programPath(state.program), onDone,
    guardWith: state.is_preview ? null : (room) => mockGuard({ id: state.id, ...room, ...leaving }),
    words: { submit: `Nộp phần ${current.slot}`, ask: `Nộp phần ${current.slot}?`, final: isLast ? 'Đây là phần cuối. Nộp rồi thì xem được kết quả cả bộ.' : 'Nộp rồi thì không quay lại phần này được.' } });
}

await runPage(params.get('luot') ? attemptPage : introPage, { isStudy: true });
