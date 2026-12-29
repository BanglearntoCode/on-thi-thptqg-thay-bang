/** Gói học ẩn khi thiếu giá; mã QR nhóm Zalo đọc lại đúng liên kết. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { isGroupLink } from '../../public/assets/js/components/community.js';
import { PLANS, visiblePlans } from '../../public/assets/js/config/plans.js';
import { checkQr, drawQr, QR_FILE } from '../../tools/build-qr.mjs';

const LINK = 'https://zalo.me/g/abcdef123';

test('gói thiếu giá, thời hạn hoặc mô tả thì không hiện', () => {
  assert.deepEqual(visiblePlans().map((plan) => plan.code), PLANS.filter((plan) => plan.price && plan.duration && plan.items.length > 0).map((plan) => plan.code));
  const full = { code: 'x', name: 'X', price: '1', duration: '1 tháng', items: ['a'] };
  assert.deepEqual(visiblePlans([full, { ...full, price: '' }, { ...full, duration: '' }, { ...full, items: [] }]), [full]);
});

test('chỉ nhận liên kết https://zalo.me/', () => {
  assert.ok(isGroupLink(LINK));
  for (const bad of ['', null, 'http://zalo.me/g/a', 'https://zalo.me.evil.vn/g', 'javascript:alert(1)', 'https://zalo.me/']) assert.ok(!isGroupLink(bad), String(bad));
});

test('mã QR trong SVG đọc lại đúng liên kết', async () => {
  const svg = await drawQr(LINK);
  const size = Number(svg.match(/viewBox="0 0 (\d+)/)[1]);
  const scale = 4;
  const pixels = new Uint8ClampedArray((size * scale) ** 2 * 4).fill(255);
  // Đường vẽ của thư viện: M x y rồi các đoạn ngang h và bước nhảy m.
  let x = 0; let y = 0;
  for (const [, command, args] of svg.match(/stroke="[^"]+" d="([^"]+)"/)[1].matchAll(/([Mmh])([^Mmh]*)/g)) {
    const [a, b] = args.match(/-?[\d.]+/g).map(Number);
    if (command === 'M') { x = a; y = b; } else if (command === 'm') { x += a; y += b; } else {
      for (let row = Math.floor(y) * scale; row < (Math.floor(y) + 1) * scale; row += 1) for (let column = x * scale; column < (x + a) * scale; column += 1) pixels.fill(0, (row * size * scale + column) * 4, (row * size * scale + column) * 4 + 3);
      x += a;
    }
  }
  assert.equal(jsQR(pixels, size * scale, size * scale).data, LINK);
  assert.equal(QRCode.create(LINK, { errorCorrectionLevel: 'M' }).modules.size + 8, size, 'đủ lề trắng 4 ô');
});

test('npm run check báo khi mã QR thiếu, thừa hoặc không khớp liên kết', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'qr-'));
  mkdirSync(path.join(folder, path.dirname(QR_FILE)), { recursive: true });
  const root = pathToFileURL(`${folder}/`);
  assert.deepEqual(await checkQr(root, ''), []);
  assert.equal((await checkQr(root, LINK)).length, 1);
  writeFileSync(path.join(folder, QR_FILE), await drawQr(LINK));
  assert.deepEqual(await checkQr(root, LINK), []);
  assert.equal((await checkQr(root, `${LINK}4`)).length, 1);
  assert.equal((await checkQr(root, '')).length, 1);
});
