import { createMuxPlaybackTokenHandler } from './handler.ts';

Deno.serve(createMuxPlaybackTokenHandler({
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_PUBLISHABLE_KEY: Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  MUX_SIGNING_KEY_ID: Deno.env.get('MUX_SIGNING_KEY_ID'),
  MUX_SIGNING_PRIVATE_KEY: Deno.env.get('MUX_SIGNING_PRIVATE_KEY'),
}));
