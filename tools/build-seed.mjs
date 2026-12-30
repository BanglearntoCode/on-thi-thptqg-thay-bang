/**
 * Sinh supabase/seed/subjects.sql từ danh mục môn và kỳ thi: npm run seed:build
 * Chạy lại nhiều lần không tạo dòng trùng. Kiểm thử báo lỗi khi tệp SQL cũ hơn danh mục.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROGRAMS } from '../public/assets/js/config/programs.js';
import { SUBJECTS } from '../public/assets/js/config/subjects.js';

export const SEED_FILE = fileURLToPath(new URL('../supabase/seed/subjects.sql', import.meta.url));
export const PROGRAM_SEED_FILE = fileURLToPath(new URL('../supabase/seed/subjects_programs.sql', import.meta.url)); // chạy sau subjects.sql

const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

/** Trạng thái kỳ thi do quản trị đổi trên web, nên chạy lại không ghi đè. */
export function buildProgramSeed(programs = PROGRAMS, first = 101) {
  const rows = programs.map(({ code, name }, index) => `  (${quote(code)}, ${quote(name)}, ${index + 1})`);
  const parts = programs.flatMap((program) => program.parts.map((part) => [part.code, `${program.name} ${part.name}`, program.code]));
  return `-- TỆP SINH TỰ ĐỘNG từ public/assets/js/config/programs.js bằng npm run seed:build. Không sửa tay.
-- Bản database cũ chưa có bảng kỳ thi thì bỏ qua.
do $$ begin
if to_regclass('public.programs') is null then return; end if;
insert into public.programs (code, name, position) values
${rows.join(',\n')}
on conflict (code) do update set name = excluded.name, position = excluded.position;
insert into public.subjects (code, name, status, position, program_id)
  select v.code, v.name, 'active', v.position, p.id from (values
${parts.map((part, index) => `  (${part.map(quote).join(', ')}, ${first + index})`).join(',\n')}
  ) v(code, name, program, position) join public.programs p on p.code = v.program
on conflict (code) do update set name = excluded.name, status = excluded.status, position = excluded.position, program_id = excluded.program_id;
end $$;
`;
}

export function buildSubjectSeed(subjects = SUBJECTS) {
  const rows = subjects.map(({ code, name, status }, index) => `  (${[code, name, status].map(quote).join(', ')}, ${index + 1})`);
  return `-- TỆP SINH TỰ ĐỘNG từ public/assets/js/config/subjects.js bằng npm run seed:build. Không sửa tay.
insert into public.subjects (code, name, status, position) values
${rows.join(',\n')}
on conflict (code) do update set name = excluded.name, status = excluded.status, position = excluded.position;
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [file, content] of [[SEED_FILE, buildSubjectSeed()], [PROGRAM_SEED_FILE, buildProgramSeed()]]) {
    writeFileSync(file, content);
    console.log(`Đã ghi ${path.relative(process.cwd(), file)}`);
  }
}
