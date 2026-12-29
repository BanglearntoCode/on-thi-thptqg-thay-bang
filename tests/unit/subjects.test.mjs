import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SUBJECT_STATUS, SUBJECTS } from '../../public/assets/js/config/subjects.js';
import { getExamTotals, getSubject, getSubjectPath, getVisibleSubjects } from '../../public/assets/js/services/subject-service.js';
import { checkSubjects } from '../../tools/check.mjs';

test('có đúng mười môn, đúng mã và đúng thứ tự', () => {
  assert.deepEqual(SUBJECTS.map((subject) => subject.code), ['toan', 'vat-ly', 'hoa-hoc', 'sinh-hoc', 'lich-su', 'dia-ly', 'tieng-anh', 'gdktpl', 'tin-hoc', 'cong-nghe']);
});

test('mã môn không trùng và mọi môn đang ở trạng thái coming_soon', () => {
  assert.equal(new Set(SUBJECTS.map((subject) => subject.code)).size, SUBJECTS.length);
  assert.ok(SUBJECTS.every((subject) => subject.status === SUBJECT_STATUS.COMING_SOON));
});

test('danh mục hợp lệ, và phát hiện được mã trùng', () => {
  assert.deepEqual(checkSubjects(SUBJECTS, SUBJECT_STATUS), []);
  const duplicated = [...SUBJECTS.slice(0, -1), SUBJECTS[0]];
  assert.ok(checkSubjects(duplicated, SUBJECT_STATUS).some((error) => error.includes('Trùng code')));
});

test('tổng điểm mỗi đề là 10', () => {
  for (const subject of SUBJECTS) assert.equal(getExamTotals(subject.examFormat).points, 10, subject.code);
});

test('service tìm môn theo mã, trả null khi không có', async () => {
  assert.equal((await getVisibleSubjects()).length, 10);
  assert.equal((await getSubject('toan')).name, 'Toán');
  assert.equal(await getSubject('khong-co'), null);
  assert.equal(await getSubject(null), null);
  assert.equal(getSubjectPath('vat-ly'), 'mon-hoc.html?mon=vat-ly');
});
