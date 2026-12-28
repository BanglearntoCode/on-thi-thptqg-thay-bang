import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { describeUsage, formatSize } from '../../public/assets/js/services/usage-service.js';

const MB = 2 ** 20;
test('dung lượng: đổi đơn vị và cảnh báo từ 70%', () => {
  assert.equal(formatSize(181.6 * MB), '182 MB');
  assert.equal(formatSize(1024 * MB), '1 GB');
  assert.equal(describeUsage({ database_bytes: 349 * MB, media_bytes: 402 * MB }).isHigh, false);
  const { rows, isHigh } = describeUsage({ database_bytes: 350 * MB, media_bytes: 402 * MB });
  assert.deepEqual([isHigh, rows[0].isHigh, rows[1].isHigh], [true, true, false]);
});

test('chỉ tệp có số phiên bản trong tên, hoặc phông chữ, mới được giữ lâu trên trình duyệt', () => {
  const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
  const cached = [...headers.matchAll(/^(\/\S+)\n(?: {2}.*\n)*? {2}Cache-Control: .*immutable/gm)].map((match) => match[1]);
  assert.deepEqual(cached, ['/assets/vendor/*', '/assets/fonts/*']);
  for (const name of readdirSync(new URL('../../public/assets/vendor/', import.meta.url))) assert.match(name, /-\d+\.\d+\.\d+(\.js)?$|LICENSE/, name);
});
