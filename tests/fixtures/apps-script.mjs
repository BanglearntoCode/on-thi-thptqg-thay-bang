/** Google Apps Script và Drive giả, đủ để chạy nguyên văn mã trong public/assets/sao-luu/ma-gs.txt. UrlFetchApp trong Apps Script chạy đồng bộ nên fetch ở đây nhận sẵn kết quả từ máy chủ chạy ở luồng khác. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../public/assets/sao-luu/ma-gs.txt', import.meta.url), 'utf8');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Mỗi hàm gọi website trong mã được đổi thành await, phần còn lại giữ nguyên, để dùng được máy chủ bất đồng bộ trong cùng tiến trình. */
const asyncSource = SOURCE
  .replace(/^function (caiDat|saoLuu|tiepTuc|chay_|motLan_|goi_)\(/gm, 'async function $1(')
  .replace(/(?<![\w.]|function )(saoLuu|chay_|motLan_|goi_)\(/g, 'await $1(')
  .replaceAll('goi_({ viec: \'bat-dau\' }).json', 'goi_({ viec: \'bat-dau\' }).json')
  .replace(/await (goi_\(\{[^;]*?\}\))\.json/g, '(await $1).json')
  .replace('UrlFetchApp.fetch(', 'await UrlFetchApp.fetch(');

export function createGoogle({ handler, code = null, now = () => Date.now() }) {
  const files = new Map(); const properties = new Map(code ? [['MA_TRUY_CAP', code]] : []); const triggers = []; const mails = []; const calls = [];
  let last = 0;
  const google = { files, properties, triggers, mails, calls, address: '203.0.113.5', corrupt: null, intercept: null };
  const alive = () => [...files.values()].filter((file) => !file.trashed);
  const Drive = { Files: {
    create(resource, blob, options) {
      if (google.driveError) throw new Error(google.driveError);
      const id = `t${last += 1}`;
      let bytes = blob ? Buffer.from(blob.bytes) : null;
      if (bytes && google.corrupt?.(resource.name)) { bytes = Buffer.from(bytes); bytes[bytes.length >> 1] ^= 1; }
      files.set(id, { id, ...resource, bytes, sha256Checksum: bytes ? sha(bytes) : undefined, trashed: false });
      return { id, sha256Checksum: options.fields.includes('sha256Checksum') ? files.get(id).sha256Checksum : undefined };
    },
    update(resource, id) { const file = files.get(id); if (resource.appProperties) file.appProperties = { ...file.appProperties, ...resource.appProperties }; if (resource.trashed) file.trashed = true; },
    list({ q }) {
      const parent = /'(\w+)' in parents/.exec(q)?.[1]; const property = /key='(\w+)' and value='(\w+)'/.exec(q);
      if (!q.includes('trashed = false')) throw new Error('phải lọc thùng rác');
      return { files: alive().filter((file) => (!parent || file.parents?.includes(parent)) && (!property || file.appProperties?.[property[1]] === property[2])).map(({ bytes, ...file }) => file) };
    },
  } };
  const context = vm.createContext({
    Drive, Error, JSON, Number, Object, Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now()])); } static now() { return now(); } }, Math, String,
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (name) => properties.get(name) ?? null, setProperty: (name, value) => properties.set(name, value), deleteProperty: (name) => properties.delete(name) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [...triggers], deleteTrigger: (item) => triggers.splice(triggers.indexOf(item), 1), newTrigger: (name) => {
      const item = { name, getHandlerFunction: () => name }; const chain = { create: () => { triggers.push(item); return item; } };
      for (const step of ['timeBased', 'everyDays', 'atHour', 'inTimezone', 'after']) chain[step] = (value) => { item[step] = value; return chain; };
      return chain;
    } },
    MailApp: { sendEmail: (...mail) => mails.push(mail) }, Session: { getEffectiveUser: () => ({ getEmail: () => 'thay@example.com' }) },
    Utilities: { sleep() {}, newBlob: (data) => { const bytes = typeof data === 'string' ? Buffer.from(data) : Buffer.from(data); return { bytes, getBytes: () => bytes }; }, formatDate: (date) => date.toISOString().slice(0, 16) },
    UrlFetchApp: { async fetch(url, options) {
      const body = JSON.parse(options.payload); calls.push({ url, ...body });
      const response = google.intercept?.(body) ?? await handler(new Request('https://x.test/', { method: 'POST', body: options.payload, headers: { ...options.headers, 'x-forwarded-for': google.address } }));
      const bytes = Buffer.from(await response.arrayBuffer());
      return { getResponseCode: () => response.status, getContent: () => bytes, getContentText: () => bytes.toString('utf8'), getHeaders: () => Object.fromEntries([...response.headers].map(([name, value]) => [name.replace(/(^|-)\w/g, (letter) => letter.toUpperCase()), value])) };
    } },
  });
  vm.runInContext(asyncSource, context);
  google.run = (name) => vm.runInContext(`${name}()`, context);
  google.keep = (list) => Object.keys(vm.runInContext('banCanGiu_', context)(list)).map(Number).toSorted((a, b) => a - b);
  google.backups = () => alive().filter((file) => file.appProperties?.saoluu === 'ban');
  google.inside = (id) => alive().filter((file) => file.parents?.includes(id));
  return google;
}
