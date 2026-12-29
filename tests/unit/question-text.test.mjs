import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blocksToText, textToBlocks } from '../../public/assets/js/services/question-text.js';

test('mã nguồn giữ nguyên thụt đầu dòng và dòng trống khi sửa rồi lưu', () => {
  const blocks = [{ kind: 'text', text: 'Kết quả là gì?' }, { kind: 'code', language: 'python', text: 'def f(a):\n    if a | 1:\n\n        return a\n' .trimEnd() }, { kind: 'text', text: 'Chọn một.' }];
  assert.deepEqual(textToBlocks(blocksToText(blocks)), blocks);
});
