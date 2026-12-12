/**
 * Only the requesting app holds the PKCE verifier. A browser that intercepts
 * its HTTPS callback must let the user return the code to that same app.
 * Keep this response independent of the public invitation preview and its APIs.
 */
function signInPage(): Response {
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Sign in to Family Story</title>
<style nonce="${nonce}">
body { margin:0; background:#f3eadb; color:#383b43; font:18px/1.55 Georgia,serif; }
main { max-width:24rem; margin:12vh auto; padding:2rem; text-align:center; }
h1 { font-size:2rem; line-height:1.15; }
button { font:inherit; background:#383b43; color:#fffaf1; border:none; padding:14px 26px; border-radius:2rem; cursor:pointer; }
button:focus-visible { outline:3px solid #83515d; outline-offset:4px; }
</style></head>
<body><main>
<h1>Sign in to Family Story</h1>
<p id="message">This sign-in link is invalid or has expired. Open Family Story and request a new email.</p>
<button type="button" id="open-app" hidden>Open Family Story</button>
<p id="help" hidden>On another device? Request a new link in Family Story on the phone you want to use.</p>
</main>
<script nonce="${nonce}">
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const hasFragment = Boolean(location.hash);
  history.replaceState(null, '', '/auth/callback/');
  // Never forward a bearer token, arbitrary URL, or mixed/duplicate parameters.
  if (!hasFragment && Array.from(params.keys()).length === 1 && code && /^[a-zA-Z0-9_-]{8,256}$/.test(code)) {
    document.getElementById('message').textContent = 'Continue on the phone where you requested this email.';
    document.getElementById('help').hidden = false;
    const open = document.getElementById('open-app');
    open.hidden = false;
    open.addEventListener('click', () => {
      location.href = 'com.alipeace.familystory:///auth/callback?code=' + encodeURIComponent(code);
    });
  }
</script></body></html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'`,
    },
  });
}

export async function onRequest({ request, next }: {
  request: Request;
  next: () => Promise<Response>;
}): Promise<Response> {
  const url = new URL(request.url);
  if (['code', 'token_hash', 'type', 'error', 'error_code', 'error_description', 'access_token', 'refresh_token']
    .some(key => url.searchParams.has(key))) return signInPage();

  if (url.pathname.endsWith('/') && !url.search) return next();
  // A browser retains the invitation fragment across this redirect. Never
  // propagate query tokens or cache a permanent redirect for the callback.
  return new Response(null, {
    status: 302,
    headers: { Location: '/auth/callback/', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}
