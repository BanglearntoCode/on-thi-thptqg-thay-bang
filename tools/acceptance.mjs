/**
 * Chạy các kiểm thử gắn với ca nghiệm thu rồi ghi bảng bằng chứng.
 *   node tools/acceptance.mjs --run A
 * Ca nằm ở docs/upgrade/06-ca-nghiem-thu.json: [mã, yêu cầu, vai trò, kho bài, dữ liệu, kỳ vọng, môi trường, tệp, một phần tên kiểm thử].
 * Ca cần Supabase trên máy đọc SUPABASE_URL và khóa từ môi trường; không có thì ghi BLOCKED.
 */
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOLDER = path.join(ROOT, 'docs/upgrade');
const PARALLEL = 3;

const runFile = (file) => new Promise((resolve) => {
  let output = '';
  const child = spawn(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', file], { cwd: ROOT });
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.on('close', () => resolve(output));
});

/** Kết quả từng kiểm thử trong một báo cáo TAP: [{ name, status }]. */
export function readTap(output) {
  return [...output.matchAll(/^ *(not ok|ok) \d+ - (.*)$/gm)].map(([, state, text]) => {
    const skipped = / # SKIP ?(.*)$/.exec(text);
    return { name: text.replace(/ # (SKIP|TODO).*$/, ''), status: skipped ? 'BLOCKED' : state === 'ok' ? 'PASS' : 'FAIL' };
  });
}

export function judge(cases, results) {
  return cases.map(([id, requirement, role, engine, fixture, expected, environment, file, name]) => {
    const list = results.get(file) ?? [];
    const found = list.filter((item) => item.name.includes(name));
    // Cả tệp bị bỏ qua thì tên kiểm thử con không xuất hiện trong báo cáo.
    const status = found.length === 1 ? found[0].status : found.length === 0 && list.some((item) => item.status === 'BLOCKED') ? 'BLOCKED' : 'FAIL';
    const actual = { PASS: 'Đúng kỳ vọng', FAIL: found.length === 1 ? 'Sai kỳ vọng' : `Tìm thấy ${found.length} kiểm thử khớp tên`, BLOCKED: 'Chưa chạy: thiếu Supabase trên máy' }[status];
    return { id, requirement, role, engine, fixture, expected, environment, actual, status, evidence: `${file}: "${found[0]?.name ?? name}"` };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const run = process.argv[process.argv.indexOf('--run') + 1];
  if (!/^[AB]$/.test(run ?? '')) throw new Error('Cần --run A hoặc --run B');
  const cases = JSON.parse(readFileSync(path.join(FOLDER, '06-ca-nghiem-thu.json'), 'utf8')).filter(([id]) => run === 'B' || id.startsWith('A')); // lần B gồm mọi ca của lần A
  const files = [...new Set(cases.map((item) => item[7]))];
  const results = new Map();
  await Promise.all(Array.from({ length: PARALLEL }, async () => { for (let file = files.shift(); file; file = files.shift()) results.set(file, readTap(await runFile(file))); }));
  const rows = judge(cases, results);
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  const count = (status) => rows.filter((row) => row.status === status).length;
  const cells = (list) => `| ${list.map((cell) => String(cell).replaceAll('|', '\\|')).join(' | ')} |`;
  const text = [`# Bằng chứng nghiệm thu lần ${run}`, '', `Tệp do \`node tools/acceptance.mjs --run ${run}\` ghi. SHA mã nguồn: \`${git('rev-parse', 'HEAD')}\`${git('status', '--porcelain') ? ' cộng thay đổi nằm trong commit chứa tệp này' : ''}. Node ${process.version}.`, '',
    `PASS ${count('PASS')}, FAIL ${count('FAIL')}, BLOCKED ${count('BLOCKED')}, tổng ${rows.length}. Mọi dữ liệu là giả: bảng này không chứng minh đáp án trong ngân hàng thật là đúng.`, '',
    cells(['test_id', 'requirement_id', 'role', 'engine', 'fixture', 'expected', 'môi trường', 'actual', 'status', 'evidence']), cells(Array(10).fill('---')),
    ...rows.map((row) => cells([row.id, row.requirement, row.role, row.engine, row.fixture, row.expected, row.environment, row.actual, row.status, row.evidence])), ''].join('\n');
  writeFileSync(path.join(FOLDER, `06-BANG-CHUNG-${run}.md`), text);
  console.log(`PASS ${count('PASS')}, FAIL ${count('FAIL')}, BLOCKED ${count('BLOCKED')}`);
  for (const row of rows.filter((item) => item.status !== 'PASS')) console.log(`${row.status} ${row.id} ${row.actual}`);
  process.exitCode = count('FAIL') > 0 ? 1 : 0;
}
