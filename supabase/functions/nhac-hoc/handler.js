/**
 * Gửi nhắc học bằng Web Push (RFC 8291, 8188, 8292). Lịch của database gọi hàm này; mã gọi nằm trong header x-ma-nhac.
 * Khóa VAPID sinh ở lần chạy đầu và chỉ nằm trong database. Nhật ký chỉ ghi số lượng, không ghi địa chỉ nhận.
 *
 * Tách khỏi index.ts để kiểm thử được bằng Node: query(sql, tham số) trả về mảng dòng, send(địa chỉ, yêu cầu) là fetch.
 */
const encoder = new TextEncoder();
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
const CONTACT = 'https://on-thi-thptqg-thay-bang.pages.dev'; // nơi dịch vụ thông báo liên hệ khi có sự cố

export const toBase64Url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
export const fromBase64Url = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));
const concat = (...pieces) => Uint8Array.from(pieces.flatMap((piece) => [...piece]));

async function derive(secret, salt, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** Mã hóa nội dung cho một máy nhận. Dịch vụ thông báo của trình duyệt không đọc được. */
export async function encrypt(text, device, { salt = crypto.getRandomValues(new Uint8Array(16)), pair } = {}) {
  const own = pair ?? await crypto.subtle.generateKey(ECDH, true, ['deriveBits']);
  const ownPublic = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey));
  const theirPublic = fromBase64Url(device.p256dh);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirPublic, ECDH, false, []) }, own.privateKey, 256));
  const secret = await derive(shared, fromBase64Url(device.auth), concat(encoder.encode('WebPush: info\0'), theirPublic, ownPublic), 32);
  const key = await crypto.subtle.importKey('raw', await derive(secret, salt, encoder.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await derive(secret, salt, encoder.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, concat(encoder.encode(text), [2])));
  return concat(salt, [0, 0, 16, 0], [ownPublic.length], ownPublic, body);
}

export async function createKeys() {
  const pair = await crypto.subtle.generateKey(ECDSA, true, ['sign']);
  return { public_key: toBase64Url(await crypto.subtle.exportKey('raw', pair.publicKey)), private_key: await crypto.subtle.exportKey('jwk', pair.privateKey) };
}

/** Chữ ký chứng minh thông báo do website này gửi; dùng lại cho mọi máy cùng một dịch vụ trong một lần chạy. */
export function signer({ public_key: publicKey, private_key: jwk }, now = Date.now()) {
  const made = new Map();
  const make = async (audience) => {
    const key = await crypto.subtle.importKey('jwk', jwk, ECDSA, false, ['sign']);
    const text = [{ typ: 'JWT', alg: 'ES256' }, { aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: CONTACT }].map((part) => toBase64Url(encoder.encode(JSON.stringify(part)))).join('.');
    return `vapid t=${text}.${toBase64Url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(text)))}, k=${publicKey}`;
  };
  return (endpoint) => { const { origin } = new URL(endpoint); if (!made.has(origin)) made.set(origin, make(origin)); return made.get(origin); };
}

const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export function createHandler({ query, send = fetch, batch = 50, maxMillis = 40_000 }) {
  const one = async (sql, args) => { const text = (await query(sql, args))[0]?.value; return text ? JSON.parse(text) : null; };

  /** Gửi tới máy dùng gần nhất; địa chỉ đã hỏng thì thử máy kế tiếp. Mỗi em chỉ nhận trên một máy. */
  async function deliver(id, sign) {
    const message = await one('select private.push_message($1)::text as value', [id]);
    if (!message) return 'skipped';
    const { devices, ...content } = message;
    const gone = [];
    let isSent = false;
    for (const device of devices) {
      try {
        const response = await send(device.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), body: await encrypt(JSON.stringify(content), device),
          headers: { 'content-type': 'application/octet-stream', 'content-encoding': 'aes128gcm', ttl: '3600', urgency: 'normal', authorization: await sign(device.endpoint) } });
        await response.body?.cancel();
        if (response.ok) { isSent = true; break; }
        if (response.status !== 404 && response.status !== 410) { console.error('Dịch vụ thông báo từ chối:', response.status); break; }
        gone.push(device.endpoint);
      } catch (error) { console.error('Không gửi được:', error.name); break; } // có thể đã tới nơi, nên không gửi lại máy khác
    }
    await query('select private.push_done($1, $2, $3::text::text[])', [id, isSent, `{${gone.map((item) => JSON.stringify(item)).join(',')}}`]);
    return isSent ? 'sent' : 'failed';
  }

  return async (request) => {
    if (request.method !== 'POST') return json(405, { loi: 'Chỉ nhận POST' });
    try {
      let keys = await one('select private.push_check($1)::text as value', [request.headers.get('x-ma-nhac') ?? '']);
      if (!keys) return json(401, { loi: 'Mã không đúng' });
      if (!keys.public_key) {
        const fresh = await createKeys();
        keys = await one('select private.push_save_keys($1, $2::text::jsonb)::text as value', [fresh.public_key, JSON.stringify(fresh.private_key)]);
      }
      const sign = signer(keys);
      const count = { sent: 0, skipped: 0, failed: 0 };
      const stopAt = Date.now() + maxMillis;
      for (;;) {
        const ids = await one('select private.push_claim($1)::text as value', [batch]);
        const queue = ids.values();
        await Promise.all(Array.from({ length: 4 }, async () => { for (const id of queue) count[await deliver(id, sign)] += 1; }));
        if (ids.length < batch || Date.now() > stopAt) break;
      }
      await query('select private.push_ran($1)', [JSON.stringify(count)]);
      return json(200, count);
    } catch (error) {
      console.error('Lỗi khi gửi nhắc học:', error.message);
      return json(500, { loi: 'Máy chủ gặp lỗi' });
    }
  };
}
