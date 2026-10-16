/** Redirect to the static install/open fallback without forwarding auth values. */
export function onRequest({ request }: { request: Request }): Response {
  const target = new URL('/auth/callback/', request.url);
  target.search = '';
  target.hash = '';
  return Response.redirect(target.toString(), 308);
}
