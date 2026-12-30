/**
 * Kiểm tra tĩnh toàn bộ dự án: npm run check
 *
 * Mỗi quy tắc là một hàm nhận thư mục gốc và danh sách tệp, trả về mảng lỗi.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { staleBrandFiles } from './brand.mjs';
import { checkQr } from './build-qr.mjs';
import { indexingErrors } from './seo.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

const CONTENT_FOLDERS = ['raw', 'extracted', 'normalized', 'review', 'approved', 'media', 'manifests'];
const EXPECTED_SUBJECT_COUNT = 10;

const REQUIRED_FILES = [
  'README.md', 'CLAUDE.md', 'CHANGELOG.md', '.env.example', '.gitignore',
  'docs/ARCHITECTURE.md', 'docs/DATABASE.md', 'docs/QUESTION_SCHEMA.md', 'docs/IMPORT_PIPELINE.md',
  'docs/SECURITY.md', 'docs/ROADMAP.md', 'docs/PROJECT_STATUS.md', 'docs/DECISIONS.md',
  'public/index.html', 'public/mon-hoc.html', 'public/admin/index.html', 'public/teacher/index.html',
  'public/lam-bai.html', 'public/ket-qua.html', 'docs/CONTENT_FORMAT.md',
  'supabase/migrations', 'supabase/functions', 'supabase/seed', 'supabase/tests',
];

const TEXT_FILE = /\.(html|css|js|mjs|json|md|svg|sql|ts|py|toml|ya?ml|txt)$|(^|\/)\.(env\.example|gitignore)$/;

const SECRET_PATTERNS = [
  ['khóa secret của Supabase', /sb_secret_[A-Za-z0-9_-]{8,}/],
  ['JWT (có thể là khóa anon hoặc service_role)', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/],
  ['Google Client Secret', /GOCSPX-[A-Za-z0-9_-]{10,}/],
  ['khóa Google API', /AIza[0-9A-Za-z_-]{30,}/],
  ['token GitHub', /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['chuỗi kết nối Postgres có mật khẩu', /postgres(ql)?:\/\/[^\s:/]+:[^\s@<]+@/],
];

const FORBIDDEN_FILE = /(^|\/)\.env($|\.(?!example$))|\.(pdf|docx?|xlsx?|pptx?|csv|zip|rar|7z|pem|key)$/i;
const ALLOWED_CONTENT_FILE = /^content\/(README\.md|[^/]+\/[^/]+\/\.gitkeep|[^/]+\/manifests\/[^/]+\.source\.json)$/;
const FORBIDDEN_PACKAGES = /^(react|react-dom|vue|next|nuxt|svelte|tailwindcss|bootstrap|jquery|@angular\/.*)$/;

const read = (root, file) => readFileSync(path.join(root, file), 'utf8');

/** Tệp đã theo dõi và tệp mới chưa bị .gitignore: đúng những gì có thể lên GitHub. */
export function listFiles(root) {
  const output = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  return [...new Set(output.split('\0').filter(Boolean))].filter((file) => existsSync(path.join(root, file)));
}

export function checkSubjects(subjects, statuses) {
  const errors = [];
  if (subjects.length !== EXPECTED_SUBJECT_COUNT) errors.push(`Cần ${EXPECTED_SUBJECT_COUNT} môn, đang có ${subjects.length}`);
  for (const field of ['code', 'name']) {
    const values = subjects.map((subject) => subject[field]);
    const duplicates = values.filter((value, index) => values.indexOf(value) !== index);
    if (duplicates.length > 0) errors.push(`Trùng ${field}: ${[...new Set(duplicates)].join(', ')}`);
  }
  for (const subject of subjects) {
    if (!/^[a-z]+(-[a-z]+)*$/.test(subject.code)) errors.push(`Mã môn không hợp lệ: ${subject.code}`);
    if (!Object.values(statuses).includes(subject.status)) errors.push(`${subject.code}: trạng thái không hợp lệ "${subject.status}"`);
    if (!/^#[0-9A-F]{6}$/i.test(subject.color)) errors.push(`${subject.code}: màu không hợp lệ "${subject.color}"`);
    if (!subject.icon || !subject.description) errors.push(`${subject.code}: thiếu icon hoặc mô tả`);
    const points = subject.examFormat.parts.reduce((sum, part) => sum + part.points, 0);
    if (points !== 10) errors.push(`${subject.code}: tổng điểm cấu trúc đề là ${points}, phải là 10`);
  }
  return errors;
}

export function checkStructure(root, subjects) {
  const required = [
    ...REQUIRED_FILES,
    ...subjects.flatMap(({ code }) => CONTENT_FOLDERS.map((folder) => `content/${code}/${folder}`)),
  ];
  return required.filter((item) => !existsSync(path.join(root, item))).map((item) => `Thiếu ${item}`);
}

export function checkForbiddenFiles(files) {
  return files
    .filter((file) => FORBIDDEN_FILE.test(file) || (file.startsWith('content/') && !ALLOWED_CONTENT_FILE.test(file)))
    .map((file) => `Tệp không được đưa lên GitHub: ${file}`);
}

export function checkSecrets(root, files) {
  const errors = [];
  for (const file of files.filter((item) => TEXT_FILE.test(item))) {
    const text = read(root, file);
    for (const [label, pattern] of SECRET_PATTERNS) if (pattern.test(text)) errors.push(`${file}: có vẻ chứa ${label}`);
  }
  return errors;
}

/** Tên và mã môn chỉ được viết trong config/subjects.js (và phần thi của kỳ thi riêng trong config/programs.js), để thêm môn không phải sửa nhiều trang. */
export function checkSubjectHardcoding(root, files, subjects) {
  const errors = [];
  const source = 'public/assets/js/config/subjects.js';
  for (const file of files.filter((item) => /^public\/.*\.(html|js|css)$/.test(item) && item !== source && item !== 'public/assets/js/config/programs.js' && !/^public\/(mon\/|assets\/css\/subjects\.css$)/.test(item))) { // hai nhóm sau do npm run brand sinh ra, lệch thì mục Tên và logo báo
    const text = read(root, file);
    for (const { code, name } of subjects) {
      if (new RegExp(`(?<![\\w-])${code}(?![\\w-])`).test(text) || new RegExp(`(["'>])${name}(["'<])`).test(text)) {
        errors.push(`${file}: viết cứng môn "${name}", hãy đọc từ ${source}`);
      }
    }
  }
  return errors;
}

export function checkFrontend(root, files) {
  const errors = [];
  const { dependencies = {}, devDependencies = {} } = JSON.parse(read(root, 'package.json'));
  for (const name of Object.keys({ ...dependencies, ...devDependencies })) {
    if (FORBIDDEN_PACKAGES.test(name)) errors.push(`package.json: không dùng ${name}`);
  }
  for (const file of files.filter((item) => /^public\/(?!assets\/vendor\/).*\.(html|js|css|svg)$/.test(item))) {
    const text = read(root, file);
    const targets = [];
    if (file.endsWith('.html')) {
      if (!text.includes('Content-Security-Policy')) errors.push(`${file}: thiếu Content-Security-Policy`);
      if (/<script(?! type="application\/ld\+json">)(?![^>]*\bsrc=)|\son[a-z]+="|\sstyle="/i.test(text)) errors.push(`${file}: có script, style hoặc sự kiện viết trực tiếp trong HTML`);
      for (const [, url] of text.matchAll(/\b(?:href|src)="([^"]*)"/g)) targets.push(url);
    }
    if (file.endsWith('.js')) {
      if (/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write|\beval\(/.test(text)) errors.push(`${file}: chèn HTML trực tiếp, hãy dùng el() trong components/dom.js`);
      if (/SECRET_KEY|service_role/.test(text)) errors.push(`${file}: nhắc tới khóa secret trong mã trình duyệt`);
      for (const [, url] of text.matchAll(/(?<![.\w])(?:from|import)\s*\(?\s*'([^']+)'/g)) targets.push(url);
    }
    if (file.endsWith('.css')) for (const [, url] of text.matchAll(/url\('?([^')]+)'?\)/g)) targets.push(url);
    for (const url of targets) {
      if (/^(https?:|mailto:|data:|#)/.test(url)) continue;
      // 404.html hiện ở mọi độ sâu của đường dẫn nên phải tính từ gốc website.
      const fromRoot = file === 'public/404.html';
      if (url.startsWith('/') !== fromRoot) errors.push(fromRoot ? `${file}: "${url}" phải bắt đầu bằng "/"` : `${file}: đường dẫn tuyệt đối "${url}", hãy dùng đường dẫn tương đối`);
      const target = path.join(path.dirname(file), url.replace(/^\//, '').split(/[?#]/, 1)[0]);
      if (!target.startsWith('public')) errors.push(`${file}: liên kết ra ngoài public/: ${url}`);
      else if (!existsSync(path.join(root, target))) errors.push(`${file}: liên kết hỏng ${url}`);
    }
  }
  return errors;
}

/** Tên website chỉ khai báo ở config/site.js; phần trong HTML do npm run brand ghi. */
export function checkBrand(root, files, site) {
  const source = 'public/assets/js/config/site.js';
  const typed = files.filter((file) => /^public\/(?!assets\/vendor\/).*\.(js|css)$/.test(file) && file !== source && (read(root, file).includes(site.name) || read(root, file).includes(site.teacher)));
  return [
    ...typed.map((file) => `${file}: viết cứng tên website hoặc tên thầy, hãy dùng SITE trong ${source}`),
    ...staleBrandFiles(path.join(root, 'public'), site).map(([file]) => `public/${file}: tên, biểu tượng hoặc thẻ xem trước link lệch cấu hình, chạy npm run brand`),
  ];
}

/** Trang công khai và trang riêng tư phải khớp với sitemap. Tệp xác minh của Google không phải trang. */
export function checkIndexing(root, files, site) {
  const pages = files.filter((file) => /^public\/.*\.html$/.test(file) && file !== `public/${site.googleFile}`).map((file) => [file.slice('public/'.length), read(root, file)]);
  return indexingErrors(new Map(pages));
}

/** Mọi icon trong cấu hình phải có trong sprite. */
export function checkIcons(root, names) {
  const sprite = read(root, 'public/assets/img/icons.svg');
  return names.filter((name) => !sprite.includes(`<symbol id="${name}"`)).map((name) => `Thiếu icon "${name}" trong icons.svg`);
}

export function checkSyntax(root, files) {
  const errors = [];
  for (const file of files) {
    try {
      if (file.endsWith('.json')) JSON.parse(read(root, file));
      else if (/\.m?js$/.test(file)) execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'pipe' });
    } catch (error) {
      errors.push(`${file}: sai cú pháp (${String(error.stderr ?? error.message).trim().split('\n').at(-3) ?? error.message})`);
    }
  }
  return errors;
}

export async function runChecks(root = ROOT) {
  const config = (name) => import(pathToFileURL(path.join(root, 'public/assets/js/config', name)).href);
  const { SUBJECTS, SUBJECT_STATUS } = await config('subjects.js');
  const areas = existsSync(path.join(root, 'public/assets/js/config/areas.js')) ? Object.values((await config('areas.js')).AREAS) : [];
  const files = listFiles(root);
  return [
    ['Danh mục môn học', checkSubjects(SUBJECTS, SUBJECT_STATUS)],
    ['Cấu trúc thư mục', checkStructure(root, SUBJECTS)],
    ['Tệp cấm đưa lên GitHub', checkForbiddenFiles(files)],
    ['Secret', checkSecrets(root, files)],
    ['Môn học không viết cứng', checkSubjectHardcoding(root, files, SUBJECTS)],
    ['Giao diện và liên kết', checkFrontend(root, files)],
    ['Tên và logo website', existsSync(path.join(root, 'public/assets/js/config/site.js')) ? checkBrand(root, files, (await config('site.js')).SITE) : []],
    ['Máy tìm kiếm', existsSync(path.join(root, 'public/mon-hoc.html')) && existsSync(path.join(root, 'public/assets/js/config/site.js')) ? checkIndexing(root, files, (await config('site.js')).SITE) : []],
    ['Icon', checkIcons(root, [...SUBJECTS.map((item) => item.icon), ...areas.flatMap((area) => [area.icon, ...area.groups.flatMap(([, items]) => items.map((item) => item.icon))])])],
    ['Cú pháp', checkSyntax(root, files)],
    ['Mã QR nhóm Zalo', existsSync(path.join(root, 'public/assets/js/config/site.js')) ? await checkQr(pathToFileURL(root.endsWith(path.sep) ? root : root + path.sep), (await config('site.js')).SITE.group?.href) : []],
  ];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let failed = 0;
  for (const [name, errors] of await runChecks()) {
    console.log(`${errors.length === 0 ? 'ĐẠT ' : 'LỖI '} ${name}`);
    for (const error of errors) console.log(`      ${error}`);
    failed += errors.length;
  }
  console.log(failed === 0 ? '\nTất cả kiểm tra đều đạt.' : `\nCó ${failed} lỗi.`);
  process.exitCode = failed === 0 ? 0 : 1;
}
