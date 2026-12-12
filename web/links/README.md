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

## Returning from email

The installed app normally handles its verified HTTPS callback. When the browser handles the link instead, the Pages Function serves a dedicated sign-in response for authentication queries. The page clears the address, makes no API requests and only hands a single PKCE code back to the app after a tap. The verifier stays on the requesting device. Mixed parameters, expired links and bearer credentials such as raw verification hashes show recovery instructions. Never forward them to a custom scheme. Use the Supabase PKCE flow for this host. The hosted web app uses its own callback origin.

For reader links, the browser retains the invitation fragment through a temporary redirect to the static page. The page clears the address and posts the token to the same-origin preview function. Set `READER_INVITATION_PREVIEW_URL` to the deployed reader-invitation-preview function. Only validity is displayed. An unavailable preview does not prevent opening a well-formed link in the app. The Download button requires a real Apple listing in `FAMILY_STORY_APP_STORE_URL`.

Test sign-in, invalid links, and the invitation control with `apps/app/e2e/email-return.spec.js`. Pages must deploy the Functions as well as the static files. An app OTA alone cannot change this host.

`.well-known/apple-app-site-association` configures iOS Universal Links for
Team ID `T2TFJL5T26` (`T2TFJL5T26.com.alipeace.familystory`) on `/auth/callback`
only, and `_headers` serves it as `application/json`.

`404.html` makes unknown paths return a real 404 instead of Pages' SPA fallback to index.html.
