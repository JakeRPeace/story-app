# Family Story association links

Deploy this directory to the Cloudflare Pages project with:

```sh
wrangler pages deploy web/links --project-name family-story-links --branch main
```

Wrangler reads the account ID from the `CLOUDFLARE_ACCOUNT_ID` environment
variable.

Do not include or deploy `apple-app-site-association` until a real Apple Team ID
exists. Then add `.well-known/apple-app-site-association` with an applinks
component for `/auth/callback` only, and add its `Content-Type` entry to
`_headers`.
