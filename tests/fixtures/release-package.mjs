/**
 * Gói Vật lý đã chuẩn hóa, bản giả: đề 1 và 2 của physics-package.mjs, nội dung tự đặt, không chứa đề thật.
 * Câu 1 có bảng, câu 3 có hình cắt riêng, câu 5 và 6 chung dữ kiện (đề 1 có thêm đồ thị chung), câu 3 của đề 2 bị chặn.
 */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { webpSize } from '../../tools/import-content.mjs';
import { id, KEYS, kindOf } from './physics-package.mjs';

const TYPE = { single: 'single_choice', tf: 'true_false_group', short: 'short_answer' };
const LABELS = { single: ['A', 'B', 'C', 'D'], tf: ['a', 'b', 'c', 'd'], short: [] };
const VALUE = { single: KEYS.single, tf: KEYS.tf, short: KEYS.short };
const TABLES = `
  create table meta(key text primary key, value text);
  create table exams(code text primary key, title text, source text, position integer, minutes integer, pages integer, header text, note text);
  create table topics(code text primary key, parent text references topics(code), title text, position integer);
  create table groups(code text primary key, exam text references exams(code), content text, page integer);
  create table questions(id text primary key, exam text references exams(code), type text, group_code text references groups(code), group_position integer, stem text, parts text,
    search_text text, topic text references topics(code), level text, difficulty integer, seconds integer, duplicate_cluster text, is_vetted integer, review_status text,
    conversion_status text, printed_no integer, section integer, position integer, page_start integer, page_end integer);
  create table answers(question text primary key references questions(id), answer text, explanation text, provenance text);
  create table media(code text primary key, path text, sha256 text, width integer, height integer, bytes integer, kind text, usage text, alt text, caption text, is_essential integer,
    owner text, exam text references exams(code), page integer, position integer);
  create table source_refs(question text references questions(id), role text, media text references media(code), text text, position text);
  create table review_issues(id text primary key, question text references questions(id), code text, detail text, proposal text, blocking integer);
  create table duplicates(a text, b text, similarity real);
  create table blueprint(kind text primary key, quota integer, points_json text);`;

/** old: gói trả về từ writePhysicsPackage. figure: ảnh WebP dùng làm hình cắt riêng. */
export function writeReleasePackage(old, { figure } = {}) {
  const packageDir = mkdtempSync(path.join(tmpdir(), 'goi-chuan-hoa-'));
  for (const folder of ['q', 's']) cpSync(path.join(old.reviewDir, folder), path.join(packageDir, 'media', folder), { recursive: true });
  mkdirSync(path.join(packageDir, 'media', 'hinh'));
  const before = new DatabaseSync(path.join(old.packageDir, 'VatLy_V2.sqlite'), { readOnly: true });
  const db = new DatabaseSync(path.join(packageDir, 'goi.sqlite'));
  db.exec(TABLES);
  const insert = (table, row) => db.prepare(`insert into ${table} (${Object.keys(row).join(', ')}) values (${Object.keys(row).map(() => '?').join(', ')})`).run(...Object.values(row));
  const media = (row) => {
    const data = readFileSync(path.join(packageDir, 'media', row.path));
    insert('media', { ...row, sha256: createHash('sha256').update(data).digest('hex'), ...webpSize(data, row.path), bytes: data.length });
  };
  const text = (value) => ({ kind: 'text', text: value });

  for (const [key, value] of Object.entries({ format: 'vat-ly-v3', release: 'VL26-V3', course: 'vat-ly-2026' })) insert('meta', { key, value });
  for (const row of before.prepare('select * from blueprint').all()) insert('blueprint', { kind: row.kind, quota: row.quota, points_json: row.points_json });
  insert('topics', { code: 'vly-nhiet', parent: null, title: 'Vật lí nhiệt', position: 1 });
  insert('topics', { code: 'vly-nhiet.nh-01', parent: 'vly-nhiet', title: 'Cân bằng nhiệt', position: 1 });

  for (const exam of [1, 2]) {
    const code = id(exam, 1).slice(0, -3);
    const source = before.prepare('select * from exams where id = ?').get(exam);
    insert('exams', { code, title: '', source: source.source, position: exam, minutes: source.minutes, pages: source.pages, header: source.header, note: 'Cho biết: $R=8{,}31$' });
    const group = `VL26-V3-DK-${id(exam, 5).slice(5)}`;
    insert('groups', { code: group, exam: code, content: JSON.stringify([text(`Dữ kiện chuẩn hóa của đề ${exam}`), ...(exam === 1 ? [{ kind: 'media', media_id: `${group}.F1` }] : [])]), page: 2 });
    if (exam === 1) {
      writeFileSync(path.join(packageDir, 'media', 'hinh', `${group}.F1.webp`), Buffer.concat([figure ?? readFileSync(path.join(old.reviewDir, 'q', `${id(1, 5)}.webp`)), Buffer.from(group)]));
      media({ code: `${group}.F1`, path: `hinh/${group}.F1.webp`, kind: 'graph', usage: 'display', alt: 'Đồ thị dùng chung', caption: null, is_essential: 1, owner: group, exam: code, page: 2, position: 1 });
    }
    for (let position = 1; position <= 28; position += 1) {
      const question = id(exam, position);
      const kind = kindOf(position);
      const blocked = exam === 2 && position === 3;
      const stem = [text(`Câu chuẩn hóa ${position}, đề ${exam}: tính $x^2$`)];
      if (position === 1) stem.push({ kind: 'table', header: ['Lần đo', '$t$ (s)'], rows: [['1', '180'], ['2', '360']] });
      if (position === 3) {
        writeFileSync(path.join(packageDir, 'media', 'hinh', `${question}.F1.webp`), Buffer.concat([figure ?? readFileSync(path.join(old.reviewDir, 'q', `${question}.webp`)), Buffer.from(question)]));
        stem.push({ kind: 'media', media_id: `${question}.F1` });
      }
      const grouped = position === 5 || position === 6;
      insert('questions', { id: question, exam: code, type: TYPE[kind], group_code: grouped ? group : null, group_position: grouped ? position - 4 : null, stem: JSON.stringify(stem),
        parts: JSON.stringify(LABELS[kind].map((key) => ({ kind: kind === 'tf' ? 'statement' : 'option', key, content: [text(`Ý ${key} đã chuẩn hóa`)] }))),
        search_text: `Câu chuẩn hóa ${position}`, topic: 'vly-nhiet.nh-01', level: 'thong_hieu', difficulty: 2, seconds: 60, duplicate_cluster: question, is_vetted: position === 4 || blocked ? 0 : 1,
        review_status: blocked ? 'needs_review' : 'normalized', conversion_status: 'converted', printed_no: kind === 'single' ? position : kind === 'tf' ? position - 18 : position - 22,
        section: { single: 1, tf: 2, short: 3 }[kind], position, page_start: 1, page_end: 1 });
      if (!blocked) insert('answers', { question, answer: JSON.stringify(VALUE[kind]), explanation: 'Bước một: $a=1$\nBước hai: $b=2$', provenance: 'Lời giải soạn lại' });
      if (position === 3) {
        media({ code: `${question}.F1`, path: `hinh/${question}.F1.webp`, kind: 'graph', usage: 'display', alt: 'Đồ thị giả', caption: 'Hình 1', is_essential: 1, owner: question, exam: code, page: 1, position: 1 });
      }
      for (const [role, folder, suffix, label] of [['prompt', 'q', 'DE', 'đề'], ['solution', 's', 'LG', 'lời giải']]) {
        media({ code: `${question}.${suffix}`, path: `${folder}/${question}.webp`, kind: 'image', usage: 'source_only', alt: `Ảnh ${label} gốc`, caption: null, is_essential: 0, owner: question, exam: code, page: 1, position: 0 });
        insert('source_refs', { question, role, media: `${question}.${suffix}`, text: 'Chữ thô', position: '{"page":1}' });
      }
      if (blocked) insert('review_issues', { id: `V3-${question.slice(5)}-1`, question, code: 'source_error', detail: 'Đề gốc in thiếu đơn vị', proposal: 'Thêm mol', blocking: 1 });
      if (position === 7) insert('review_issues', { id: `V3-${question.slice(5)}-1`, question, code: 'editor_note', detail: 'Ghi chú tham khảo', proposal: null, blocking: 0 });
    }
  }
  before.close();
  db.close();
  return packageDir;
}
