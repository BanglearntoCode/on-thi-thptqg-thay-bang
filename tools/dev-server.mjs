/**
 * Máy chủ tĩnh để chạy local: npm run dev
 *
 * Chỉ phục vụ thư mục public/. Mọi đường dẫn thoát ra ngoài (../, mã hóa %2e,
 * symlink) và mọi tệp ẩn đều nhận 404, nên content/, .env, supabase/ không thể
 * đọc được qua trình duyệt.
 */
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyBackend, readBackend } from './site-config.mjs';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store',
};

/** Trả về đường dẫn tệp thật bên trong rootDir, hoặc null nếu không được phép hay không tồn tại. */
export async function resolvePublicFile(rootDir, rawUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(rawUrl.split(/[?#]/, 1)[0]);
  } catch {
    return null;
  }
  if (!pathname.startsWith('/') || /[\0\\]/.test(pathname)) return null;
  if (pathname.split('/').some((segment) => segment.startsWith('.'))) return null;

  try {
    const root = await realpath(rootDir);
    let file = await realpath(path.join(root, pathname));
    const info = await stat(file);
    if (info.isDirectory()) {
      if (!pathname.endsWith('/')) return { redirect: `${pathname.replace(/^\/+/, '/')}/` };
      file = await realpath(path.join(file, 'index.html'));
    }
    if (!file.startsWith(root + path.sep) || !(await stat(file)).isFile()) return null;
    return { file };
  } catch {
    return null;
  }
}

/** backend: thay Supabase đã ghi trong public/ lúc phục vụ, không sửa tệp. null là chạy không có máy chủ, bỏ trống là giữ nguyên. */
export function createDevServer(rootDir = PUBLIC_DIR, backend = undefined) {
  return createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { ...HEADERS, Allow: 'GET, HEAD' }).end();
      return;
    }
    // Hosting thật bỏ đuôi .html khỏi địa chỉ.
    const found = await resolvePublicFile(rootDir, request.url) ?? await resolvePublicFile(rootDir, request.url.replace(/^([^?#]*[^/?#])(?=$|[?#])/, '$1.html'));
    if (found?.redirect) {
      response.writeHead(301, { ...HEADERS, Location: encodeURI(found.redirect) }).end();
      return;
    }
    const target = found ?? (await resolvePublicFile(rootDir, '/404.html'));
    const status = found ? 200 : 404;
    if (!target?.file) {
      response.writeHead(404, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }).end('404');
      return;
    }
    const type = MIME_TYPES[path.extname(target.file).toLowerCase()] ?? 'application/octet-stream';
    response.writeHead(status, { ...HEADERS, 'Content-Type': type });
    if (request.method === 'HEAD') response.end();
    else if (backend !== undefined && /\.(html|js)$/.test(target.file)) {
      const file = path.relative(await realpath(rootDir), target.file).replaceAll('\\', '/');
      response.end(applyBackend(file, await readFile(target.file, 'utf8'), backend));
    }
    else createReadStream(target.file).on('error', () => response.destroy()).pipe(response);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8000);
  const server = createDevServer(PUBLIC_DIR, readBackend(process.env) ?? undefined);
  server.on('error', (error) => {
    if (error.code !== 'EADDRINUSE') throw error;
    console.error(`Cổng ${port} đang được dùng. Chọn cổng khác bằng biến PORT, ví dụ PORT=8001.`);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => console.log(`Website đang chạy tại http://localhost:${port}`));
}
