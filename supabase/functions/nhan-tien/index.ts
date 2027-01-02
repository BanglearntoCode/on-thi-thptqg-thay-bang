import postgres from 'npm:postgres@3.4.7';
import { createHandler } from './handler.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 4, prepare: false, idle_timeout: 20, connect_timeout: 10 });

Deno.serve(createHandler({
  query: (text: string, args: unknown[]) => sql.unsafe(text, args as never[]),
  secrets: { live: Deno.env.get('SEPAY_WEBHOOK_SECRET'), test: Deno.env.get('SEPAY_WEBHOOK_SECRET_TEST') },
}));
