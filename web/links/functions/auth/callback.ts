/** Redirect to the static install/open fallback without forwarding auth values. */
export async function onRequest({ request, next }: {
  request: Request;
  next: () => Promise<Response>;
}): Promise<Response> {
  const requestUrl = new URL(request.url);
  if (requestUrl.pathname.endsWith('/') && requestUrl.search === '') return next();

  const target = new URL(request.url);
  target.pathname = '/auth/callback/';
  target.search = '';
  target.hash = '';
  return Response.redirect(target.toString(), 308);
}
