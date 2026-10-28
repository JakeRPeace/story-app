import { sendInvitationEmail } from './email-sender.ts';

function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}

const config = { apiKey: 'synthetic-resend-api-key', from: 'Synthetic Reader <readers@example.com>' };
const email = {
  to: 'synthetic-reader@example.com',
  subject: 'Synthetic invitation',
  html: '<p>Synthetic invitation</p>',
  text: 'Synthetic invitation',
  idempotencyKey: 'reader-invitation/00000000-0000-4000-8000-000000000777/1000',
};

Deno.test('Invitation email sender supplies the same idempotency key for retries of one batch', async () => {
  const keys: Array<string | null> = [];
  const fetcher: typeof fetch = async (_input, init = {}) => {
    keys.push(new Headers(init.headers).get('Idempotency-Key'));
    return new Response('{}', { status: 200 });
  };

  assert(await sendInvitationEmail(email, config, fetcher) === 'sent');
  assert(await sendInvitationEmail(email, config, fetcher) === 'sent');
  assert(keys[0] !== null);
  assert(keys[0] === keys[1], 'A retry of the same batch must reuse the provider idempotency key');
  assert(keys[0] === 'reader-invitation/00000000-0000-4000-8000-000000000777/1000');
});

Deno.test('Invitation email sender distinguishes a newly staged attempt by its idempotency key', async () => {
  const keys: Array<string | null> = [];
  const fetcher: typeof fetch = async (_input, init = {}) => {
    keys.push(new Headers(init.headers).get('Idempotency-Key'));
    return new Response('{}', { status: 200 });
  };

  await sendInvitationEmail(email, config, fetcher);
  await sendInvitationEmail({
    ...email,
    idempotencyKey: 'reader-invitation/00000000-0000-4000-8000-000000000777/1061',
  }, config, fetcher);
  assert(keys[0] !== null && keys[1] !== null && keys[0] !== keys[1]);
  assert(keys.every((key) => /^reader-invitation\/[^/]+\/\d+$/.test(key ?? '')));
});

Deno.test('Invitation email sender treats provider 429 as a definite non-delivery', async () => {
  const fetcher: typeof fetch = async () => new Response('{}', { status: 429 });
  assert(await sendInvitationEmail(email, config, fetcher) === 'not_sent');
});

Deno.test('Invitation email sender treats Resend 409 as uncertain', async () => {
  let observedStatus = 0;
  const fetcher: typeof fetch = async () => new Response('{}', { status: 409 });
  const result = await sendInvitationEmail(email, config, fetcher, (status) => { observedStatus = status; });
  assert(result === 'uncertain');
  assert(observedStatus === 409);
});

Deno.test('Invitation email sender treats only definite provider 4xx responses as non-delivery', async () => {
  const cases = [
    [202, 'sent'],
    [400, 'not_sent'],
    [401, 'not_sent'],
    [403, 'not_sent'],
    [408, 'uncertain'],
    [409, 'uncertain'],
    [422, 'not_sent'],
    [429, 'not_sent'],
    [500, 'uncertain'],
    [503, 'uncertain'],
    [302, 'uncertain'],
  ] as const;
  for (const [status, expected] of cases) {
    const fetcher: typeof fetch = async () => new Response('{}', { status });
    assert(await sendInvitationEmail(email, config, fetcher) === expected);
  }
  const networkFailure: typeof fetch = async () => { throw new Error('Synthetic network failure'); };
  assert(await sendInvitationEmail(email, config, networkFailure) === 'uncertain');
  const aborted: typeof fetch = async () => { throw new DOMException('Synthetic request timeout', 'AbortError'); };
  assert(await sendInvitationEmail(email, config, aborted) === 'uncertain');
});
