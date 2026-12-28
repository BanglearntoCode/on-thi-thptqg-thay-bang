/**
 * Thay câu có vấn đề trong đề Vật lý bằng câu cùng dạng đã có trong kho:
 *   npm run replace:questions -- --package <gói VL26-V3> --decisions <phan-loai.json> --out <thư mục riêng>   lập kế hoạch
 *   npm run replace:questions -- --plan <replace-plan.json> [--only VL26-05] [--apply]                       chạy thử hoặc ghi
 *   npm run replace:questions -- --undo VL26-05 [--apply]                                                    hoàn tác một đề
 *
 * phan-loai.json: {"mã câu": {"verdict": "thay" | "giu" | "ghi_chu", "reason": "..."}}. Chỉ câu "thay" vào kế hoạch.
 * --labels nhan.json: câu đã gán lại dạng, không lấy làm câu thay. --offline: lập kế hoạch khi chưa nối database, kế hoạch này không ghi được.
 * Câu thay chỉ là đổi liên kết ở đúng vị trí. Câu nguồn, câu bị thay và bài đã làm giữ nguyên; câu thay vẫn phải được thầy duyệt.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { connectFromEnv } from './import-content.mjs';

const LEVELS = ['nhan_biet', 'thong_hieu', 'van_dung'];
const COLUMNS = ['exam_id', 'slot', 'old_id', 'old_version', 'candidate_id', 'candidate_version', 'skill_id', 'level', 'candidate_level', 'difficulty', 'candidate_difficulty', 'score', 'duplicate_check', 'reason', 'status'];

const plain = (value) => JSON.stringify(value).toLowerCase().replace(/[\s.]+/g, '');

/** Dấu nội dung không phụ thuộc mã câu, mã hình và thứ tự phương án. */
export function contentMark({ stem, parts, group = null, hashOf = new Map() }) {
  const named = (blocks) => blocks.map((block) => (block.kind === 'media' ? { kind: 'media', sha: hashOf.get(block.media_id) ?? block.media_id } : block));
  const list = parts.map((part) => plain([part.kind, named(part.content ?? [])])).sort();
  return createHash('sha256').update([group ? plain(named(group)) : '', plain(named(stem)), ...list].join('|')).digest('hex');
}

/** Đọc gói đề thành danh sách câu cho việc chọn. */
export function readPool(packageDir, { relabelled = new Set() } = {}) {
  const db = new DatabaseSync(path.join(packageDir, readdirSync(packageDir).find((file) => file.endsWith('.sqlite'))), { readOnly: true });
  const all = (sql) => db.prepare(sql).all();
  const hashOf = new Map(all('select code, sha256 from media').map((row) => [row.code, row.sha256]));
  const groups = new Map(all('select code, content from groups').map((row) => [row.code, JSON.parse(row.content)]));
  const blocked = new Set(all('select question from review_issues where blocking = 1').map((row) => row.question));
  const answered = new Set(all('select question from answers').map((row) => row.question));
  const points = new Map(all('select kind, points_json from blueprint').map((row) => [row.kind, row.points_json]));
  const sections = ['single', 'tf', 'short'];
  const near = new Map();
  for (const { a, b } of all('select a, b from duplicates')) for (const [one, other] of [[a, b], [b, a]]) near.set(one, [...(near.get(one) ?? []), other]);
  const questions = all('select * from questions order by exam, position').map((row) => {
    const parts = JSON.parse(row.parts);
    return {
      id: row.id, exam: row.exam, slot: row.position, type: row.type, skill: row.topic, level: row.level, difficulty: row.difficulty, parts: parts.length, group: row.group_code,
      score: JSON.parse(points.get(sections[row.section - 1])).at(-1), near: [row.id, ...(near.get(row.id) ?? [])], cluster: row.duplicate_cluster ?? row.id,
      mark: contentMark({ stem: JSON.parse(row.stem), parts, group: groups.get(row.group_code), hashOf }),
      ready: row.is_vetted === 1 && row.review_status !== 'needs_review' && row.conversion_status === 'converted' && !blocked.has(row.id) && answered.has(row.id) && !relabelled.has(row.id),
    };
  });
  db.close();
  return questions;
}

/** Chọn câu thay. Cùng dữ liệu vào thì cùng kết quả. versions: mã câu -> phiên bản trong database lúc lập kế hoạch. */
export function planReplacements(questions, decisions, versions = {}) {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const exams = Map.groupBy(questions, (question) => question.exam);
  const used = new Map();
  const rows = [];
  for (const [id, { verdict }] of Object.entries(decisions)) {
    if (!byId.has(id)) throw new Error(`Bảng phân loại nhắc tới câu không có trong gói: ${id}`);
    if (!['thay', 'giu', 'ghi_chu'].includes(verdict)) throw new Error(`Câu ${id}: phân loại không hợp lệ ${verdict}`);
  }
  for (const [exam, members] of [...exams].sort(([a], [b]) => a.localeCompare(b))) {
    const current = new Map(members.map((question) => [question.slot, question]));
    for (const old of members.filter((question) => decisions[question.id]?.verdict === 'thay').sort((a, b) => a.slot - b.slot)) {
      const others = [...current].filter(([slot]) => slot !== old.slot).map(([, question]) => question);
      const taken = new Set(others.flatMap((question) => question.near));
      const marks = new Set(others.map((question) => question.mark));
      const clusters = new Set(others.map((question) => question.cluster));
      const gap = (question) => Math.abs(LEVELS.indexOf(question.level) - LEVELS.indexOf(old.level));
      const sameKind = questions.filter((question) => question.ready && question.id !== old.id && question.type === old.type && question.skill === old.skill && question.score === old.score
        && question.parts === old.parts && !question.group && gap(question) <= 1 && !old.near.includes(question.id) && question.mark !== old.mark);
      const fit = sameKind.filter((question) => !taken.has(question.id) && !marks.has(question.mark) && !clusters.has(question.cluster));
      const cost = (question) => [gap(question), Math.abs((question.difficulty ?? 0) - (old.difficulty ?? 0)), used.get(question.id) ?? 0];
      const [best] = fit.sort((a, b) => { const [x, y] = [cost(a), cost(b)]; return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || a.id.localeCompare(b.id); });
      const row = { exam_id: exam, slot: old.slot, old_id: old.id, old_version: versions[old.id] ?? '', skill_id: old.skill, level: old.level, difficulty: old.difficulty, score: old.score, reason: decisions[old.id].reason };
      if (!best) {
        rows.push({ ...row, candidate_id: '', candidate_version: '', candidate_level: '', candidate_difficulty: '', status: 'giu_chan',
          duplicate_check: sameKind.length > 0 ? `${sameKind.length} câu cùng dạng đều trùng câu trong đề` : 'không có câu cùng dạng, cùng kiểu, cùng mức' });
        continue;
      }
      used.set(best.id, (used.get(best.id) ?? 0) + 1);
      current.set(old.slot, { ...best, slot: old.slot });
      rows.push({ ...row, candidate_id: best.id, candidate_version: versions[best.id] ?? '', candidate_level: best.level, candidate_difficulty: best.difficulty, duplicate_check: `đạt, chọn trong ${fit.length} câu`, status: 'cho_duyet' });
    }
    const final = [...current.values()];
    if (new Set(final.map((question) => question.mark)).size !== final.length || new Set(final.map((question) => question.id)).size !== final.length) throw new Error(`Đề ${exam} có câu trùng sau khi thay`);
  }
  return rows;
}

/** Gửi kế hoạch theo từng đề. Đề nào lỗi thì đề đó giữ nguyên, các đề khác vẫn làm tiếp. */
export async function applyPlan({ rpc, rows, apply, log = console.log }) {
  const result = { replaced: 0, skipped: 0, failed: [] };
  for (const [exam, list] of Map.groupBy(rows.filter((row) => row.candidate_id), (row) => row.exam_id)) {
    if (list.some((row) => !row.old_version || !row.candidate_version)) throw new Error('Kế hoạch lập khi chưa nối database, chưa có phiên bản để đối chiếu');
    try {
      const report = await rpc('import_replace_items', { p_exam: exam, p_apply: apply,
        p_rows: list.map((row) => ({ slot: row.slot, old: row.old_id, old_version: row.old_version, new: row.candidate_id, new_version: row.candidate_version, reason: row.reason })) });
      const errors = report.filter((row) => row.action === 'error');
      result.replaced += report.filter((row) => row.action === 'replace').length;
      result.skipped += report.filter((row) => row.action === 'skip').length;
      if (errors.length > 0) result.failed.push(exam);
      log(`${exam}: ${report.map((row) => `câu ${row.slot} ${row.old} → ${row.new} ${row.action}${row.message ? ` (${row.message})` : ''}`).join('; ')}`);
    } catch (error) {
      result.failed.push(exam);
      log(`${exam}: giữ nguyên, ${error.message}`);
    }
  }
  return result;
}

export const toCsv = (rows, columns = COLUMNS) => `\uFEFF${[columns, ...rows.map((row) => columns.map((name) => row[name] ?? ''))].map((line) => line.map((cell) => (/[",\n]/.test(String(cell)) ? `"${String(cell).replaceAll('"', '""')}"` : cell)).join(',')).join('\n')}\n`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { package: { type: 'string' }, decisions: { type: 'string' }, labels: { type: 'string' }, out: { type: 'string' }, plan: { type: 'string' }, only: { type: 'string' },
    undo: { type: 'string' }, apply: { type: 'boolean', default: false }, offline: { type: 'boolean', default: false } } });
  const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
  if (values.undo) {
    const { client, ref } = connectFromEnv();
    console.log(`${values.apply ? 'HOÀN TÁC THẬT' : 'CHẠY THỬ, không ghi'} trên ${ref}`, await client.rpc('import_undo_replacements', { p_exam: values.undo, p_apply: values.apply }));
  } else if (values.plan) {
    const { client, ref } = connectFromEnv();
    console.log(`${values.apply ? 'GHI THẬT' : 'CHẠY THỬ, không ghi'} trên ${ref}`);
    const only = values.only?.split(',');
    const result = await applyPlan({ rpc: client.rpc, rows: json(values.plan).filter((row) => !only || only.includes(row.exam_id)), apply: values.apply });
    console.log(result);
    if (result.failed.length > 0) process.exitCode = 1;
  } else {
    if (!values.package || !values.decisions || !values.out) throw new Error('Cần --package, --decisions và --out');
    const questions = readPool(values.package, { relabelled: new Set(values.labels ? Object.keys(json(values.labels)) : []) });
    const versions = values.offline ? {} : await connectFromEnv().client.rpc('import_question_versions', { p_codes: questions.map((question) => question.id) });
    const rows = planReplacements(questions, json(values.decisions), versions);
    mkdirSync(values.out, { recursive: true });
    writeFileSync(path.join(values.out, 'replace-plan.json'), JSON.stringify(rows, null, 1));
    writeFileSync(path.join(values.out, 'replace-plan.csv'), toCsv(rows));
    console.log(`${rows.length} vị trí cần thay, ${rows.filter((row) => row.candidate_id).length} có câu thay, ${rows.filter((row) => !row.candidate_id).length} giữ chặn`);
  }
}
