# Family Story association links

Deploy this directory to the Cloudflare Pages project with:

```sh
wrangler pages deploy web/links --project-name family-story-links --branch main
```

Wrangler reads the account ID from the `CLOUDFLARE_ACCOUNT_ID` environment
variable.

`auth/callback/index.html` is a friendly browser fallback for a phone without
the app installed. It does not exchange or display authentication values; the
app's callback route handles sign-in when the link opens the app. The callback
fallback redirect removes query parameters before opening the static page.

Do not include or deploy `apple-app-site-association` until a real Apple Team ID
exists. Then add `.well-known/apple-app-site-association` with an applinks
component for `/auth/callback` only, and add its `Content-Type` entry to
`_headers`.

`404.html` makes unknown paths (including the deferred AASA path) return a real 404 instead of Pages' SPA fallback to index.html.
