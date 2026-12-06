import { createReaderInvitationPreviewHandler } from './handler.ts';

function read(name: string): string | undefined {
  return Deno.env.get(name);
}

Deno.serve(createReaderInvitationPreviewHandler({
  SUPABASE_URL: read('SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: read('SUPABASE_SERVICE_ROLE_KEY'),
}));
