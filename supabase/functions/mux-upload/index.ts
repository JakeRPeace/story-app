import { createMuxUploadHandler } from './handler.ts';

// All Mux API/signing credentials are read only in this server runtime.
Deno.serve(createMuxUploadHandler({
  MUX_TOKEN_ID: Deno.env.get('MUX_TOKEN_ID'),
  MUX_TOKEN_SECRET: Deno.env.get('MUX_TOKEN_SECRET'),
  MUX_SIGNING_KEY_ID: Deno.env.get('MUX_SIGNING_KEY_ID'),
  MUX_SIGNING_PRIVATE_KEY: Deno.env.get('MUX_SIGNING_PRIVATE_KEY'),
  MUX_UPLOAD_ENABLED: Deno.env.get('MUX_UPLOAD_ENABLED'),
  MUX_UPLOAD_ALLOWED_ORIGIN: Deno.env.get('MUX_UPLOAD_ALLOWED_ORIGIN'),
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_PUBLISHABLE_KEY: Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
}));
