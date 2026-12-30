/**
 * Sao lưu mỗi đêm: Apps Script trong tài khoản Google của thầy gọi hàm này để lấy từng phần đã nén và mã hóa.
 * Chỉ đọc. Mã truy cập nằm trong header x-ma-truy-cap, không nằm trong địa chỉ. Nhật ký chỉ ghi tên việc và lỗi, không ghi mã hay dữ liệu.
 *
 * Tách khỏi index.ts để kiểm thử được bằng Node: query(sql, tham số) trả về mảng dòng, readImage(bucket, tên) trả về Uint8Array.
 */
const encoder = new TextEncoder();
/** Tối đa mỗi đêm bao nhiêu byte ảnh. Lần đầu chép hết khoảng 440 MB trong khoảng 22 đêm. */
export const MEDIA_PER_NIGHT = 20_000_000;

const hex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
export const sha256 = async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes));
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export function concat(...pieces) {
  const all = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let at = 0;
  for (const piece of pieces) { all.set(piece, at); at += piece.length; }
  return all;
}

const gzip = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());

/**
 * Tệp mã hóa: "OTSL1", 2 byte độ dài khóa đã bọc, khóa AES bọc bằng RSA-OAEP, 12 byte IV, nội dung AES-256-GCM.
 * label (khóa, loại, số thứ tự) được xác thực cùng nội dung nên không tráo được phần này thành phần khác.
 */
export async function seal(bytes, publicKey, label) {
  const wrapper = await crypto.subtle.importKey('spki', fromBase64(publicKey), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, wrapper, raw));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(label) }, key, bytes));
  return concat(encoder.encode('OTSL1'), new Uint8Array([wrapped.length >> 8, wrapped.length & 255]), wrapped, iv, body);
}

const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const file = async (bytes, mark, headers) => new Response(bytes, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'x-ma-bam': mark, ...headers } });
const whole = (value) => Number.isSafeInteger(value) && value >= 0;

export function createHandler({ query, readImage, mediaPerNight = MEDIA_PER_NIGHT }) {
  const one = async (sql, args) => (await query(sql, args))[0]?.value ?? null;

  const actions = {
    async 'bat-dau'(key, { ca_bo: isFull = false }) {
      return json(200, JSON.parse(await one('select private.backup_begin($1, $2)::text as value', [key.mark, isFull === true])));
    },
    async phan(key, { ban: run, phan: part }) {
      if (!whole(run) || !whole(part)) return json(400, { loi: 'Thiếu số phần' });
      const text = await one('select private.backup_part($1, $2, $3)::text as value', [key.mark, run, part]);
      if (!text) return json(404, { loi: 'Không có phần này' });
      const sealed = await seal(await gzip(encoder.encode(text)), key.public_key, `${key.mark}/phan/${run}/${part}`);
      const mark = await sha256(sealed);
      await one('select private.backup_sent($1, $2, $3, $4)::text as value', [run, part, mark, sealed.length]);
      return file(sealed, mark, {});
    },
    async anh(key, { ban: run }) {
      if (!whole(run)) return json(400, { loi: 'Thiếu số bản' });
      const text = await one('select private.backup_next_pack($1, $2, $3)::text as value', [key.mark, run, mediaPerNight]);
      if (!text) return new Response(null, { status: 204 });
      const { pack, items } = JSON.parse(text);
      const images = new Array(items.length);
      const queue = items.entries();
      await Promise.all(Array.from({ length: 12 }, async () => {
        for (const [index, item] of queue) {
          const bytes = await readImage(item.bucket, item.name);
          if (bytes.length !== item.size) throw new Error('Ảnh tải về thiếu');
          images[index] = bytes;
        }
      }));
      const head = encoder.encode(JSON.stringify(items));
      const length = new Uint8Array(4);
      new DataView(length.buffer).setUint32(0, head.length);
      const sealed = await seal(concat(length, head, ...images), key.public_key, `${key.mark}/anh/${pack}`);
      const mark = await sha256(sealed);
      await one('select private.backup_pack_sent($1, $2, $3)::text as value', [pack, mark, sealed.length]);
      return file(sealed, mark, { 'x-goi': String(pack) });
    },
    async 'anh-xong'(key, { goi: pack, ma_bam: mark }) {
      if (!whole(pack)) return json(400, { loi: 'Thiếu số gói' });
      return (await one('select private.backup_pack_saved($1, $2, $3) as value', [key.mark, pack, String(mark)])) ? json(200, {}) : json(409, { loi: 'Mã băm của gói ảnh không khớp' });
    },
    async 'mat-goi'(key, { goi: packs }) {
      if (!Array.isArray(packs) || packs.length > 5000 || !packs.every(whole)) return json(400, { loi: 'Danh sách gói không hợp lệ' });
      return json(200, { bo: await one('select private.backup_packs_lost($1, $2::text::jsonb) as value', [key.mark, JSON.stringify(packs)]) });
    },
    async 'muc-luc'(key, { ban: run }) {
      if (!whole(run)) return json(400, { loi: 'Thiếu số bản' });
      const text = await one('select private.backup_index($1, $2)::text as value', [key.mark, run]);
      return text ? new Response(text, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } }) : json(409, { loi: 'Chưa lấy đủ các phần' });
    },
    async xong(key, { ban: run, phan: parts }) {
      if (!whole(run) || parts === null || typeof parts !== 'object') return json(400, { loi: 'Thiếu mã băm' });
      return (await one('select private.backup_finish($1, $2, $3::text::jsonb) as value', [key.mark, run, JSON.stringify(parts)])) ? json(200, {}) : json(409, { loi: 'Mã băm các phần không khớp' });
    },
    async loi(key, { ban: run, noi_dung: message, dung: stop = false }) {
      if (!whole(run)) return json(400, { loi: 'Thiếu số bản' });
      await one('select private.backup_fail($1, $2, $3, $4)::text as value', [key.mark, run, String(message).slice(0, 300), stop === true]);
      return json(200, {});
    },
  };

  return async function handle(request) {
    if (request.method !== 'POST') return json(405, { loi: 'Chỉ nhận POST' });
    const code = request.headers.get('x-ma-truy-cap') ?? '';
    const address = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? '';
    let action = '';
    try {
      const network = (await sha256(encoder.encode(`sao-luu/${new Date().toISOString().slice(0, 10)}/${address}`))).slice(0, 32);
      const key = JSON.parse(await one('select private.backup_check($1, $2)::text as value', [await sha256(encoder.encode(code)), network]));
      if (key.state === 'blocked') return json(429, { loi: 'Sai mã nhiều lần, thử lại sau 15 phút' });
      if (key.state !== 'ok') return json(401, { loi: 'Mã truy cập không đúng' });
      const text = await request.text();
      if (text.length > 60_000) return json(413, { loi: 'Yêu cầu quá dài' });
      let body;
      try { body = JSON.parse(text); } catch { return json(400, { loi: 'Yêu cầu không đọc được' }); }
      action = String(body?.viec);
      if (!Object.hasOwn(actions, action)) return json(400, { loi: 'Không có việc này' });
      return await actions[action](key, body);
    } catch (error) {
      console.error(`sao-luu ${action}: ${error?.message ?? 'lỗi lạ'}`);
      return json(500, { loi: 'Máy chủ gặp lỗi' });
    }
  };
}
