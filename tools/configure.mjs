/** Ghi địa chỉ Supabase trong .env vào website trước khi đưa lên mạng: npm run configure */
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyBackend, readBackend } from './site-config.mjs';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const backend = readBackend(process.env);
let changed = 0;
for (const file of [...globSync('**/*.html', { cwd: root }), 'assets/js/config/runtime.js']) {
  const full = path.join(root, file);
  const before = readFileSync(full, 'utf8');
  const after = applyBackend(file.replaceAll('\\', '/'), before, backend);
  if (after === before) continue;
  writeFileSync(full, after);
  changed += 1;
}
console.log(`${backend ? `Website dùng ${backend.url}` : 'Website chưa gắn máy chủ'}. Đã sửa ${changed} tệp.`);
