/**
 * Máy chủ giả cho ngân hàng câu hỏi chung: hàm SQL thật chạy trong Node (PGlite), không cần Supabase.
 * Chỉ thay phần mạng, đăng nhập và nơi chứa ảnh; quyền đọc ảnh vẫn hỏi app.can_read_media.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { importPackage } from '../../tools/import-content.mjs';
import { skipGate } from './exam-gate.mjs';

export const BACKEND = { url: 'https://kiemthu.supabase.co', publishableKey: 'sb_publishable_kiem_thu' };
export const STUDENT = '00000000-0000-0000-0000-0000000000a1';
export const ADMIN = '00000000-0000-0000-0000-0000000000d1';
const TEXT_ARRAYS = new Set(['p_questions', 'p_checked', 'p_resources', 'p_subjects']);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const SIGN = '/storage/v1/object/sign/question-media';
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** db: PGlite đã chạy migration. content: gói đã đọc. imported: database đã có sẵn học liệu. */
export async function createBankBackend({ db, content, imported = false }) {
  const rows = async (sql, args) => (await db.query(sql, args)).rows;
  const files = new Map(content.steps.find(([kind]) => kind === 'media')[1].map((item) => [item.storage_path, item.local]));

  const as = (role, claims, sql, values) => db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : '']);
    await tx.exec(`set local role ${role}`);
    return (await tx.query(sql, values)).rows;
  });
  const call = async (role, claims, name, args) => {
    const keys = Object.keys(args);
    const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && !TEXT_ARRAYS.has(key) ? JSON.stringify(args[key]) : args[key]));
    return (await as(role, claims, `select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values))[0].value;
  };
  if (!imported) {
    const uploaded = new Map();
    await importPackage({ content, apply: true, log: () => {}, client: {
      rpc: (name, args) => call('service_role', null, name, args),
      hash: async (bucket, name) => uploaded.get(name) ?? null,
      upload: async (bucket, name, data) => { uploaded.set(name, createHash('sha256').update(data).digest('hex')); },
    } });
  }
  await rows('insert into auth.users select unnest($1::uuid[]) on conflict do nothing', [[STUDENT, ADMIN]]);
  await rows("insert into public.user_roles (user_id, role) values ($1, 'admin') on conflict do nothing", [ADMIN]);

  const claimsOf = (userId) => ({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 86_400, amr: [] });
  const rpc = (userId, name, args = {}) => call('authenticated', claimsOf(userId), name, args);

  /** Gọi như khách chưa đăng nhập. */
  const guest = (name, args = {}) => call('anon', null, name, args);

  /** Nối một ngữ cảnh trình duyệt với database. offline: giả mất mạng; seen: mọi phản hồi đã trả về. */
  async function connect(context, userId = STUDENT) {
    await skipGate(context);
    const claims = claimsOf(userId);
    const user = { id: userId, aud: 'authenticated', email: 'thu@thu.local', app_metadata: {}, user_metadata: {},
      factors: userId === ADMIN ? [{ id: '00000000-0000-0000-0000-0000000000f0', factor_type: 'totp', status: 'verified' }] : [] };
    const session = { access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}.${encode('x')}`, refresh_token: 'x', token_type: 'bearer', expires_in: 86_400, expires_at: claims.exp, user };
    const network = { offline: false, seen: [] };
    await context.addInitScript((value) => localStorage.setItem('on-thi-phien', value), JSON.stringify(session));
    await context.route(`${BACKEND.url}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (network.offline) return route.abort('internetdisconnected');
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      if (url.pathname === SIGN) {
        const signed = await Promise.all(request.postDataJSON().paths.map(async (path) => {
          const [{ ok }] = await as('authenticated', claims, 'select app.can_read_media($1) as ok', [path]);
          return ok ? { path, signedURL: `/object/sign/question-media/${path}?token=x`, error: null } : { path, signedURL: null, error: 'Không được xem' };
        }));
        return route.fulfill({ json: signed, headers: CORS });
      }
      if (url.pathname.startsWith(`${SIGN}/`)) {
        return route.fulfill({ body: readFileSync(files.get(decodeURIComponent(url.pathname.slice(SIGN.length + 1)))), contentType: 'image/webp', headers: CORS });
      }
      const name = /\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
      if (!name) return route.fulfill({ json: user, headers: CORS });
      try {
        const data = await call('authenticated', claims, name, request.postDataJSON() ?? {});
        network.seen.push({ name, body: JSON.stringify(data) });
        return await route.fulfill({ json: data ?? null, headers: CORS });
      } catch (error) {
        const status = /^PT(\d{3})$/.exec(error.code ?? '')?.[1] ?? (error.code === '42501' ? 403 : 400);
        return route.fulfill({ status: Number(status), json: { code: error.code ?? 'XX000', message: error.message, details: null, hint: null }, headers: CORS });
      }
    });
    return network;
  }
  return { rows, rpc, guest, connect };
}
