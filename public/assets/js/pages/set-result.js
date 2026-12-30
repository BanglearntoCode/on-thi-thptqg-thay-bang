/** Kết quả đề trọn bộ: ket-qua-ky-thi.html?luot=<id>. */
import { setResult } from './program-result.js';
import { params, runPage } from './shell.js';

await runPage(() => setResult(params.get('luot')), { isStudy: true });
