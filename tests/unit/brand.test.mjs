import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyBrand, manifestText } from '../../tools/brand.mjs';

const site = { name: 'Tên "mới" & hay', shortName: 'Ngắn', teacher: 'thầy A', url: 'https://vi-du.test/' };
const page = `<head>
  <title>Môn học | Tên cũ</title>
  <meta name="description" content="Mô tả">
  <link rel="icon" href="cu.svg">
  <meta property="og:title" content="Tên cũ">
  <link rel="stylesheet" href="a.css">
</head><p>Website <span data-site-name>Tên cũ</span></p>`;

test('ghi tên mới vào trang, bỏ thẻ cũ, chạy lại không đổi gì', () => {
  const html = applyBrand('mon-hoc.html', page, site);
  assert.doesNotMatch(html, /Tên cũ|cu\.svg/);
  assert.match(html, /<title>Môn học \| Tên &quot;mới&quot; &amp; hay<\/title>/);
  assert.match(html, /og:description" content="Mô tả"/);
  assert.match(html, /og:image" content="https:\/\/vi-du\.test\/assets\/img\/anh-gui-link\.webp"/);
  assert.equal(applyBrand('mon-hoc.html', html, site), html);
});

test('đường dẫn biểu tượng đúng theo độ sâu của trang', () => {
  assert.match(applyBrand('admin/index.html', page, site), /href="\.\.\/favicon\.ico"/);
  assert.match(applyBrand('404.html', page, site), /href="\/favicon\.ico"/);
  assert.equal(JSON.parse(manifestText(site)).name, site.name);
});
