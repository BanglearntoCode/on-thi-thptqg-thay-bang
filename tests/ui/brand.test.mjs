/** Logo và biểu tượng ở ba cỡ màn hình: đúng chiều cao, không méo, không đẩy lệch menu, không tràn ngang. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { SITE } from '../../public/assets/js/config/site.js';
import { createDevServer } from '../../tools/dev-server.mjs';
import { ADMIN, createDemo, STUDENT, TEACHER } from './demo-data.mjs';
import { BACKEND } from './reading-backend.mjs';

let demo;
let server;
let browser;
let origin;

before(async () => {
  demo = await createDemo();
  server = createDevServer(undefined, BACKEND);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.close();
  await demo?.db.close();
});

for (const [address, user] of [['/', null], ['/mon-hoc.html?mon=toan', STUDENT], ['/hoc-tap.html', STUDENT], ['/teacher/', TEACHER], ['/admin/', ADMIN]]) {
  for (const width of [320, 360, 761, 768, 899, 900, 1366]) {
    test(`logo ở ${address}, màn ${width}px`, async () => {
      const context = await browser.newContext({ viewport: { width, height: 800 } });
      await demo.connect(context, user);
      const page = await context.newPage();
      const problems = [];
      page.on('console', (message) => { if (/Content Security Policy|manifest/i.test(message.text())) problems.push(message.text()); });
      await page.goto(origin + address);
      await page.waitForLoadState('networkidle');
      const logo = page.locator('.brand__logo:visible').first();
      const seen = await logo.evaluate((node) => ({ loaded: node.complete && node.naturalWidth > 0, width: node.clientWidth, height: node.clientHeight, alt: node.alt }));
      assert.ok(seen.loaded);
      assert.equal(seen.alt, SITE.shortName);
      assert.equal(seen.height, width < 900 ? 32 : 40);
      assert.ok(Math.abs(seen.width / seen.height - 1660 / 260) < 0.05, 'logo bị méo');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'tràn ngang');
      // Mọi phần đang hiện trên thanh đầu trang nằm cùng một hàng, không đè lên nhau và không ra ngoài màn hình.
      const parts = await page.evaluate(() => [...document.querySelectorAll('.site-header .brand, .site-nav a, .nav-toggle, .app-bar > .app-toggle, .app-bar > .brand, .app-bar .role-tag, .app-bar .app-avatar')]
        .map((node) => node.getBoundingClientRect()).filter((box) => box.width > 0).map((box) => ({ left: box.left, right: box.right, middle: box.top + box.height / 2 })).sort((a, b) => a.left - b.left));
      parts.forEach((part, index) => {
        assert.ok(part.left >= 0 && part.right <= width, 'ra ngoài màn hình');
        if (index === 0) return;
        assert.ok(part.left >= parts[index - 1].right - 0.5, 'đè lên nhau');
        assert.ok(Math.abs(part.middle - parts[0].middle) <= 2, 'lệch hàng');
      });
      assert.deepEqual(problems, []);
      await context.close();
    });
  }
}

test('tiêu đề, biểu tượng và ảnh gửi link có thật', async () => {
  const html = await (await fetch(origin)).text();
  assert.match(html, new RegExp(`<title>${SITE.name}</title>`));
  const { icons } = await (await fetch(`${origin}/site.webmanifest`)).json();
  const image = new URL(html.match(/og:image" content="([^"]+)"/)[1]).pathname;
  for (const file of ['/favicon.ico', '/assets/img/apple-touch-icon.png', image, ...icons.map((item) => `/${item.src}`)]) assert.equal((await fetch(origin + file)).status, 200, file);
});
