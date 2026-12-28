/** Danh sách lớp dạng CSV và chữ của trang lớp. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockedText, cellStatus, countStates, eventText, fromVietnamTime, parseCsv, parseMembers, taskStatus, toCsv, toVietnamInput } from '../../public/assets/js/services/class-service.js';

test('đọc CSV của Excel tiếng Việt: BOM, dấu chấm phẩy, ngoặc kép, xuống dòng Windows', () => {
  assert.deepEqual(parseCsv('\uFEFFa;b\r\n"x;1";"nói ""có"""\r\n'), [['a', 'b'], ['x;1', 'nói "có"'], ['']]);
  assert.deepEqual(parseMembers('\uFEFFEmail;Lớp;Năm học\r\na@example.com;12A1;2026-2027\r\n;;\r\nb@example.com; 12A2 ;'),
    [{ line: 2, email: 'a@example.com', class: '12A1', year: '2026-2027', from: '' }, { line: 4, email: 'b@example.com', class: '12A2', year: '', from: '' }]);
});
test('thiếu cột, tệp trống, có cột mật khẩu thì báo rõ', () => {
  assert.throws(() => parseMembers('ten,lop\nA,12A1'), /Thiếu cột email/);
  assert.throws(() => parseMembers('email,lop\n'), /chưa có học sinh/);
  assert.throws(() => parseMembers('email,lop,Mật khẩu\na@example.com,12A1,x'), /mật khẩu/);
  assert.throws(() => parseMembers(`email,lop\n${'a@example.com,A\n'.repeat(501)}`), /tối đa 500/);
});
test('ô xuất ra không chạy như công thức trong Excel; số âm vẫn là số', () => {
  assert.equal(toCsv([['=1+1', '+84', '@x', '-2', -2, 'a,b', 'nói "có"']]), '\uFEFF\'=1+1,\'+84,\'@x,\'-2,-2,"a,b","nói ""có"""\r\n');
});
test('ngày giờ luôn là giờ Việt Nam', () => {
  assert.equal(fromVietnamTime('2027-01-01T00:30'), '2026-12-31T17:30:00.000Z');
  assert.equal(fromVietnamTime('2027-01-01'), '2027-01-01T16:59:00.000Z');
  assert.equal(fromVietnamTime(''), null);
  assert.equal(toVietnamInput('2026-12-31T17:30:00Z'), '2027-01-01T00:30');
});
test('trạng thái và số đếm bằng sĩ số', () => {
  assert.equal(taskStatus({ state: 'graded', score: 7.25, late: true }).text, '7,25/10, nộp muộn');
  assert.equal(countStates([{ state: 'graded' }, { state: 'todo' }, { state: 'overdue' }]), '1 đã có điểm, 2 chưa làm');
  assert.deepEqual([undefined, { graded: 0, pending: 1 }, { graded: 1, best: 8 }, { graded: 0, pending: 0, doing: 1 }].map((cell) => cellStatus(cell).text), ['Chưa làm', 'Chờ điểm', '8/10', 'Đang làm']);
  assert.deepEqual(blockedText([{ name: 'An', reason: 'no_access' }, { name: 'Bình', reason: 'no_access' }]), ['2 học sinh chưa được cấp quyền: An, Bình']);
  assert.equal(eventText({ event: 'leave', person: 'An', class: '12A1' }), 'An rời lớp 12A1');
  assert.equal(eventText({ event: 'grant', class: '12A1', detail: 'Cả môn Toán' }), 'Cấp quyền: Cả môn Toán, cho lớp 12A1');
});
