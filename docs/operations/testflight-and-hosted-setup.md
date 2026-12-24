# Hosted Supabase, Mux & iOS TestFlight Setup Runbook

Operator checklist for bringing Storytime’s hosted Supabase project (`rpnvfmdaceodbcvysdra`), Mux long-video streaming, Cloudflare Pages web app (`family-story-app.pages.dev`), Universal Links (`story.peaces.lol`), and iOS TestFlight build online end-to-end.

> **Safety reminder:** Keep `apps/app/eas.json` `build.production.env.FAMILY_STORY_HOSTED_GATE: "closed"` until all release/privacy gates in [production-readiness.md](production-readiness.md) are cleared. Never commit secrets or `.env*` files.

---

## 1. Hosted Supabase Migrations & Edge Functions (`rpnvfmdaceodbcvysdra`)

Run from the repository root with the Supabase CLI linked to `rpnvfmdaceodbcvysdra`:

### 1a. Verify and apply migrations (`0001`–`0026`)

```bash
supabase migration list
supabase db push --dry-run
# Review the dry-run output carefully; never reset a hosted database.
supabase db push
```

Confirm these key migrations are present:
- `0013_mux_finalization.sql`, `0019_mux_story_selection.sql`, `0020_mux_story_segments.sql` (single- and multi-segment 30-min Mux Stories)
- `0014`–`0017` (Reader invitations, rate limits, creator delete/restore, deletion-list title normalization)
- `0021`–`0023` (Parent Settings, private child photos, shareable invite links)
- `0024`–`0025` (Personal Story Prompt Spark quota + inactive-user cleanup)

### 1b. Configure Supabase Auth (seamless Create Account & Log In)

In **Supabase Dashboard → Authentication**:
1. **Custom SMTP (strongly recommended):** Connect Resend (or SES) under *SMTP Settings*. Supabase’s default mailer rate-limits to ~2 emails/hour, which blocks real magic-link testing.
2. **Email Confirmation:** Require email confirmation so invitation acceptance trusts `email_confirmed_at`.
3. **Redirect URLs** (exact entries, no wildcards):
   - `https://family-story-app.pages.dev/auth/callback`
   - `https://story.peaces.lol/auth/callback`
   - `com.alipeace.familystory://auth/callback`

### 1c. Set Edge Function secrets and deploy all 8 functions

Set secrets privately in the Supabase dashboard or via `supabase secrets set` (never in this repo). See [`supabase/functions/.env.example`](../../supabase/functions/.env.example) for the complete key list:

- **Core:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- **Mux (long videos, \$0 Basic encoding):**
  - Switch your Mux account to **Pay-As-You-Go** (adds \$20/mo free credit + 100k free delivery min/mo, removes the 10-asset Free cap and watermark).
  - Set `MUX_UPLOAD_ENABLED=on`, `MUX_TEST_MODE=off` (required for recordings longer than 10 seconds), `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, `MUX_WEBHOOK_SIGNING_SECRET`, `MUX_SIGNING_KEY_ID`, `MUX_SIGNING_PRIVATE_KEY`, `MUX_UPLOAD_ALLOWED_PROJECT_REFS=rpnvfmdaceodbcvysdra`, and `MUX_UPLOAD_ALLOWED_ORIGIN=https://family-story-app.pages.dev`.
  - Jake accepted real Mux mode for TestFlight on 2026-12-07 (`MUX_TEST_MODE=off`) while A-05/A-08 are open, so production stays gated.
  - Register the Mux webhook pointing to `https://rpnvfmdaceodbcvysdra.supabase.co/functions/v1/mux-webhook` for `video.asset.ready`, `video.asset.errored`, and `video.upload.errored`.
- **Reader Invitations:** `READER_INVITATION_REDIRECT_URL=https://story.peaces.lol/auth/callback`, `READER_INVITATION_ALLOWED_ORIGIN=https://story.peaces.lol,https://family-story-app.pages.dev`, `READER_INVITATION_TOKEN_ENCRYPTION_KEY`, `READER_INVITATION_RECIPIENT_HMAC_KEY` (`openssl rand -hex 32`), `READER_INVITATION_ALLOWED_PROJECT_REFS=rpnvfmdaceodbcvysdra`. Shareable invite links work without Resend; email invitations also require `READER_INVITATION_RESEND_API_KEY`, `READER_INVITATION_EMAIL_FROM`, and `READER_INVITATION_RECIPIENT_ALLOWLIST`.
- **Cleanup Cron:** `STORY_CLEANUP_CRON_SECRET` + 15-minute `pg_cron` schedule calling `story-cleanup`, plus `purge_closed_reader_invitations` (see migration `0015`).
- **Optional Prompt Spark (Gemini):** `STORY_PROMPTS_ENABLED=on`, `GEMINI_PAID_TIER=true`, `GEMINI_API_KEY`, `STORY_PROMPTS_ALLOWED_ORIGIN=https://family-story-app.pages.dev`.

Deploy all Edge Functions:

```bash
for fn in \
  mux-upload \
  mux-upload-status \
  mux-webhook \
  mux-playback-token \
  reader-invitations \
  reader-invitation-preview \
  story-cleanup \
  story-prompts; do
  supabase functions deploy "$fn"
done
```

---

## 2. Redeploy Hosted Web App (`family-story-app.pages.dev`)

Run from `apps/app` with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` exported in your shell:

```bash
pnpm run build:web:hosted -- --host family-story-app.pages.dev
# Or with Mux enabled on web:
# pnpm run build:web:hosted -- --host family-story-app.pages.dev --mux on
npx wrangler pages deploy web-build --project-name family-story-app
```

Smoke-test on `https://family-story-app.pages.dev`:
1. **Create an Account** → enter email → click magic link → **A little about you** (`ProfileSetupCard`) → **Who is this Bookshelf for?** → **Open {Child}’s Bookshelf**.
2. Open **Settings** (gear icon) → verify child editing and **Your profile** editing.
3. Open **Invite Someone to Read** → invite a second test inbox → accept in an incognito window → confirm `"You’re ready to read to {Child}! ❤️"`.

---

## 3. Finish iOS Universal Links & TestFlight

1. **Apple Team ID (`T2TFJL5T26`), App Store Connect App ID (`6844109229`), and AASA are committed:**
   - `web/links/.well-known/apple-app-site-association` is configured for `T2TFJL5T26.com.alipeace.familystory` (`/auth/callback` only) and `web/links/_headers` serves it as `application/json`.
   - `apps/app/eas.json` has `submit.testflight.ios.appleTeamId: "T2TFJL5T26"` and `ascAppId: "6844109229"`.
2. **Deploy `web/links/` to Cloudflare Pages (`story.peaces.lol`):**
   ```bash
   cd web/links
   wrangler pages deploy . --project-name family-story-links --branch main
   ```
   - If Cloudflare previously cached a stale response for `/.well-known/apple-app-site-association`, purge that URL in the `peaces.lol` zone cache and verify `https://story.peaces.lol/.well-known/apple-app-site-association` returns `200 OK` with `application/json`.
3. **Ensure EAS `preview` env vars & Supabase Mux secrets are set:**
   - Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in EAS `preview` environment (`pnpm dlx eas-cli env:create --environment preview ...`).
   - `EXPO_PUBLIC_MUX_UPLOAD` is set to `"on"` in `build.testflight` (while `build.production.env.FAMILY_STORY_HOSTED_GATE` stays `"closed"`). Make sure your Mux Pay-As-You-Go secrets and `MUX_TEST_MODE=off` are deployed on Supabase (`rpnvfmdaceodbcvysdra`) before recording multi-minute TestFlight Stories.
   - Jake accepted real Mux mode for TestFlight on 2026-12-07 (`MUX_TEST_MODE=off`) while A-05/A-08 are open, so production stays gated.
4. **Build and submit to TestFlight:**
   ```bash
   cd apps/app
   pnpm dlx eas-cli login
   pnpm dlx eas-cli build --profile testflight --platform ios
   pnpm dlx eas-cli submit --profile testflight --platform ios --latest
   ```
5. **Physical iPhone verification:**
   - Install from TestFlight, sign in via magic link (verify Universal Link opens the app directly), record a multi-minute Story with a pause/resume, publish to a Bookshelf, and confirm playback + sequential segments + backup exclusion.
