const textEncoder = new TextEncoder();

export function normalizeRecipientKey(address: string): string {
  const normalized = address.trim().toLowerCase();
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0 || atIndex !== normalized.lastIndexOf('@') || atIndex === normalized.length - 1) {
    throw new Error('Invitation recipient is unavailable');
  }

  let localPart = normalized.slice(0, atIndex).split('+', 1)[0];
  let domainPart = normalized.slice(atIndex + 1);
  if (domainPart === 'gmail.com' || domainPart === 'googlemail.com') {
    localPart = localPart.replace(/\./g, '');
    domainPart = 'gmail.com';
  }
  return `${localPart}@${domainPart}`;
}

export function isValidRecipientHmacKey(secret?: string): boolean {
  return !!secret && decodeRecipientHmacKey(secret) !== null;
}

export async function computeRecipientKeyHmac(address: string, secret: string): Promise<string> {
  const rawKey = decodeRecipientHmacKey(secret);
  if (!rawKey) throw new Error('Invitation recipient HMAC key must encode at least 32 bytes');
  const key = await crypto.subtle.importKey(
    'raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, textEncoder.encode(normalizeRecipientKey(address)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function decodeRecipientHmacKey(secret: string): Uint8Array<ArrayBuffer> | null {
  if (/^[0-9a-f]{64}$/i.test(secret)) {
    return fromHex(secret);
  }
  let binary: string;
  try {
    binary = atob(secret);
  } catch {
    return null;
  }
  if (binary.length < 32) return null;
  const raw = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) raw[index] = binary.charCodeAt(index);
  return raw;
}

function fromHex(value: string): Uint8Array<ArrayBuffer> {
  const raw = new Uint8Array(new ArrayBuffer(value.length / 2));
  for (let index = 0; index < raw.length; index += 1) {
    raw[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return raw;
}
