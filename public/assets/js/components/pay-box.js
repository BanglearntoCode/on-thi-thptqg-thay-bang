/** Khung chuyển khoản dùng chung cho trang của học sinh và trang gửi bố mẹ: mã QR, từng dòng thông tin có nút chép, tự kiểm tra tiền vào. */
import qrcode from '../../vendor/qrcode-generator-2.0.4.js';
import { SITE } from '../config/site.js';
import { money } from '../services/shop-service.js';
import { vietQr } from '../services/vietqr.js';
import { el } from './dom.js';
import { actionButton } from './ui.js';

export const zaloLink = (label, variant = 'button--plain') => {
  const zalo = SITE.contacts.find((item) => item.label === 'Zalo' && item.href);
  return zalo ? el('a', { class: `button ${variant}`.trim(), href: zalo.href, target: '_blank', rel: 'noopener noreferrer' }, label) : null;
};

/** Ảnh gồm mã QR và ba dòng chữ, để lưu về máy rồi vẫn biết chuyển cho ai, bao nhiêu, nội dung gì. */
function drawImage({ receiver, total, code }) {
  const qr = qrcode(0, 'M');
  qr.addData(vietQr({ bin: receiver.bin, account: receiver.account, amount: total, content: code }), 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  const cell = Math.floor(720 / (count + 8));
  const size = cell * (count + 8);
  const canvas = el('canvas', { width: size, height: size + 150 });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = '#000000';
  for (let row = 0; row < count; row += 1) for (let column = 0; column < count; column += 1) if (qr.isDark(row, column)) pen.fillRect((column + 4) * cell, (row + 4) * cell, cell, cell);
  pen.textAlign = 'center';
  const write = (text, y, font) => { pen.font = `${font} "Be Vietnam Pro", sans-serif`; pen.fillText(text, size / 2, y, size - 32); };
  write(money(total), size + 28, '700 40px');
  write(`Nội dung: ${code}`, size + 78, '600 28px');
  write(`${receiver.bank} ${receiver.account}, ${receiver.name}`, size + 122, '400 24px');
  return canvas;
}

async function saveImage(canvas, name) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (error) { if (error.name === 'AbortError') return; }
  }
  const link = el('a', { download: name });
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function copyRow(label, value, text = value) {
  const shown = el('b', {}, text);
  const button = el('button', { type: 'button', class: 'button button--small button--plain', 'aria-label': `Chép ${label.toLowerCase()}`, onclick: async () => {
    try {
      await navigator.clipboard.writeText(value);
      button.textContent = 'Đã chép';
      setTimeout(() => { button.textContent = 'Chép'; }, 2000);
    } catch {
      getSelection().selectAllChildren(shown); // trình duyệt không cho chép thì bôi đen sẵn
    }
  } }, 'Chép');
  return el('div', { class: 'pay-row' }, el('dt', {}, label), el('dd', {}, shown, button));
}

/** order: { code, total, receiver }. */
export function payBox(order) {
  const { receiver, total, code } = order;
  if (!receiver) return el('div', { class: 'alert alert--warning' }, 'Thầy chưa điền tài khoản nhận tiền nên chưa có mã QR.');
  const canvas = drawImage(order);
  return el('div', { class: 'pay-box' },
    el('div', { class: 'pay-box__qr' }, el('img', { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height, alt: `Mã QR chuyển ${money(total)}, nội dung ${code}` }),
      actionButton('Lưu ảnh QR', () => saveImage(canvas, `QR-${code}.png`), { variant: 'button--plain' }),
      el('p', { class: 'hint only-touch' }, 'Trả bằng chính điện thoại này: lưu ảnh QR, mở app ngân hàng, chọn quét mã QR rồi chọn ảnh vừa lưu. Không lưu được thì chạm giữ vào ảnh hoặc chụp màn hình.')),
    el('div', { class: 'pay-box__facts' }, el('dl', { class: 'pay-rows' },
      copyRow('Ngân hàng', receiver.bank), copyRow('Số tài khoản', receiver.account), copyRow('Chủ tài khoản', receiver.name), copyRow('Số tiền', String(total), money(total)), copyRow('Nội dung', code)),
      el('p', { class: 'alert alert--warning' }, el('b', {}, 'Giữ nguyên nội dung chuyển khoản'), ' và đúng số tiền. Web dựa vào đó để tự mở khóa học.')));
}

const EVERY = 4000;
const LIMIT = 10 * 60_000;
/** Hỏi máy chủ 4 giây một lần trong 10 phút, dừng khi tab bị ẩn. load trả về đơn mới nhất; onChange(order) trả về true khi không cần hỏi nữa. */
export function watchOrder(load, onChange) {
  const host = el('div', { class: 'pay-watch', role: 'status' });
  let until = Date.now() + LIMIT;
  let timer; let isDone = false; let isBusy = false;
  const waiting = () => host.replaceChildren(el('p', { class: 'hint' }, 'Đang chờ tiền vào. Chuyển xong bạn cứ để trang này mở, trang tự đổi khi nhận được tiền.'));
  const check = async () => {
    if (isBusy || isDone) return;
    isBusy = true;
    try { isDone = onChange(await load()); } catch { /* mất mạng một lần thì lần sau hỏi lại */ } finally { isBusy = false; }
  };
  const tick = async () => {
    clearTimeout(timer);
    if (isDone || document.hidden) return;
    await check();
    if (isDone) return;
    if (Date.now() < until) timer = setTimeout(tick, EVERY);
    else host.replaceChildren(el('button', { type: 'button', class: 'button button--plain', onclick: () => { until = Date.now() + LIMIT; waiting(); tick(); } }, 'Kiểm tra lại'));
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() < until) tick(); });
  waiting();
  timer = setTimeout(tick, EVERY);
  return host;
}
