/**
 * Gói Vật lý giả, cùng cấu trúc bảng với VatLy_V2 nhưng nội dung tự đặt. Dùng cho kiểm thử, không chứa đề thật.
 * Bốn đề, mỗi đề 18 trắc nghiệm, 4 đúng sai, 6 trả lời ngắn. Đề 1 được đánh dấu checked, các đề khác là draft.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const PIXEL = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
const EXAMS = [1, 2, 3, 4];
const SKILLS = [
  ['Vật lí nhiệt', 'Nhiệt lượng', 'Cân bằng nhiệt', 1],
  ['Vật lí nhiệt', 'Thang nhiệt độ', 'Đổi thang', 1],
  ['Khí lí tưởng', 'Định luật Boyle', 'Quá trình đẳng nhiệt', 2],
];
const RARE = ['Sóng', 'Truyền sóng', 'Bước sóng', 5]; // chỉ một câu, để thử báo thiếu câu
const pad = (value) => String(value).padStart(2, '0');
export const id = (exam, position) => `VL26-${pad(exam)}-${pad(position)}`;
export const KEYS = { single: 'B', tf: { a: true, b: false, c: true, d: false }, short: '2.5' };
export const kindOf = (position) => (position <= 18 ? 'single' : position <= 22 ? 'tf' : 'short');

/** Ghi gói ra thư mục tạm, trả về đường dẫn hai thư mục như khi giải nén hai tệp zip. */
export function writePhysicsPackage({ image = PIXEL } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'goi-vat-ly-'));
  const packageDir = path.join(root, 'goi');
  const reviewDir = path.join(root, 'doi-chieu');
  for (const folder of [path.join(packageDir, 'media'), path.join(reviewDir, 'q'), path.join(reviewDir, 's')]) mkdirSync(folder, { recursive: true });
  let serial = 0;
  // Thêm vài byte ở cuối để mỗi ảnh có mã băm riêng, trình duyệt bỏ qua phần thừa.
  const picture = (file) => writeFileSync(file, Buffer.concat([image, Buffer.from(String(serial += 1))]));

  const db = new DatabaseSync(path.join(packageDir, 'VatLy_V2.sqlite'));
  db.exec(`create table exams(id integer primary key, source text, header text, minutes integer, pages integer);
    create table stimuli(id text primary key, body text, page integer);
    create table questions(id text primary key, kind text, stem text, raw_text text, stimulus_id text, topic_id integer, page integer, y real, end_page integer, end_y real, flags text,
      status text, grade int, chapter text, topic text, skill text, difficulty int, seconds int, confidence text, duplicate_cluster text, prompt_ref text);
    create table exam_items(exam_id integer, position integer, section integer, printed_no integer, qid text);
    create table parts(qid text, label text, body text);
    create table solutions(qid text primary key, source_text text, page integer, y real, method text, explanation text, private_ref text);
    create table keys(qid text, label text, value text, verified integer);
    create table media(path text primary key, qid text, page integer, bbox text, approved integer default 0, pixel_mae real);
    create table audit(qid text primary key, old_keys text, source_check text, note text);
    create table duplicates(a text, b text, similarity real, match_type text);
    create table variants(id text primary key, parent text, stem text, answer text, explanation text);
    create table blueprint(kind text primary key, quota int, points_json text);
    insert into blueprint values ('single', 18, '[0,0.25]'), ('tf', 4, '[0,0.1,0.25,0.5,1]'), ('short', 6, '[0,0.25]');
    insert into variants values ('ALT-04-28', 'VL26-04-28', 'Biến thể $V=60$', '5', 'Lời giải biến thể');`);
  const insert = (table, row) => db.prepare(`insert into ${table} (${Object.keys(row).join(', ')}) values (${Object.keys(row).map(() => '?').join(', ')})`).run(...Object.values(row));

  for (const exam of EXAMS) {
    insert('exams', { id: exam, source: `phần 1/${exam}. SỞ GIẢ LẬP L${exam} - [Thi thử Tốt Nghiệp THPT 2026 Môn VẬT LÝ ].pdf`,
      header: `Đầu đề giả\n${exam <= 2 ? 'Cho biết: R = 8,31 J/(mol.K)\n' : ''}PHẦN I. Trả lời từ câu 1 đến câu 18.`, minutes: 50, pages: 9 });
    insert('stimuli', { id: `${exam}-5`, body: `Dữ kiện chung của đề ${exam}`, page: 2 });
    for (let position = 1; position <= 28; position += 1) {
      const code = id(exam, position);
      const kind = kindOf(position);
      const blocked = exam === 4 && position === 28;
      const [chapter, topic, skill, topicId] = exam === 1 && position === 22 ? RARE : SKILLS[position % 3];
      const grouped = position === 5 || position === 6;
      insert('questions', { id: code, kind, stem: `Đề ${exam} câu ${position}: tính $Q=mc\\Delta t$`, raw_text: `Câu ${position}. Chữ thô`, stimulus_id: grouped ? `${exam}-5` : null,
        topic_id: topicId, page: 1, y: 0.1, end_page: 1, end_y: 0.2, flags: [position % 2 && 'math', position === 3 && 'visual', position === 4 && 'visual', grouped && 'group', blocked && 'key'].filter(Boolean).join(','),
        status: blocked ? 'blocked' : exam === 1 ? 'checked' : 'draft', grade: 12, chapter, topic, skill, difficulty: (position % 4) + 1, seconds: 60, confidence: 'keyword',
        duplicate_cluster: exam === 3 && position <= 2 ? id(2, position) : code, prompt_ref: `q/${code}.webp` });
      insert('exam_items', { exam_id: exam, position, section: { single: 1, tf: 2, short: 3 }[kind], printed_no: kind === 'single' ? position : kind === 'tf' ? position - 18 : position - 22, qid: code });
      const labels = { single: ['A', 'B', 'C', 'D'], tf: ['a', 'b', 'c', 'd'], short: [] }[kind];
      for (const label of labels) insert('parts', { qid: code, label, body: `Ý ${label} của câu ${position}` });
      insert('solutions', { qid: code, source_text: 'Lời giải thô', page: 5, y: 0.3, method: 'cyan', explanation: exam === 1 ? `Vì $Q=${position}$` : 'Đề gốc chưa tách được diễn giải. Xem trang lời giải.', private_ref: `s/${code}.webp` });
      if (!blocked) {
        const values = kind === 'tf' ? Object.entries(KEYS.tf).map(([label, value]) => [label, value ? '1' : '0']) : [['', KEYS[kind]]];
        for (const [label, value] of values) insert('keys', { qid: code, label, value, verified: exam === 1 ? 1 : 0 });
      }
      insert('audit', { qid: code, old_keys: exam === 2 && position === 1 ? '{"": "C"}' : '{}', source_check: blocked ? 'source' : 'pdf_cyan', note: blocked ? 'Đề thiếu hình' : '' });
      picture(path.join(reviewDir, 'q', `${code}.webp`));
      picture(path.join(reviewDir, 's', `${code}.webp`));
      if (position === 3) { insert('media', { path: `media/${code}.webp`, qid: code, page: 1 }); picture(path.join(packageDir, 'media', `${code}.webp`)); }
    }
  }
  insert('duplicates', { a: id(2, 1), b: id(3, 1), similarity: 0.9, match_type: 'similar' });
  insert('duplicates', { a: id(2, 2), b: id(3, 2), similarity: 0.85, match_type: 'similar' });
  db.close();
  return { packageDir, reviewDir };
}
