import { createMuxWebhookHandler } from './handler.ts';

Deno.serve(createMuxWebhookHandler({
  MUX_WEBHOOK_SIGNING_SECRET: Deno.env.get('MUX_WEBHOOK_SIGNING_SECRET'),
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
}));
