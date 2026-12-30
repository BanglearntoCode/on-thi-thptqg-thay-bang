/**
 * Nhập một gói học liệu (SQLite) và ảnh đã cắt vào Supabase: npm run import -- --package <thư mục> --media <thư mục>
 *
 * Mặc định chỉ chạy thử (dry-run): báo sẽ thêm, đổi, bỏ qua, xung đột gì mà không ghi.
 * Thêm --apply để ghi. Chạy lại nhiều lần cho cùng kết quả; lỗi giữa chừng thì chạy lại lệnh cũ.
 * Cần SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PROJECT_REF trong .env. Định dạng gói: docs/CONTENT_FORMAT.md.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const BATCH = { question: 100, release_question: 50, program_question: 50, program_group: 50, media: 250, exam: 20 };
const UPLOADS_AT_ONCE = 12;
const REVIEW_STATUS = { draft: 'normalized', reviewed: 'normalized', blocked: 'needs_review' }; // gói không tự duyệt được câu
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, (index + 1) * size));

/** Đọc gói và chuyển sang đúng dạng mà hàm import_content nhận. Không gọi mạng. */
export function readPackage(packageDir, mediaDir) {
  const file = ['content.sqlite', 'Toan_2026.sqlite'].map((name) => path.join(packageDir, name)).find(existsSync);
  if (!file) throw new Error(`Không thấy tệp SQLite trong ${packageDir}`);
  const db = new DatabaseSync(file, { readOnly: true });
  const all = (sql) => db.prepare(sql).all();
  const json = JSON.parse;

  const sources = all('select * from source_documents');
  if (sources.length !== 1) throw new Error('Mỗi gói chỉ chứa một tài liệu nguồn');
  const [source] = sources;
  const pdf = path.join(packageDir, source.filename);
  if (sha256(readFileSync(pdf)) !== source.sha256) throw new Error('PDF không khớp mã băm trong gói');

  // Ảnh giống hệt nhau (thường là khoảng trắng cuối trang) chỉ lưu một lần.
  const media = [];
  const codeByHash = new Map();
  const addMedia = (code, relative, region, alt) => {
    if (path.isAbsolute(relative) || relative.split('/').includes('..')) throw new Error(`Đường dẫn ảnh không hợp lệ: ${relative}`);
    const local = path.join(mediaDir, relative);
    if (!existsSync(local)) throw new Error(`Thiếu ảnh ${relative}, hãy chạy render_assets.py trước`);
    const data = readFileSync(local);
    const hash = sha256(data);
    if (codeByHash.has(hash)) return codeByHash.get(hash);
    codeByHash.set(hash, code);
    media.push({
      code, sha256: hash, file_name: path.basename(relative), storage_path: `${source.id}/${source.sha256}/${relative}`, local, ...webpSize(data, relative),
      mime_type: 'image/webp', alt, source: source.id, page: region[0],
    });
    return code;
  };
  const pages = (regions) => ({ page_start: Math.min(...regions.map(([page]) => page)), page_end: Math.max(...regions.map(([page]) => page)) });
  const blocks = (code, files, regions, alt) => {
    if (files.length !== regions.length) throw new Error(`${code}: số ảnh khác số vùng cắt`);
    return files.map((relative, index) => ({
      kind: 'media', media_id: addMedia(`${code}.${String(index + 1).padStart(2, '0')}`, relative, regions[index], alt),
    }));
  };

  const moduleOfQuestion = new Map(all(`select eq.question_id, e.module_id from exercise_questions eq join exercises e on e.id = eq.exercise_id`)
    .map((row) => [row.question_id, row.module_id]));
  const questions = all('select * from questions order by id').map((row) => {
    const body = json(row.body);
    const regions = json(row.source_regions);
    if (body.format !== 'pdf_crop') throw new Error(`${row.id}: chưa hỗ trợ format ${body.format}`);
    const partKind = { single_choice: 'option', true_false_group: 'statement' }[row.kind];
    return {
      code: row.id, source: source.id, module: moduleOfQuestion.get(row.id), type: row.kind, status: REVIEW_STATUS[row.status],
      stem: blocks(row.id, body.segments.map((segment) => segment.path), regions, `Đề bài câu ${row.printed_number}`),
      parts: partKind ? body.response_ids.map((key) => ({ kind: partKind, key, content: null })) : [],
      search_text: row.search_text, label: String(row.printed_number), unit: row.source_unit, ordinal: row.ordinal, regions, ...pages(regions),
    };
  });
  const lessons = all('select * from lessons order by id').map((row) => {
    const regions = json(row.regions);
    const files = regions.map((_, index) => `lessons/${row.id}/${String(index + 1).padStart(2, '0')}.webp`);
    return { code: row.id, module: row.module_id, title: row.title, position: row.position, source: source.id, content: blocks(row.id, files, regions, row.title), ...pages(regions) };
  });

  const itemsBySection = Map.groupBy(all('select * from exercise_questions order by position'), (row) => row.section_id);
  const sectionsByExercise = Map.groupBy(all('select * from sections order by position'), (row) => row.exercise_id);
  const exams = all('select * from exercises order by id').map((row) => ({
    code: row.id, module: row.module_id, title: row.title, position: row.position, kind: row.mode, duration_seconds: row.duration_seconds,
    sections: sectionsByExercise.get(row.id).map((section) => ({
      title: section.title, type: section.kind, scoring: sectionScoring(section.kind, json(row.scoring)),
      items: (itemsBySection.get(section.id) ?? []).map((item) => [item.question_id, item.position, item.included === 1]),
    })),
  }));

  const subject = all('select id from subjects')[0].id;
  const topicCourses = new Set(all("select id from courses where mode = 'topic'").map((row) => row.id));
  return {
    subject, source: source.id, sha256: source.sha256,
    steps: [
      ['source', [{ code: source.id, subject, title: source.title, author: source.author, file_name: source.filename, sha256: source.sha256, page_count: source.page_count }]],
      ['course', all('select * from courses order by position').map((row) => ({ code: row.id, subject: row.subject_id, title: row.title, kind: row.mode, position: row.position }))],
      ['module', all('select * from modules order by course_id, position').map((row) => ({ code: row.id, course: row.course_id, title: row.title, position: row.position, is_topic: topicCourses.has(row.course_id) }))],
      ['media', media],
      ['lesson', lessons],
      ['question', questions],
      ['issue', all('select * from review_issues order by id').map((row) => ({ code: row.id, question: row.question_id, issue: row.code, detail: row.detail }))],
      ['answer', all('select * from answer_keys order by question_id, revision').map((row) => ({ code: `${row.question_id}#${row.revision}`, question: row.question_id, answer: json(row.answer), explanation: row.explanation, provenance: row.provenance }))],
      ['exam', exams],
    ],
  };
}

/** Thang điểm của gói áp cho cả đề; database lưu theo từng phần. */
export function sectionScoring(kind, scoring) {
  if (kind === 'single_choice') return { points_per_question: scoring.single_correct };
  if (kind === 'short_answer') return { points_per_question: scoring.short_correct };
  const scale = scoring.true_false_by_correct_count?.slice(1) ?? [1, 2, 3, 4].map((count) => count * scoring.true_false_per_statement);
  return { points_per_question: scale.at(-1), true_false_scale: scale };
}

/** Kích thước đọc từ phần đầu tệp WebP nén mất dữ liệu (VP8), đúng loại mà render_assets.py xuất ra. */
export function webpSize(data, name = '') {
  if (data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 16) !== 'WEBPVP8 ') throw new Error(`${name} không phải WebP hợp lệ`);
  return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
}

export function createClient({ url, key }) {
  const headers = { apikey: key };
  const request = async (target, options = {}, attempt = 1) => {
    let failure;
    try {
      const response = await fetch(`${url}${target}`, { ...options, headers: { ...headers, ...options.headers } });
      if (response.ok || response.status === 404) return response;
      failure = new Error(`${response.status} ${(await response.text()).slice(0, 400)}`);
      if (response.status < 500 && response.status !== 429) throw Object.assign(failure, { final: true });
    } catch (error) {
      if (error.final) throw error;
      failure = error;
    }
    if (attempt === 5) throw failure;
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    return request(target, options, attempt + 1);
  };
  const object = (bucket, name) => `${bucket}/${name.split('/').map(encodeURIComponent).join('/')}`;
  return {
    async rpc(name, args) {
      const response = await request(`/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args), headers: { 'Content-Type': 'application/json' } });
      if (response.status === 404) throw new Error(`Database chưa có hàm ${name}, hãy áp dụng migration trước`);
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    },
    /** Mã băm tệp đang nằm trên Storage, null khi chưa có. */
    async hash(bucket, name) {
      const response = await request(`/storage/v1/object/authenticated/${object(bucket, name)}`);
      return response.status === 404 ? null : sha256(Buffer.from(await response.arrayBuffer()));
    },
    async upload(bucket, name, data, type) {
      const response = await request(`/storage/v1/object/${object(bucket, name)}`, { method: 'POST', body: data, headers: { 'Content-Type': type, 'x-upsert': 'true' } });
      if (!response.ok) throw new Error(`Không tải lên được ${name}`);
    },
    async list(bucket, prefix) {
      const response = await request(`/storage/v1/object/list/${bucket}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix, limit: 10000 }),
      });
      return response.json();
    },
  };
}

/** Kết nối bằng .env, dừng nếu địa chỉ không thuộc đúng project. */
export function connectFromEnv({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, SUPABASE_PROJECT_REF: ref } = process.env) {
  if (!url || !key || !ref) throw new Error('Thiếu SUPABASE_URL, SUPABASE_SECRET_KEY hoặc SUPABASE_PROJECT_REF trong .env');
  if (ref !== 'local' && new URL(url).hostname !== `${ref}.supabase.co`) throw new Error('SUPABASE_URL không khớp SUPABASE_PROJECT_REF, dừng lại để tránh ghi nhầm project');
  return { client: createClient({ url, key }), ref };
}

/** Tải ảnh còn thiếu, đọc lại để so mã băm. Ảnh database đã xác nhận thì bỏ qua. */
async function syncMedia(client, media, verified, log) {
  const waiting = media.filter((item) => !verified.has(item.code));
  let done = 0;
  await Promise.all(Array.from({ length: UPLOADS_AT_ONCE }, async () => {
    while (waiting.length > 0) {
      const item = waiting.pop();
      if ((await client.hash('question-media', item.storage_path).catch(() => null)) !== item.sha256) {
        await client.upload('question-media', item.storage_path, readFileSync(item.local), item.mime_type);
        if ((await client.hash('question-media', item.storage_path)) !== item.sha256) throw new Error(`Ảnh tải lên bị sai: ${item.storage_path}`);
      }
      done += 1;
      if (done % 500 === 0) log(`  đã kiểm tra ${done} ảnh`);
    }
  }));
  return done;
}

export async function importPackage({ client, content, apply, log = console.log }) {
  const totals = {};
  const batch = await client.rpc('import_start', { p_subject: content.subject, p_apply: apply, p_summary: { source: content.source, sha256: content.sha256 } });
  try {
    for (const [kind, rows] of content.steps) {
      const count = { insert: 0, update: 0, skip: 0, error: 0 };
      const send = async (list, write) => {
        const report = await client.rpc('import_content', { p_kind: kind, p_rows: list.map(({ local, ...row }) => row), p_apply: write });
        for (const entry of report.filter((item) => item.action === 'error').slice(0, 5)) log(`  xung đột ${entry.id}: ${entry.message}`);
        return report;
      };
      let ready = rows;
      if (kind === 'media' && apply) {
        // Hỏi trước ảnh nào database đã xác nhận, rồi mới tải lên phần còn lại.
        const verified = new Set();
        for (const list of chunk(rows, BATCH.media)) for (const entry of await send(list.map((row) => ({ ...row, verified: true })), false)) if (entry.action === 'skip') verified.add(entry.id);
        await syncMedia(client, rows, verified, log);
        ready = rows.map((row) => ({ ...row, verified: true }));
      }
      for (const list of chunk(ready, BATCH[kind] ?? 500)) for (const entry of await send(list, apply)) count[entry.action] += 1;
      totals[kind] = count;
      log(`${kind.padEnd(16)} thêm ${count.insert}, đổi ${count.update}, bỏ qua ${count.skip}, xung đột ${count.error}`);
    }
    const conflicts = Object.values(totals).some((count) => count.error > 0);
    await client.rpc('import_finish', { p_batch: batch, p_status: conflicts ? 'failed' : 'succeeded', p_summary: { totals } });
  } catch (error) {
    await client.rpc('import_finish', { p_batch: batch, p_status: 'failed', p_summary: { totals, error: String(error.message).slice(0, 500) } }).catch(() => {});
    throw error;
  }
  return totals;
}

/** Số lượng tính từ gói, để so với số đếm lại trong database. */
export function expectedCounts(content) {
  const step = Object.fromEntries(content.steps);
  const items = step.exam.flatMap((exam) => exam.sections.flatMap((section) => section.items));
  return {
    courses: step.course.length, modules: step.module.length, lessons: step.lesson.length, exercises: step.exam.length,
    sections: step.exam.flatMap((exam) => exam.sections).length, questions: step.question.length,
    exercise_questions: items.length, included: items.filter(([, , included]) => included).length,
    answer_drafts: step.answer.length, review_issues: step.issue.length, media: step.media.length, media_verified: step.media.length,
    types: Object.fromEntries([...Map.groupBy(step.question, (row) => row.type)].map(([type, list]) => [type, list.length])),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { package: { type: 'string' }, media: { type: 'string' }, apply: { type: 'boolean', default: false } } });
  if (!values.package || !values.media) throw new Error('Cần --package <thư mục gói> và --media <thư mục ảnh>');
  const { client, ref } = connectFromEnv();
  const content = readPackage(values.package, values.media);
  console.log(`${values.apply ? 'NHẬP THẬT' : 'CHẠY THỬ, không ghi'} vào ${ref}, nguồn ${content.source}`);
  const totals = await importPackage({ client, content, apply: values.apply });
  if (Object.values(totals).some((count) => count.error > 0)) process.exitCode = 1;
  if (values.apply) {
    const actual = await client.rpc('import_counts', { p_source: content.source });
    for (const [name, expected] of Object.entries(expectedCounts(content))) {
      const same = JSON.stringify(Object.entries(actual[name] ?? {}).sort()) === JSON.stringify(Object.entries(expected).sort()) && String(actual[name]) === String(expected);
      console.log(`${same ? 'KHỚP ' : 'LỆCH '} ${name}: gói ${JSON.stringify(expected)}, database ${JSON.stringify(actual[name])}`);
      if (!same) process.exitCode = 1;
    }
  }
}
