/** Bật nhắc học ở Trang cá nhân, và nút "Nhắc tôi" của buổi thi thử. Chỉ xin quyền khi học sinh bấm nút. */
import { el } from '../components/dom.js';
import { actionButton, alertBox, field, selectBox } from '../components/ui.js';
import { getSession } from '../repositories/auth-repository.js';
import { remindMock } from '../repositories/mock-repository.js';
import { getPush, savePush } from '../repositories/push-repository.js';
import { isReceiving, pushSupport, receive, stopReceiving } from '../services/app-service.js';
import { appleSteps } from './install-card.js';

const DAYS = [[1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [7, 'CN']];
const TIMES = Array.from({ length: 32 }, (_, index) => 360 + index * 30).map((minute) => [String(minute), `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`]);
const BLOCKED = {
  install: () => [el('p', {}, 'Trên iPhone, iPad (iOS 16.4 trở lên), bạn thêm web vào màn hình chính trước, rồi bật nhắc học trong đó:'), appleSteps()],
  none: () => [el('p', {}, 'Trình duyệt này không nhận được thông báo. Bạn mở web bằng Chrome, Edge hoặc Safari nhé.')],
  denied: () => [el('p', {}, 'Bạn đã chặn thông báo của website. Muốn bật lại, bạn mở cài đặt trang web của trình duyệt, cho phép Thông báo rồi tải lại trang.')],
};

export function pushPanel() {
  const host = el('div', { 'aria-live': 'polite' }, el('p', { class: 'loading' }, 'Đang tải…'));
  async function draw(note = null) {
    const userId = (await getSession()).user.id;
    const [state, isHere] = await Promise.all([getPush(), isReceiving(userId)]);
    const support = pushSupport();
    if (!state.key && !isHere) { host.replaceChildren(el('p', {}, 'Nhắc học đang được chuẩn bị, bạn quay lại sau nhé.')); return; }
    const isOn = state.is_on && isHere;
    const time = selectBox({ 'aria-label': 'Giờ nhắc' }, TIMES, String(state.minute));
    const days = DAYS.map(([value, label]) => [value, el('input', { type: 'checkbox', checked: state.days.includes(value), 'aria-label': value === 7 ? 'Chủ nhật' : `Thứ ${value + 1}` }), label]);
    const chosen = () => ({ is_on: true, minute: Number(time.value), days: days.filter(([, box]) => box.checked).map(([value]) => value) });
    const turnOff = actionButton('Tắt nhắc học', async () => { await savePush({ ...state, is_on: false }); await stopReceiving(); await draw('Đã tắt nhắc học.'); }, { variant: 'button--plain' });
    const form = [el('div', { class: 'push-fields' }, field('Giờ nhắc', time), el('fieldset', { class: 'push-days' }, el('legend', {}, 'Ngày nhắc'), el('div', {}, days.map(([, box, label]) => el('label', {}, box, el('span', {}, label))))))];
    const blocked = isOn ? null : BLOCKED[support]?.();
    host.replaceChildren(...[note ? alertBox(note, 'success') : null, !isOn && state.is_on && state.devices > 0 ? el('p', {}, 'Nhắc học đang bật trên máy khác của bạn.') : null,
      ...(blocked ?? [...form, el('div', { class: 'intro__actions' }, actionButton(isOn ? 'Lưu giờ nhắc' : 'Bật nhắc học', async () => {
        const next = chosen();
        if (next.days.length === 0) throw new Error('Bạn chọn ít nhất một ngày nhé.');
        if (!isOn) await receive(state.key, userId);
        await savePush(next);
        await draw(`Đã hẹn nhắc lúc ${TIMES.find(([value]) => value === time.value)[1]}.`);
      }), isOn ? turnOff : null)]), !isOn && state.is_on && state.devices > 0 ? turnOff : null].filter(Boolean));
  }
  draw().catch((error) => { if (error.status === undefined) console.error(error); host.replaceChildren(alertBox(error.message, 'error')); });
  return el('section', { class: 'panel', id: 'nhac-hoc' }, el('h2', {}, 'Nhắc học'), el('p', {}, 'Mỗi ngày nhiều nhất một thông báo, hôm nào học đủ rồi thì không nhắc.'), host);
}

/** Nhắc trước buổi thi thử 30 phút. Chỉ dùng khi còn hơn 30 phút nữa mới thi. */
export function mockReminder(mock) {
  const host = el('div', { 'aria-live': 'polite' });
  async function draw(reminded) {
    const userId = (await getSession()).user.id;
    const [state, isHere] = await Promise.all([getPush(), isReceiving(userId)]);
    if (!state.key) return;
    if (reminded && state.devices > 0) { host.replaceChildren(el('p', {}, 'Bạn sẽ nhận thông báo trước giờ thi 30 phút.'), actionButton('Bỏ nhắc', async () => { await remindMock(mock.id, false); await draw(false); }, { variant: 'button--small button--plain' })); return; }
    const blocked = isHere ? null : BLOCKED[pushSupport()]?.();
    host.replaceChildren(...(blocked ? [el('details', {}, el('summary', {}, 'Nhắc tôi trước giờ thi'), blocked)] : [actionButton('Nhắc tôi trước 30 phút', async () => { if (!isHere) await receive(state.key, userId); await remindMock(mock.id, true); await draw(true); }, { variant: 'button--plain' })]));
  }
  draw(mock.reminded).catch(() => {});
  return host;
}
