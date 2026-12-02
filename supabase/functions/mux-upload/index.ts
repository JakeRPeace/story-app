import { createMuxUploadHandler } from './handler.ts';

// API credentials and the reservation-write key stay in this server runtime.
Deno.serve(createMuxUploadHandler({
  MUX_TOKEN_ID: Deno.env.get('MUX_TOKEN_ID'),
  MUX_TOKEN_SECRET: Deno.env.get('MUX_TOKEN_SECRET'),
  MUX_UPLOAD_ALLOWED_PROJECT_REFS: Deno.env.get('MUX_UPLOAD_ALLOWED_PROJECT_REFS'),
  MUX_TEST_MODE: Deno.env.get('MUX_TEST_MODE'),
  MUX_UPLOAD_ENABLED: Deno.env.get('MUX_UPLOAD_ENABLED'),
  MUX_UPLOAD_ALLOWED_ORIGIN: Deno.env.get('MUX_UPLOAD_ALLOWED_ORIGIN'),
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  SUPABASE_PUBLISHABLE_KEY: Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
}));
