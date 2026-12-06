# Family Story association links

Deploy this directory to the Cloudflare Pages project with:

```sh
cd web/links
wrangler pages deploy . --project-name family-story-links --branch main
```

Run wrangler with `web/links` as the working directory so Pages Functions under
`functions/` are compiled and uploaded. Deploying `web/links` from the repo root
uploads static assets only.

Wrangler reads the account ID from the `CLOUDFLARE_ACCOUNT_ID` environment
variable.

`auth/callback/index.html` is a friendly browser fallback for a phone without
the app installed. It reads an invitation token from the URL fragment, posts
that token to `/api/invite-preview`, and never puts the token, child name, or
photo in the query string. The page shows who invited the person and how to
open the app or Expo Go. The Download button stays hidden until
`FAMILY_STORY_APP_STORE_URL` is a real `https://apps.apple.com/.../idNNNNNN`
listing; the placeholder `https://apps.apple.com/app/family-story` is ignored.
`/auth/callback*` and `/api/invite-preview` send `Referrer-Policy: no-referrer`
and `Cache-Control: no-store`. A child name or photo appears only when the
preview says the link is valid. The callback fallback redirect removes query
parameters before opening the static page. Set `READER_INVITATION_PREVIEW_URL`
on the Pages project to the deployed `reader-invitation-preview` function;
without it the page stays generic.

Do not include or deploy `apple-app-site-association` until a real Apple Team ID
exists. Then add `.well-known/apple-app-site-association` with an applinks
component for `/auth/callback` only, and add its `Content-Type` entry to
`_headers`.

`404.html` makes unknown paths (including the deferred AASA path) return a real 404 instead of Pages' SPA fallback to index.html.
