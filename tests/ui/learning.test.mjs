/**
 * Đi hết luồng thật trên trình duyệt với Supabase chạy trên máy: duyệt, mở bài, cấp quyền, làm bài, chấm.
 * Cần SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY của máy chủ local (supabase status). Không có thì bỏ qua.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { chromium } from 'playwright';
import { createDevServer } from '../../tools/dev-server.mjs';
import { readBackend } from '../../tools/site-config.mjs';
import { createUser, importFixture, KEYS, LOCAL, service, totp } from './backend.mjs';

describe('luồng học và quản trị', { skip: !LOCAL && 'chưa chạy Supabase trên máy' }, () => {
  let server; let browser; let origin; let fixture; let admin; let student; let outsider; let teacher; let code;
  const people = {};
  const errors = [];
  let expected = []; // lỗi mạng mà chính bài kiểm thử gây ra

  async function openUser(person, viewport = { width: 1440, height: 900 }) {
    const context = await browser.newContext({ viewport });
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`${page.url()} ${error.message}`));
    page.on('console', (message) => message.type() === 'error' && !expected.some((pattern) => pattern.test(message.text())) && errors.push(`${page.url()} ${message.text()}`));
    await page.goto(`${origin}/dang-nhap.html`);
    await page.getByLabel('Email').fill(person.email);
    await page.getByLabel('Mật khẩu').fill(person.password);
    await page.getByRole('button', { name: 'Đăng nhập thử' }).click();
    await page.waitForURL(/hoc-tap/);
    return page;
  }
  const go = async (page, path) => {
    await page.goto('about:blank');
    await page.goto(origin + path);
    await page.locator('main h1').first().waitFor();
  };
  /** Gọi thẳng hàm máy chủ bằng phiên của người đang đăng nhập, bỏ qua giao diện. */
  const call = (page, name, args) => page.evaluate(async ([fn, body]) => {
    const { rpc } = await import(new URL('/assets/js/repositories/supabase-client.js', location.origin).href);
    try { return { data: await rpc(fn, body) }; } catch (error) { return { status: error.status, message: error.message }; }
  }, [name, args]);
  const heading = (page, name) => page.getByRole('heading', { name }).waitFor();
  const accept = (page, name) => page.getByRole('dialog').getByRole('button', { name }).click();
  const answerAll = async (page) => {
    await heading(page, 'Câu 1');
    await page.getByRole('radio', { name: 'B', exact: true }).check();
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    await page.getByRole('radio', { name: 'C', exact: true }).check();
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    for (const [key, value] of Object.entries(KEYS[2])) await page.getByRole('radiogroup', { name: `Ý ${key}` }).getByLabel(value ? 'Đúng' : 'Sai', { exact: true }).check();
    await page.getByRole('button', { name: 'Câu tiếp' }).click();
    await page.getByLabel('Câu trả lời của bạn').fill('−4.41');
    await page.locator('.player__save', { hasText: 'Đã lưu' }).waitFor();
  };
  const submit = async (page) => {
    await page.locator('.player__side').getByRole('button', { name: 'Nộp bài' }).click();
    await accept(page, 'Nộp bài');
    await page.waitForURL(/ket-qua/);
    await page.locator('.score b').waitFor();
  };

  before(async () => {
    server = createDevServer(undefined, readBackend(process.env));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch();
    const blank = await browser.newPage();
    const picture = await blank.evaluate(() => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 1110, height: 300 });
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#fff'; pen.fillRect(0, 0, 1110, 300); pen.fillStyle = '#000'; pen.font = '40px serif';
      pen.fillText(`Câu thử nghiệm ${Date.now()}`, 40, 160);
      return canvas.toDataURL('image/webp').split(',')[1];
    });
    await blank.close();
    fixture = await importFixture(new Uint8Array(Buffer.from(picture, 'base64')));
    [admin, student, outsider, teacher] = await Promise.all([createUser('Quản trị thử', 'admin'), createUser('Học sinh thử'), createUser('Người ngoài'), createUser('Giáo viên thử', 'teacher')]);
    [people.admin, people.student, people.outsider, people.teacher] = await Promise.all([admin, student, outsider, teacher].map((person) => openUser(person)));
  });
  beforeEach(() => { expected = []; });
  after(async () => {
    await browser?.close();
    server?.close();
  });

  test('bài chưa duyệt: học sinh chỉ thấy khóa', async () => {
    const page = people.student;
    await go(page, `/lam-bai.html?de=${fixture.exam}`);
    await page.getByText('Mục này đang được chuẩn bị').waitFor();
    assert.equal(await page.getByRole('button', { name: /Bắt đầu|Làm thử/ }).count(), 0);
    expected = [/403/];
    assert.equal((await call(page, 'start_attempt', { p_exam: fixture.exam, p_client_id: crypto.randomUUID(), p_preview: true })).status, 403);
    await page.goto(`${origin}/ly-thuyet.html?ma=${fixture.lesson}`);
    await heading(page, 'Nội dung này đang khóa');
    await page.goto(`${origin}/admin/`);
    await heading(page, 'Nội dung này đang khóa');
  });

  test('quản trị phải xác thực hai lớp', async () => {
    const page = people.admin;
    expected = [/403/];
    await go(page, '/admin/');
    await heading(page, 'Xác thực hai lớp');
    assert.equal((await call(page, 'admin_overview')).status, 403);
    const secret = await page.locator('code').textContent();
    await page.getByLabel('Mã 6 số').fill(totp(secret));
    await page.getByRole('button', { name: 'Xác nhận' }).click();
    await page.getByRole('link', { name: 'Tổng quan' }).click();
    await page.getByRole('heading', { name: 'Dung lượng hệ thống' }).waitFor();
    await page.locator('.subject-row summary', { hasText: 'Toán' }).click();
    await heading(page, `Khóa thử ${fixture.run}`);
  });

  test('nhập đáp án có bước xem trước, duyệt câu trên giao diện', async () => {
    const page = people.admin;
    await go(page, '/admin/#dap-an');
    const rows = ['B', 'C', 'ĐSĐS', '-4,41'].map((answer, index) => `${fixture.code(index)}\t${answer}\tLời giải $x=${index}$`);
    await page.getByLabel('Bảng đáp án').fill(['Mã câu\tĐáp án\tLời giải', ...rows, `${fixture.run}-99\tA`].join('\n'));
    await page.getByLabel('Nguồn đáp án').fill('Kiểm thử');
    await page.getByRole('button', { name: 'Xem trước' }).click();
    await page.getByText('lỗi 1').waitFor();
    assert.equal(await page.getByRole('button', { name: /^Lưu/ }).count(), 0, 'còn lỗi thì không cho lưu');
    await page.getByLabel('Bảng đáp án').fill(rows.join('\n'));
    await page.getByRole('button', { name: 'Xem trước' }).click();
    await page.getByRole('button', { name: 'Lưu 4 đáp án nháp' }).click();
    await page.getByText('Đã lưu 4 đáp án').waitFor();

    await go(page, `/admin/cau-hoi.html?ma=${fixture.code(0)}`);
    assert.equal(await page.getByRole('button', { name: 'Duyệt nội dung' }).count(), 0, 'còn cờ thì chưa duyệt được');
    await page.getByRole('button', { name: 'Đã kiểm tra, bỏ cờ' }).click();
    await page.getByRole('button', { name: 'Duyệt nội dung' }).click();
    await page.getByText('Nội dung đã duyệt.').waitFor();
    await page.getByRole('button', { name: 'Duyệt để chấm' }).click();
    await page.getByText('Đang dùng để chấm: B').waitFor();
    await page.locator('.katex').first().waitFor();
  });

  test('chỉ mở được bài khi mọi câu đã duyệt', async () => {
    const page = people.admin;
    expected = [/400/];
    await go(page, `/admin/bai.html?ma=${fixture.exam}`);
    await heading(page, '3 câu chưa sẵn sàng');
    assert.equal((await call(page, 'admin_set_exam_status', { p_exam: fixture.exam, p_status: 'published', p_confirm_settings: true })).status, 409);
    for (const index of [1, 2, 3]) {
      const { data } = await call(page, 'admin_question', { p_question: fixture.code(index) });
      await call(page, 'admin_review_question', { p_question: fixture.code(index), p_status: 'approved', p_note: null });
      await call(page, 'admin_set_answer_status', { p_proposal: data.proposals[0].id, p_status: 'approved', p_checked: ['a', 'b', 'c', 'd'] });
    }
    for (const exam of [fixture.exam, fixture.practice]) {
      await go(page, `/admin/bai.html?ma=${exam}`);
      await page.getByRole('button', { name: 'Mở cho học sinh' }).click();
      await accept(page, 'Xác nhận và mở');
      await page.getByRole('button', { name: 'Đóng bài' }).waitFor();
    }
    await go(page, '/admin/#hoc-lieu');
    await page.getByLabel('Học phần').selectOption(fixture.module);
    await page.getByRole('row', { name: /Lý thuyết thử/ }).getByRole('button', { name: 'Mở' }).click();
    await accept(page, 'Đồng ý');
    await page.getByRole('row', { name: /Lý thuyết thử/ }).getByText('Đang mở').waitFor();
    await go(page, '/admin/#tong-quan');
    await page.locator('.subject-row summary', { hasText: 'Toán' }).click();
    await page.locator('.overview', { hasText: fixture.run }).getByRole('button', { name: 'Mở khóa' }).click();
    await accept(page, 'Đồng ý');
    await page.locator('.overview', { hasText: fixture.run }).getByRole('button', { name: 'Đóng khóa' }).waitFor();
  });

  test('tạo lớp, cấp khóa, phân công giáo viên, phát mã', async () => {
    const page = people.admin;
    await go(page, '/admin/#lop');
    await page.getByText('Tạo lớp mới').waitFor();
    if (!(await page.getByLabel('Tên lớp').isVisible())) await page.getByText('Tạo lớp mới').click();
    await page.getByLabel('Tên lớp').fill(fixture.run);
    await page.getByRole('button', { name: 'Tạo lớp', exact: true }).click();
    const card = page.locator('.klass').filter({ has: page.getByRole('heading', { name: fixture.run }) });
    const part = (name) => card.getByRole('tab', { name }).click();
    await part('Quyền học');
    await card.getByLabel('Khóa học hoặc chuyên đề').selectOption(fixture.course);
    await card.getByRole('button', { name: 'Cấp quyền' }).click();
    await card.getByText('Không thời hạn').waitFor();
    await part('Giáo viên');
    await card.getByRole('combobox', { name: 'Giáo viên' }).selectOption(teacher.id);
    await card.getByRole('button', { name: 'Phân công' }).click();
    await card.getByText('Giáo viên thử, Toán').waitFor();
    await part('Mã học');
    await card.getByRole('button', { name: 'Tạo mã học' }).click();
    code = (await card.getByLabel('Mã học mới').inputValue()).split('\n')[0];
  });

  test('học sinh nhập mã, xem lý thuyết, làm bài bằng bàn phím và chuột, được trọn điểm', async () => {
    const page = people.student;
    await go(page, '/hoc-tap.html');
    await page.getByLabel('Mã học').fill(code.toLowerCase());
    await page.getByRole('button', { name: 'Dùng mã' }).click();
    await page.getByText(`Lớp: ${fixture.run}`).waitFor();
    await go(page, `/chuyen-de.html?ma=${fixture.module}`);
    await page.getByRole('link', { name: 'Lý thuyết thử' }).click();
    await page.locator('.crop img').waitFor();
    await page.locator('.katex').waitFor();
    await page.getByRole('button', { name: 'Đánh dấu đã học' }).click();
    await page.getByRole('button', { name: 'Đã học, bấm để bỏ đánh dấu' }).waitFor();

    await go(page, `/lam-bai.html?de=${fixture.practice}`);
    await page.getByRole('button', { name: 'Bắt đầu làm bài' }).focus();
    await page.keyboard.press('Enter');
    await heading(page, 'Câu 1');
    await page.getByRole('radio', { name: 'A', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.getByRole('radio', { name: 'B', exact: true }).isChecked(), true);
    const content = await call(page, 'attempt_content', { p_attempt: new URL(page.url()).searchParams.get('luot') });
    assert.doesNotMatch(JSON.stringify(content.data), /Lời giải|"accepted"|"correct/, 'đáp án không được tới trình duyệt khi đang làm');

    await page.getByRole('button', { name: 'Xem lại', exact: true }).click();
    await page.locator('.player__save', { hasText: 'Đã lưu' }).waitFor();
    await page.reload();
    await heading(page, 'Câu 1');
    assert.equal(await page.getByRole('radio', { name: 'B', exact: true }).isChecked(), true, 'tải lại vẫn còn câu trả lời');
    assert.equal(await page.getByRole('button', { name: 'Xem lại', exact: true }).getAttribute('aria-pressed'), 'true');
    await answerAll(page);
    await submit(page);
    assert.equal(await page.locator('.score').textContent(), '2,5trên 2,5 điểm');
    await page.getByText('Đáp án', { exact: true }).first().waitFor();
    await page.locator('.solution .katex').first().waitFor();
  });

  test('mất mạng: giữ câu trả lời, tự gửi lại khi có mạng', async () => {
    const page = people.student;
    expected = [/ERR_INTERNET_DISCONNECTED|ERR_FAILED|403/];
    await go(page, `/lam-bai.html?de=${fixture.practice}`);
    await page.getByRole('button', { name: 'Làm lại từ đầu' }).click();
    await heading(page, 'Câu 1');
    await page.context().setOffline(true);
    await page.getByRole('radio', { name: 'D', exact: true }).check();
    await page.locator('.player__save', { hasText: 'Mất mạng' }).waitFor();
    await page.context().setOffline(false);
    await page.locator('.player__save', { hasText: 'Đã lưu' }).waitFor();
    await page.getByRole('button', { name: 'Báo lỗi câu 1' }).click();
    await page.getByRole('dialog').getByLabel('Lỗi ở phần nào').selectOption('figure');
    await page.getByRole('dialog').getByRole('button', { name: 'Gửi báo lỗi' }).click();
    await page.getByText('Đã gửi. Cảm ơn bạn').waitFor();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Làm bài tiếp' }).click();
    assert.equal(await page.getByRole('radio', { name: 'D', exact: true }).isChecked(), true);
    await submit(page);
    await page.getByText('Đã nhận').waitFor();
    assert.equal(await page.locator('.score b').textContent(), '0');
    assert.match(await page.locator('.palette__item').first().getAttribute('aria-label'), /Sai/);
  });

  test('câu sai vào sổ tay và luyện lại được', async () => {
    const page = people.student;
    await go(page, '/hoc-tap.html');
    await page.getByRole('navigation', { name: 'Menu Học sinh' }).getByRole('link', { name: 'Câu sai' }).click();
    await page.getByRole('button', { name: 'Luyện lại' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu' }).click();
    await heading(page, 'Câu 1');
    await page.getByRole('radio', { name: 'B', exact: true }).check();
    await page.locator('.player__save', { hasText: 'Đã lưu' }).waitFor();
    await submit(page);
  });

  test('hết giờ: máy chủ chốt bài với các câu đã lưu', async () => {
    const page = people.student;
    await go(page, `/lam-bai.html?de=${fixture.exam}`);
    await page.getByRole('button', { name: 'Bắt đầu làm bài' }).click();
    await heading(page, 'Câu 1');
    assert.match(await page.locator('.player__clock').textContent(), /^(30:00|29:5\d)$/);
    await page.getByRole('radio', { name: 'B', exact: true }).check();
    await page.locator('.player__save', { hasText: 'Đã lưu' }).waitFor();
    const id = new URL(page.url()).searchParams.get('luot');
    const started = (await call(page, 'attempt_content', { p_attempt: id })).data.started_at;
    await service(`/rest/v1/attempts?id=eq.${id}`, { method: 'PATCH', body: { expires_at: new Date(Date.parse(started) + 5).toISOString() } });
    const late = await call(page, 'attempt_content', { p_attempt: id });
    assert.equal(late.data.items, undefined);
    await page.reload();
    await page.waitForURL(/ket-qua/);
    await page.getByText('Bài được chốt khi hết giờ').waitFor();
    assert.equal(await page.locator('.score b').textContent(), '0,5');
  });

  test('gọi thẳng máy chủ: người ngoài không đọc được bài, ảnh, dữ liệu người khác', async () => {
    const page = people.outsider;
    expected = [/40[01346]/];
    await go(page, '/hoc-tap.html');
    const attempt = await people.student.evaluate(() => new URL(location.href).searchParams.get('luot'));
    assert.equal((await call(page, 'attempt_result', { p_attempt: attempt })).status, 404);
    assert.equal((await call(page, 'start_attempt', { p_exam: fixture.exam, p_client_id: crypto.randomUUID(), p_preview: false })).status, 403);
    assert.equal((await call(page, 'admin_question', { p_question: fixture.code(0) })).status, 403);
    const direct = await page.evaluate(async (file) => {
      const { getClient } = await import(new URL('/assets/js/repositories/supabase-client.js', location.origin).href);
      const client = await getClient();
      const tables = {};
      for (const table of ['attempts', 'responses', 'response_grades', 'mistakes']) tables[table] = (await client.from(table).select('*')).data?.length ?? 0;
      return {
        tables,
        keys: (await client.schema('private').from('answer_keys').select('*')).data,
        signed: (await client.storage.from('question-media').createSignedUrl(file, 60)).data,
        role: (await client.from('user_roles').insert({ user_id: (await client.auth.getUser()).data.user.id, role: 'admin' })).error !== null,
        score: (await client.from('attempts').update({ score: 10 }).neq('id', crypto.randomUUID()).select()).data?.length ?? 0,
      };
    }, fixture.file);
    assert.deepEqual(direct, { tables: { attempts: 0, responses: 0, response_grades: 0, mistakes: 0 }, keys: null, signed: null, role: true, score: 0 });
  });

  test('giáo viên xem được kết quả lớp mình', async () => {
    const page = people.teacher;
    await go(page, '/teacher/');
    const option = page.locator('option', { hasText: fixture.run });
    await option.waitFor({ state: 'attached' });
    await page.getByLabel('Lớp').selectOption(await option.getAttribute('value'));
    await page.locator('.student summary', { hasText: 'Học sinh thử' }).click();
    await page.getByRole('link', { name: 'lần 4' }).waitFor();
    assert.equal(await page.getByRole('link', { name: /^lần \d+:/ }).count(), 4, 'xem được cả các lần trước');
    await page.getByRole('link', { name: 'lần 1' }).click();
    await page.getByText('Học sinh thử.').waitFor();
  });

  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1440, 900]]) {
    test(`không tràn ngang ở ${width}px`, async () => {
      const visit = async (page, paths) => {
        await page.setViewportSize({ width, height });
        for (const path of paths) {
          await go(page, path);
          await page.waitForLoadState('networkidle');
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} bị tràn ngang`);
          assert.equal(await page.locator('h1').count(), 1, `${path} phải có đúng một h1`);
        }
      };
      const { data: attempt } = await call(people.student, 'start_attempt', { p_exam: fixture.practice, p_client_id: crypto.randomUUID(), p_preview: false });
      const { data: result } = await call(people.student, 'my_learning', {});
      const done = result.attempts.find((item) => item.status !== 'in_progress').id;
      await Promise.all([
        visit(people.student, ['/hoc-tap.html', `/khoa-hoc.html?khoa=${fixture.course}`, `/chuyen-de.html?ma=${fixture.module}#luyen-tap`, `/ly-thuyet.html?ma=${fixture.lesson}`, `/lam-bai.html?de=${fixture.exam}`,
          ...[1, 3, 4].map((index) => `/lam-bai.html?luot=${attempt}#${index}`), `/ket-qua.html?luot=${done}`]),
        visit(people.admin, [...['quan-ly', 'luot', 'lo-trinh', 'tong-quan', 'hoc-lieu', 'cau-hoi', 'dap-an', 'lop', 'tai-khoan'].map((tab) => `/admin/#${tab}`), `/admin/bai.html?ma=${fixture.exam}`, `/admin/cau-hoi.html?ma=${fixture.code(2)}`]),
        visit(people.teacher, ['/teacher/']),
      ]);
    });
  }

  test('còn một lượt: tám yêu cầu tạo lượt cùng lúc qua HTTP chỉ tạo được một', async () => {
    const racer = await createUser('Học sinh nhiều tab');
    const { status } = await call(people.admin, 'admin_grant_course', { p_course: fixture.course, p_student: racer.id });
    assert.equal(status, undefined);
    const { access_token: token } = await service('/auth/v1/token?grant_type=password', { body: { email: racer.email, password: racer.password } });
    const own = async (name, body) => {
      const response = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(body), headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
      return { status: response.status, data: response.status === 204 ? null : await response.json() };
    };
    const start = (exam) => own('start_attempt', { p_exam: exam, p_client_id: crypto.randomUUID() });
    for (let round = 0; round < 14; round += 1) await own('submit_attempt', { p_attempt: (await start(fixture.practice)).data });
    // Hai bài khác nhau của cùng chuyên đề, nên không được cứu bởi quy tắc "bài đang dở thì mở lại".
    const results = await Promise.all(Array.from({ length: 8 }, (_, index) => start(index % 2 ? fixture.practice : fixture.exam)));
    const made = new Set(results.filter((result) => result.status === 200).map((result) => result.data));
    assert.equal(made.size, 1, JSON.stringify(results));
    const rows = await service(`/rest/v1/attempts?student_id=eq.${racer.id}&select=id`, { method: 'GET' });
    assert.equal(rows.length, 15);
  });

  test('đóng khóa thì học sinh không bắt đầu được bài mới', async () => {
    expected = [/403/];
    await call(people.admin, 'admin_set_course_status', { p_course: fixture.course, p_status: 'draft' });
    assert.equal((await call(people.student, 'start_attempt', { p_exam: fixture.exam, p_client_id: crypto.randomUUID(), p_preview: false })).status, 403);
  });

  test('không trang nào có lỗi JavaScript hay CSP', () => assert.deepEqual(errors, []));
});
