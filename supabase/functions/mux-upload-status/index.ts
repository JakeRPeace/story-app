import { createMuxUploadStatusHandler } from './handler.ts';

Deno.serve(createMuxUploadStatusHandler({
  MUX_UPLOAD_ALLOWED_ORIGIN: Deno.env.get('MUX_UPLOAD_ALLOWED_ORIGIN'),
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_PUBLISHABLE_KEY: Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
}));
