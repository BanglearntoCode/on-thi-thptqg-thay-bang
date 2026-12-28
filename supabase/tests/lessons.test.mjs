/** Kiểm thử đổi bài lý thuyết từ ảnh sang chữ: đọc tệp chữ, nhập, giữ bản cũ, hoàn tác. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import { imageTopic } from '../../tests/fixtures/image-exam.mjs';
import { importLessons, lessonBlocks, parseLessons } from '../../tools/import-lessons.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { createDatabase } from './database.mjs';

const STUDENT = '00000000-0000-0000-0000-0000000000a1';
const TEXT = `=== LT01
## 1. Công thức
Cho $a>0$.
![Hình giả](CD01-LT01-01:10,20,30,40)
| Hàm | Giá trị |
|---|---|
| $f$ | 1 |
+++ với $a=1$.
--- quên $a>0$.
=== LT02 | Bài thêm giả
Một dòng chữ.`;
const FIGURE = 'toan/GIAT-CD01/GIAT-CD01-LT01.h1.webp';
const SIZES = { [FIGURE]: { width: 90, height: 120 } };
let db; let rows; let imageDir;
const uploads = [];

const rpc = async (name, args) => db.transaction(async (tx) => {
  await tx.exec('set local role service_role');
  const keys = Object.keys(args);
  const values = keys.map((key) => (typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
});
const client = { rpc, upload: async (bucket, name) => uploads.push(`${bucket}/${name}`) };
const run = (text, options = {}) => importLessons({ client, lessons: parseLessons(text, 'GIAT-CD01'), sizes: SIZES, current: { 'GIAT-CD01-LT01': 'Bài lý thuyết giả' }, imageDir, batch: 'dot-1', apply: true, log: () => {}, ...options });
const lessons = () => rows('select id, title, pages from private.thpt_lessons order by id');
const undo = async (batch) => (await rows('select private.undo_lessons($1) as done', [batch]))[0].done;

before(async () => {
  ({ db, rows } = await createDatabase());
  await rows('insert into auth.users values ($1)', [STUDENT]);
  await importMath({ rpc, exams: [imageTopic()], apply: true, log: () => {} });
  imageDir = mkdtempSync(path.join(tmpdir(), 'bai-hoc-'));
  mkdirSync(path.join(imageDir, 'toan/GIAT-CD01'), { recursive: true });
  writeFileSync(path.join(imageDir, FIGURE), 'anh');
});

describe('đọc tệp chữ', () => {
  test('đề mục, hình, bảng, ví dụ và lỗi hay gặp', () => {
    const [first, second] = parseLessons(TEXT, 'GIAT-CD01');
    assert.deepEqual([first.source, second.source, second.title], ['chep_lai', 'bien_soan', 'Bài thêm giả']);
    assert.deepEqual(lessonBlocks(first, SIZES), [
      { kind: 'text', text: '1. Công thức', heading: true },
      { kind: 'text', text: 'Cho $a>0$.' },
      { kind: 'media', path: FIGURE, width: 90, height: 120, alt: 'Hình giả' },
      { kind: 'table', header: ['Hàm', 'Giá trị'], rows: [['$f$', '1']] },
      { kind: 'text', text: 'Ví dụ (biên soạn thêm): với $a=1$.', lead: 'Ví dụ (biên soạn thêm):' },
      { kind: 'text', text: 'Lỗi hay gặp (biên soạn thêm): quên $a>0$.', lead: 'Lỗi hay gặp (biên soạn thêm):' },
    ]);
  });
  test('dừng khi thiếu dấu $, hình sai dạng, chưa cắt hình hoặc bảng lệch cột', () => {
    assert.throws(() => parseLessons('=== LT01\nCho $a', 'GIAT-CD01'), /thiếu dấu \$/);
    assert.throws(() => parseLessons('=== LT01\n![Hình](sai)', 'GIAT-CD01'), /hình sai dạng/);
    assert.throws(() => lessonBlocks(parseLessons(TEXT, 'GIAT-CD01')[0], {}), /chưa cắt hình/);
    assert.throws(() => lessonBlocks(parseLessons('=== LT01\n| a | b |\n|---|---|\n| 1 |', 'GIAT-CD01')[0], {}), /lệch số cột/);
  });
});

describe('nhập và hoàn tác', () => {
  test('chạy thử không ghi gì', async () => {
    const old = await lessons();
    assert.deepEqual(await run(TEXT, { apply: false }), { insert: 1, update: 1, skip: 0 });
    assert.deepEqual([await lessons(), uploads], [old, []]);
  });
  test('thay bài ảnh, thêm bài mới, chạy lại không đổi, hoàn tác đúng như cũ', async () => {
    const old = await lessons();
    assert.deepEqual(await run(TEXT), { insert: 1, update: 1, skip: 0 });
    assert.deepEqual(uploads, [`thpt-media/${FIGURE}`]);
    const [first, second] = await lessons();
    assert.deepEqual([first.title, first.pages[0].source, first.pages[0].blocks.length, second.title], ['Bài lý thuyết giả', 'chep_lai', 6, 'Bài thêm giả']);
    assert.deepEqual(await run(TEXT), { insert: 0, update: 0, skip: 2 });
    assert.equal(await undo('dot-1'), 2);
    assert.deepEqual(await lessons(), old);
    assert.equal(await undo('dot-1'), 0);
  });
  test('hoàn tác giữ bài thêm đã có học sinh đọc', async () => {
    await run(TEXT, { batch: 'dot-2' });
    await rows("insert into private.thpt_lesson_reads (user_id, lesson_id) values ($1, 'GIAT-CD01-LT02')", [STUDENT]);
    assert.equal(await undo('dot-2'), 1);
    assert.equal((await lessons()).length, 2);
  });
  test('từ chối chuyên đề chưa có, bài trống, tên đợt trống và người gọi từ trình duyệt', async () => {
    const row = { id: 'X-LT01', exam_id: 'X', position: 1, title: 'X', pages: [{}] };
    const send = (list, batch = 'dot-3') => rpc('thpt_import_lessons', { p_batch: batch, p_lessons: list, p_apply: true });
    await assert.rejects(send([row]), /chuyên đề chưa có/);
    await assert.rejects(send([{ ...row, exam_id: 'GIAT-CD01', pages: [] }]), /thiếu tên hoặc nội dung/);
    await assert.rejects(send([], ''), /Cần tên đợt/);
    await assert.rejects(db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query("select public.thpt_import_lessons('a', '[]', false)");
    }), /permission denied/);
  });
});
