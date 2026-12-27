/**
 * Sinh supabase/seed/subjects.sql từ danh mục môn: npm run seed:build
 * Chạy lại nhiều lần không tạo dòng trùng. Kiểm thử báo lỗi khi tệp SQL cũ hơn danh mục.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUBJECTS } from '../public/assets/js/config/subjects.js';

export const SEED_FILE = fileURLToPath(new URL('../supabase/seed/subjects.sql', import.meta.url));

const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

export function buildSubjectSeed(subjects = SUBJECTS) {
  const rows = subjects.map(({ code, name, status }, index) => `  (${[code, name, status].map(quote).join(', ')}, ${index + 1})`);
  return `-- TỆP SINH TỰ ĐỘNG từ public/assets/js/config/subjects.js bằng npm run seed:build. Không sửa tay.
insert into public.subjects (code, name, status, position) values
${rows.join(',\n')}
on conflict (code) do update set name = excluded.name, status = excluded.status, position = excluded.position;
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(SEED_FILE, buildSubjectSeed());
  console.log(`Đã ghi ${path.relative(process.cwd(), SEED_FILE)}`);
}
