/** Tạo mã QR của nhóm Zalo từ liên kết trong public/assets/js/config/site.js: npm run qr. Không gọi dịch vụ ngoài. */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { isGroupLink } from '../public/assets/js/components/community.js';
import { SITE } from '../public/assets/js/config/site.js';

export const QR_FILE = 'public/assets/img/nhom-zalo.svg';
export const drawQr = (href) => QRCode.toString(href, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 });

/** Trả về mảng lỗi: liên kết sai dạng, thiếu tệp, thừa tệp hoặc tệp không khớp liên kết. */
export async function checkQr(root, href = SITE.group.href) {
  const file = new URL(QR_FILE, root);
  if (!href) return existsSync(file) ? [`${QR_FILE}: chưa có liên kết nhóm Zalo nhưng vẫn còn mã QR, chạy npm run qr`] : [];
  if (!isGroupLink(href)) return ['config/site.js: liên kết nhóm Zalo phải bắt đầu bằng https://zalo.me/'];
  return existsSync(file) && readFileSync(file, 'utf8') === await drawQr(href) ? [] : [`${QR_FILE}: mã QR không khớp liên kết, chạy npm run qr`];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL(`../${QR_FILE}`, import.meta.url);
  const { href } = SITE.group;
  if (!href) { rmSync(file, { force: true }); console.log('Chưa có liên kết nhóm Zalo, không tạo mã QR.'); }
  else if (!isGroupLink(href)) { console.error('Liên kết nhóm Zalo phải bắt đầu bằng https://zalo.me/'); process.exitCode = 1; }
  else { writeFileSync(file, await drawQr(href)); console.log(`Đã tạo ${QR_FILE}`); }
}
