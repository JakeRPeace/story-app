import { createStoryCleanupHandler } from './handler.ts';

Deno.serve(createStoryCleanupHandler({
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  MUX_UPLOAD_ENABLED: Deno.env.get('MUX_UPLOAD_ENABLED'),
  MUX_TOKEN_ID: Deno.env.get('MUX_TOKEN_ID'),
  MUX_TOKEN_SECRET: Deno.env.get('MUX_TOKEN_SECRET'),
  STORY_CLEANUP_CRON_SECRET: Deno.env.get('STORY_CLEANUP_CRON_SECRET'),
}));
