import { createReaderInvitationPreviewHandler } from './handler.ts';

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('Expected ' + JSON.stringify(expected) + ', received ' + JSON.stringify(actual));
  }
}

const token = 'ab'.repeat(32);
const env = {
  SUPABASE_URL: 'https://synthetic.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key',
};

Deno.test('A live link token can preview the inviter and child without putting the token in a URL', async () => {
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/rest/v1/rpc/preview_reader_invitation') {
      const args = JSON.parse(String(init?.body));
      if (typeof args.target_token_hash !== 'string' || args.target_token_hash.length !== 64) {
        return Response.json({ message: 'bad hash' }, { status: 400 });
      }
      return Response.json([{
        delivery_mode: 'link',
        inviter_display_name: 'Synthetic Parent',
        child_name: 'Synthetic Child',
        child_avatar_key: 'leaf',
        child_photo_path: '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.jpg',
      }]);
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/child-photos/')) {
      return Response.json({ signedURL: '/storage/v1/object/sign/child-photos/synthetic?token=short' });
    }
    throw new Error('Unexpected ' + url.pathname);
  };
  const response = await createReaderInvitationPreviewHandler(env, fetcher)(new Request('https://edge.example.test/preview', {
    method: 'POST',
    body: JSON.stringify({ token }),
  }));
  const body = await response.json();
  assertEquals(body.valid, true);
  assertEquals(body.inviterName, 'Synthetic Parent');
  assertEquals(body.childName, 'Synthetic Child');
  assertEquals(String(body.childPhotoUrl).includes(token), false);
});

Deno.test('An email invitation and a bad token preview nothing about the child', async () => {
  const fetcher: typeof fetch = async () => Response.json([{
    delivery_mode: 'email',
    inviter_display_name: 'Synthetic Parent',
    child_name: null,
  }]);
  const emailResponse = await createReaderInvitationPreviewHandler(env, fetcher)(new Request('https://edge.example.test/preview', {
    method: 'POST',
    body: JSON.stringify({ token }),
  }));
  assertEquals(await emailResponse.json(), { valid: false });
  const invalid = await createReaderInvitationPreviewHandler(env, fetcher)(new Request('https://edge.example.test/preview', {
    method: 'POST',
    body: JSON.stringify({ token: 'nope' }),
  }));
  assertEquals(await invalid.json(), { valid: false });
});
