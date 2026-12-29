/**
 * Máy chủ giả cho trang đề đọc hiểu: hàm SQL thật chạy trong Node (PGlite), không cần Supabase.
 * Chỉ thay phần mạng và đăng nhập; quyền, chấm điểm và nội dung trả về đều do hàm SQL quyết định.
 */
import { createDatabase } from '../../supabase/tests/database.mjs';
import { importEnglish } from '../../tools/import-english.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { skipGate } from './exam-gate.mjs';

export const BACKEND = { url: 'https://kiemthu.supabase.co', publishableKey: 'sb_publishable_kiem_thu' };
export const COURSE = 'anh-luyen-de-2026';
export const STUDENT = '00000000-0000-0000-0000-0000000000a1';
export const ADMIN = '00000000-0000-0000-0000-0000000000d1';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Ảnh giả cho câu dạng ảnh: nền trắng, vài vạch đen. */
const fakeImage = () => ({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1626" height="900"><rect width="1626" height="900" fill="#fff"/><path d="M0 40h1626M0 80h1626M0 500h1626M0 600h1626" stroke="#000" stroke-width="24"/></svg>' });

/** mathExams: đề và chuyên đề dạng ảnh. readImage(đường dẫn) trả về nội dung ảnh trong kho. */
export async function createReadingBackend(exams, { mathExams = [], readImage = fakeImage } = {}) {
  const { db, rows } = await createDatabase();
  await rows('insert into auth.users select unnest($1::uuid[])', [[STUDENT, ADMIN]]);
  await rows("insert into public.user_roles (user_id, role) values ($1, 'admin')", [ADMIN]);

  /** Gọi hàm với đúng vai trò của người dùng. */
  const call = (role, claims, name, args) => db.transaction(async (tx) => {
    const keys = Object.keys(args);
    await tx.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : '']);
    await tx.exec(`set local role ${role}`);
    const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && !['p_resources', 'p_subjects', 'p_questions'].includes(key) ? JSON.stringify(args[key]) : args[key]));
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
  });
  await importEnglish({ rpc: (name, args) => call('service_role', null, name, args), exams, apply: true, log: () => {} });
  if (mathExams.length > 0) await importMath({ rpc: (name, args) => call('service_role', null, name, args), exams: mathExams, apply: true, log: () => {} });

  /** Cấp một khóa cho một học sinh. */
  const grant = (userId = STUDENT, course = COURSE) => rows('insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code = $2', [userId, course]);

  /** Nối một ngữ cảnh trình duyệt với database. userId null: khách. offline: giả mất mạng; expired: phiên hết hạn; broken: tên hàm bị lỗi máy chủ; seen: mọi phản hồi đã trả về. */
  async function connect(context, userId = STUDENT, aal = userId === ADMIN ? 'aal2' : 'aal1') {
    await skipGate(context);
    const claims = { sub: userId, aal, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 86_400, amr: [] };
    const user = { id: userId, aud: 'authenticated', email: 'thu@thu.local', factors: userId === ADMIN ? [{ id: '00000000-0000-0000-0000-0000000000f0', factor_type: 'totp', status: 'verified' }] : [], app_metadata: {}, user_metadata: {} };
    const session = { access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}.${encode('x')}`, refresh_token: 'x', token_type: 'bearer', expires_in: 86_400, expires_at: claims.exp, user };
    const network = { offline: false, seen: [], signed: 0 };
    if (userId) await context.addInitScript((value) => localStorage.setItem('on-thi-phien', value), JSON.stringify(session));
    await context.route(`${BACKEND.url}/**`, async (route) => {
      const request = route.request();
      if (network.offline) return route.abort('internetdisconnected');
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const { pathname } = new URL(request.url());
      if (pathname.endsWith('/object/sign/thpt-media')) {
        const { paths } = request.postDataJSON();
        network.signed += 1;
        const allowed = await Promise.all(paths.map((path) => call('authenticated', claims, 'thpt_media_ok', { p_name: path })));
        return route.fulfill({ headers: CORS, json: paths.map((path, index) => (allowed[index] ? { path, error: null, signedURL: `/object/sign/thpt-media/${path}?token=thu` } : { path, error: 'Either the object does not exist or you do not have access to it', signedURL: null })) });
      }
      const image = /\/object\/sign\/thpt-media\/(.+)$/.exec(pathname)?.[1];
      if (image) return network.brokenImages ? route.fulfill({ status: 400, headers: CORS }) : route.fulfill({ headers: CORS, ...await readImage(image) });
      const name = /\/rest\/v1\/rpc\/(\w+)$/.exec(pathname)?.[1];
      if (!name) return route.fulfill({ json: user, headers: CORS });
      if (network.expired) return route.fulfill({ status: 401, json: { code: 'PGRST303', message: 'JWT expired' }, headers: CORS });
      if (network.broken === name) return route.fulfill({ status: 503, json: { message: 'upstream' }, headers: CORS });
      try {
        const data = await call(userId ? 'authenticated' : 'anon', userId ? claims : null, name, request.postDataJSON() ?? {});
        network.seen.push({ name, body: JSON.stringify(data) });
        return await route.fulfill({ json: data ?? null, headers: CORS });
      } catch (error) {
        const status = /^PT(\d{3})$/.exec(error.code ?? '')?.[1] ?? (error.code === '42501' ? 403 : 400);
        return route.fulfill({ status: Number(status), json: { code: error.code ?? 'XX000', message: error.message, details: null, hint: null }, headers: CORS });
      }
    });
    return network;
  }
  return { db, rows, grant, connect };
}
