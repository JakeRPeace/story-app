export type InvitationEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
};

export type InvitationEmailConfig = {
  apiKey?: string;
  from?: string;
};

export type InvitationEmailResult = 'sent' | 'not_sent' | 'uncertain';

export async function sendInvitationEmail(
  input: InvitationEmailInput,
  config: InvitationEmailConfig,
  fetcher: typeof fetch,
): Promise<InvitationEmailResult> {
  if (!config.apiKey || !config.from) return 'not_sent';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({
        from: config.from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
      signal: controller.signal,
    });
    if (response.ok) return 'sent';
    if (response.status === 408 || response.status >= 500) return 'uncertain';
    return 'not_sent';
  } catch {
    return 'uncertain';
  } finally {
    clearTimeout(timeout);
  }
}
