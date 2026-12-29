/** Chạy: node --test kiem-thu.test.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MUC } from './cau-goc.mjs';
import { chonKichBan, nhanXet } from './chon-nhan-xet.mjs';

const doc = (ten) => JSON.parse(readFileSync(new URL(ten, import.meta.url), 'utf8'));
const kho = Object.assign({}, ...MUC.map(({ ma }) => doc(`nhan-xet/${ma}.json`)));
const hocSinh = doc('hoc-sinh-gia.json');
const chu = (kb) => Object.values(kb).filter(Boolean).join(' | ');

test('đủ 1.000 kịch bản, không kịch bản nào giống nhau', () => {
  assert.equal(Object.keys(kho).length, 1000);
  assert.equal(new Set(Object.values(kho).map(chu)).size, 1000);
});
test('1.000 học sinh giả rơi đúng 1.000 kịch bản, mỗi kịch bản một em', () => {
  assert.equal(hocSinh.length, 1000);
  for (const bai of hocSinh) assert.equal(chonKichBan(bai).ma, bai.mong_doi);
  assert.equal(new Set(hocSinh.map((bai) => bai.mong_doi)).size, 1000);
});
test('không còn chỗ điền trống, không có từ hạ thấp người học', () => {
  for (const bai of hocSinh) for (const mat of [false, true]) {
    const thu = mat ? { ...bai, cau: bai.cau.map((c) => ({ ...c, chuyen_de: null, do_kho: null })) } : bai;
    const text = Object.values(nhanXet(thu, kho)).filter(Boolean).join(' ');
    assert.doesNotMatch(text, /[{}]|null|undefined|NaN/);
    assert.doesNotMatch(text, /yếu kém|mất gốc|kém cỏi|lười|chưa đủ để kết luận/i);
  }
});
test('làm lại cùng tình huống thì đổi cách viết', () => {
  const bai = hocSinh[100];
  const ma = [];
  for (let i = 0; i < 4; i += 1) ma.unshift(chonKichBan({ ...bai, da_gap: ma }).ma);
  assert.equal(new Set(ma).size, 4);
});
test('trường hợp biên: trống cả bài, đúng cả bài, một câu', () => {
  const cau = hocSinh[0].cau;
  const goc = { ...hocSinh[0], lich_su: [], da_gap: [] };
  for (const list of [cau.map((c) => ({ ...c, diem: 0, trong: true })), cau.map((c) => ({ ...c, diem: c.toi_da, trong: false })), [{ ...cau[0], diem: 0 }]]) assert.ok(kho[chonKichBan({ ...goc, cau: list }).ma]);
  assert.equal(nhanXet({ ...goc, cau: cau.map((c) => ({ ...c, diem: c.toi_da })) }, kho).mat_diem, null);
});
test('phép thử ngẫu nhiên: 20.000 bài bất kỳ đều có nhận xét', () => {
  for (let i = 0; i < 20000; i += 1) {
    const mau = hocSinh[i % 1000];
    const cau = mau.cau.map((c) => ({ ...c, diem: [0, c.toi_da, c.toi_da / 2][Math.floor(Math.random() * 3)], trong: Math.random() < 0.1 }));
    assert.ok(kho[chonKichBan({ ...mau, ma: `n${i}`, cau, tu_nop: Math.random() < 0.2 }).ma]);
  }
});
