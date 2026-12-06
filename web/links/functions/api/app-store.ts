interface StoreEnv {
  FAMILY_STORY_APP_STORE_URL?: string;
}

/** A real App Store listing. The placeholder path stays hidden. */
export function configuredAppStoreUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'apps.apple.com') return undefined;
  if (url.username || url.password || url.search || url.hash) return undefined;
  const path = url.pathname.replace(/\/$/, '');
  if (path === '/app/family-story' || !/\/id\d{6,}$/.test(path)) return undefined;
  return `https://apps.apple.com${path}`;
}

/** Hide the landing-page download button until this env names a real listing. */
export async function onRequestGet({ env }: { env: StoreEnv }): Promise<Response> {
  const headers = {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
  };
  const url = configuredAppStoreUrl(env.FAMILY_STORY_APP_STORE_URL);
  return new Response(JSON.stringify(url ? { url } : {}), { status: 200, headers });
}
