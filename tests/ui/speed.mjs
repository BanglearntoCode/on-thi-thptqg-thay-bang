/** Đo tốc độ trang công khai trên điện thoại giả lập mạng chậm: node tests/ui/speed.mjs [thư mục public]. HTTP/2 và nén gzip như hosting thật. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createSecureServer } from 'node:http2';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { BACKEND } from './reading-backend.mjs';

const inner = createDevServer(process.argv[2], BACKEND);
await new Promise((resolve) => inner.listen(0, '127.0.0.1', resolve));
const dir = mkdtempSync(path.join(tmpdir(), 'toc-do-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem')], { stdio: 'ignore' });
const outer = createSecureServer({ key: readFileSync(path.join(dir, 'key.pem')), cert: readFileSync(path.join(dir, 'cert.pem')) }, async (request, response) => {
  const answer = await fetch(`http://127.0.0.1:${inner.address().port}${request.url}`);
  const body = Buffer.from(await answer.arrayBuffer());
  const type = answer.headers.get('content-type');
  const isText = /text|javascript|svg|json|xml/.test(type);
  response.writeHead(answer.status, { 'content-type': type, 'cache-control': 'max-age=60', ...(isText ? { 'content-encoding': 'gzip' } : {}) }).end(isText ? gzipSync(body) : body);
});
await new Promise((resolve) => outer.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch();
for (const address of ['/', process.argv[2] ? '/mon-hoc.html?mon=toan' : '/mon/toan', '/tin']) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, ignoreHTTPSErrors: true });
  await context.route(`${BACKEND.url}/**`, async (route) => { await new Promise((resolve) => setTimeout(resolve, 400)); await route.fulfill({ status: 503, json: {}, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }); });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => { globalThis.seen = { cls: 0 }; new PerformanceObserver((list) => { for (const item of list.getEntries()) seen.lcp = item.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => { for (const item of list.getEntries()) if (!item.hadRecentInput) { seen.cls += item.value; (seen.who ??= []).push([+item.value.toFixed(3), Math.round(item.startTime), ...item.sources.map((source) => `${source.node?.id || source.node?.className} ${Math.round(source.previousRect.y)}→${Math.round(source.currentRect.y)}`)].join(' ')); } }).observe({ type: 'layout-shift', buffered: true }); });
  await page.goto(`https://127.0.0.1:${outer.address().port}${address}`, { waitUntil: 'networkidle' });
  const result = await page.evaluate(() => ({ fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0].startTime), lcp: Math.round(seen.lcp), who: seen.who, cls: +seen.cls.toFixed(3), header: Math.round(performance.getEntriesByType('resource').filter((item) => item.name.endsWith('.js')).reduce((max, item) => Math.max(max, item.responseEnd), 0)), files: performance.getEntriesByType('resource').length, kb: Math.round(performance.getEntriesByType('resource').reduce((sum, item) => sum + item.encodedBodySize, 0) / 1024) }));
  console.log(address, JSON.stringify(result));
  await context.close();
}
await browser.close(); outer.close(); inner.close(); inner.closeAllConnections(); process.exit();
