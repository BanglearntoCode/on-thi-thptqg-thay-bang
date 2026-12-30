import postgres from 'npm:postgres@3.4.7';
import { createHandler } from './handler.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 2, prepare: false, idle_timeout: 20 });
const url = Deno.env.get('SUPABASE_URL')!;
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

Deno.serve(createHandler({
  query: (text: string, args: unknown[]) => sql.unsafe(text, args as never[]),
  async readImage(bucket: string, name: string) {
    const response = await fetch(`${url}/storage/v1/object/${bucket}/${name.split('/').map(encodeURIComponent).join('/')}`, { headers: { apikey: secret, Authorization: `Bearer ${secret}` } });
    if (!response.ok) throw new Error(`Không đọc được ảnh: ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  },
}));
