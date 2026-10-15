# Backend pricing comparison: family video-story app
_Researched 2026-10-14 from vendor pricing pages. All figures are list/pay-as-you-go prices in USD. **[E]** means an estimate or an assumption I made, not a published figure._
_Volume estimates recalculated 2026-10-15 using the app's requested 10 Mbps capture bitrate as a conservative 75 MB/min planning rate; device and encoded delivery rates still require measurement._

## Assumptions (applied to all options)
- 720p on-demand video, H.264 HLS. Each video is 5 min. No live streaming, DRM, MP4 downloads, or AI features.
- **[E] Bitrate for egress/storage math (only needed for the GB-billed options):** use 10 Mbps as a conservative delivered/stored planning rate, or about 75 MB per minute. This matches the app's requested capture rate; encoded renditions may differ and must be measured before relying on these costs.
  - Pilot: 500 min watched ≈ **37.5 GB** egress. 250 min stored ≈ **18.75 GB**.
  - Launch: 100,000 min watched ≈ **7.5 TB** egress. 50,000 min stored ≈ **3.75 TB**.
- **[E] Launch upload rate:** 1,000 new videos/month (5,000 min). The 10,000-video library already exists. Encoding is free on Mux (basic quality) and on Cloudflare Stream, but it costs money on AWS MediaConvert.
- Auth: email magic link / passwordless. Pilot ≈ 10–20 MAU. Launch = 2,000 MAU.
- Region: US (us-east-1 or similar).

## Summary
| Option | A) Pilot $/mo | B) Launch $/mo | Key notes |
|---|---|---|---|
| 1. Supabase + Mux | **$0** (Supabase Free; Mux usage ~$0.60, covered by the $20 PAYG credit) or **$25** on Supabase Pro | **≈ $125** (Supabase Pro $25 + Mux storage $120 − $20 credit; delivery $0) | Mux Free plan caps you at 10 assets, so the 50-video pilot needs PAYG (add a card). 100k delivery min/mo free on every plan, but launch sits right at that line and each extra 10k min (720p) costs $8. Automatic cold storage can cut storage up to 60%. Supabase Free pauses after 1 week of inactivity. |
| 2. Firebase + Cloudflare Stream | **≈ $5.50** (Firebase Spark $0; Stream $5 storage block + $0.50 delivery) | **≈ $350** (Stream storage 50 × $5 = $250 + delivery $100; Firebase ≈ $0) | Stream storage is prepaid in $5 / 1,000-min blocks. Uploads stop when the block runs out. No free delivery tier ($1 / 1,000 min), and buffering counts as delivery. Bandwidth is included. Firebase email-link auth falls within 50k free MAU. |
| 3. Custom AWS | **≈ $1** steady state; **+ ≈ $7.50 one-time** to encode the 50 pilot videos | **≈ $252–266** with 1,000 uploads/mo (**≈ $102–116** with no new uploads); **+ ≈ $1,280 one-time** to encode a 10k-video backlog | Most engineering work. MediaConvert bills per rendition (HD = 2× multiplier). CloudFront flat-rate Pro is $15/mo for 50 TB, which handles egress. S3/RDS rates are estimates (see below). |

## 1. Supabase + Mux
### Supabase (https://supabase.com/pricing)
- **Free, $0:** 50,000 MAU, 500 MB DB, 1 GB file storage, 5 GB egress. Projects pause after 1 week of inactivity. Limit of 2 active projects.
- **Pro, from $25/mo:** 100,000 MAU (then $0.00325/MAU), 8 GB disk, 250 GB egress (then $0.09/GB), 100 GB storage (then $0.0213/GB). Includes $10 compute credit, which covers one Micro instance. Each additional project adds its own compute (e.g. Micro is $10). Spend cap is on by default.
- Custom SMTP is available on all plans. Removing Supabase branding from auth emails requires Pro. **Gotcha:** for production magic links you will want your own SMTP provider (e.g. SES or Resend). That cost is not included here.
- Videos are not stored in Supabase Storage (Mux holds them), so the Supabase quotas only cover metadata.

### Mux (https://www.mux.com/pricing and https://www.mux.com/docs/pricing/video)
- Pay as you go: no platform fee, plus a **$20/mo usage credit**. **100,000 delivery minutes free every month**, on all plans including Free.
- **Free plan:** up to **10 stored assets**, 100k delivery min/mo, and a "Mux" badge in the player. Adding a card removes the badge. Source: https://www.mux.com/blog/free-plan and https://www.mux.com/docs/changelog/video-free-plan
- Basic quality input (encoding) is **free** at all resolutions.
- Storage (basic/plus, up to 720p): $0.0024/min/month for the first 50k min, then $0.00232. Cold storage gives 40% off for assets not played in 30+ days and 60% off for 90+ days. **Basic assets have a 1-month minimum storage charge.**
- Delivery (up to 720p) after the free 100k: $0.0008/min for the first 500k.
- Buffered-but-unwatched segments are billed. Custom contracts start around $3k/mo. Startup program: $500 credit (https://www.mux.com/startups).
- Prepaid options: Launch costs $20/mo and gives $100 of credit. Scale costs $500/mo and gives $1,000 of credit.

**Pilot:** 250 min × $0.0024 = $0.60, and delivery is $0. That is well under the $20 credit. It does exceed the 10-asset Free plan, so the account must be on PAYG. → **Mux $0**
**Launch:** storage 50,000 × $0.0024 = $120. Delivery is 100,000 min, all free. Input is free. Minus the $20 credit = **$100**. **[E]** If buffering pushes delivery to ~120k min, add ~$16. Cold-storage discounts on old stories could cut storage cost significantly. Mux Launch credits ($20 for $100) would lower the bill further: $120 usage − $100 credit + $20 fee ≈ $40.
- **Data residency:** Mux's pricing pages do not mention a US region or data-residency option.

## 2. Firebase + Cloudflare Stream
### Firebase (https://firebase.google.com/pricing)
- **Spark (no-cost)** and **Blaze (pay as you go, Spark quotas included; eligible new accounts may get $300 credit).**
- Auth: no cost up to 50K MAU. Only phone/SMS auth is billed. Email-link sign-in falls under "Other Authentication services" and is free.
- Firestore free: 1 GiB stored, 50K reads/day, 20K writes/day, 10 GiB/mo egress. Both scenarios should stay within these **[E]**.
- Cloud Storage: not needed for video, since Stream stores it. Note that no-cost Cloud Storage quotas apply only to buckets in us-central1, us-west1, and us-east1.
- Cloud Functions (needed for Stream webhooks and signed tokens) are **Blaze only**: 2M invocations/mo free, then $0.40/M. Expect ≈ $0 at these volumes.

### Cloudflare Stream (https://developers.cloudflare.com/stream/pricing/)
- Bills on two dimensions only. **Storage is prepaid at $5/mo per 1,000 minutes. Delivery is $1 per 1,000 minutes.** Ingress and encoding are free, and there are no egress fees.
- **Gotchas:** the minimum spend is effectively $5/mo (one storage block). If storage runs out, uploads and live streams are blocked. Direct Creator / TUS uploads reserve `maxDurationSeconds` of storage until they finish, so set it to about 300–360 s. Preloading and buffering are billed, delivery rounds to 4 s segments, and some mobile HLS players don't cache segments. Multiple renditions do not count as storage. There is **no free delivery tier**.

**Pilot:** 1 storage block $5 + 500 min × $0.001 = $0.50 → **≈ $5.50**
**Launch:** 50 blocks × $5 = $250 + 100,000 × $0.001 = $100 → **≈ $350** (plus Firebase ≈ $0 to a few dollars **[E]**)
- **Data residency:** the Stream pricing page says nothing about it. Cloudflare's Data Localization Suite docs (https://developers.cloudflare.com/data-localization/) describe US regional services and metadata boundaries, but I found no Stream-specific US storage guarantee. R2 does have a `us` jurisdiction. Ask Cloudflare sales if this matters.

## 3. Custom AWS
### Cognito (https://aws.amazon.com/cognito/pricing/)
- Lite and Essentials tiers: **10,000 MAU free per month, permanently** (not limited to 12 months). Essentials (the default) is $0.015/MAU after that. Plus has no free tier and costs $0.020/MAU.
- Passwordless email one-time codes are an **Essentials** feature. Email is sent via SES and billed separately. **Gotcha:** native passwordless uses email OTP codes. A true "click a link" magic link requires custom auth Lambda triggers.
- Pilot and launch (2,000 MAU) → **$0**.

### MediaConvert (https://aws.amazon.com/mediaconvert/pricing/)
- Billed per *normalized output minute*. Basic tier AVC ≤30 fps: SD = 1×, HD (≥720p) = 2×. **Every rendition is billed.** The published example shows US East (Ohio) Basic tier at $0.0075 for the first 100k normalized min, $0.0053 for the next 900k, and $0.0038 after that.
- **[E] Ladder:** 720p + 2 SD renditions = 4× per source minute.
- Pilot: 250 × 4 = 1,000 norm-min → **≈ $7.50 one-time**.
- Launch: 5,000 new min × 4 = 20,000 norm-min → **≈ $150/mo**. A one-time backlog of 50,000 min = 200k norm-min → ≈ $750 + $530 ≈ **$1,280**.

### S3 (https://aws.amazon.com/s3/pricing/)
- No minimum charge. Transfer from S3 to CloudFront is free. The first 100 GB/mo of internet egress is free (aggregated across services). New accounts get up to $200 in Free Tier credits.
- **[E]** The S3 Standard per-GB rate did not render on the fetched page. I used the commonly cited ~$0.023/GB-mo for us-east-1 first 50 TB (verify in the AWS calculator). Pilot 18.75 GB ≈ $0.43. Launch 3.75 TB ≈ $86.

### CloudFront (https://aws.amazon.com/cloudfront/pricing/)
- New **flat-rate plans with no overage charges:** Free $0 (1M requests, 100 GB transfer, 5 GB S3 credit), **Pro $15/mo (10M requests, 50 TB, 50 GB S3 credit)**, Business $200. Pay-as-you-go pricing is still available.
- Pilot: about 37.5 GB and about 5k segment requests → **Free plan $0**.
- Launch: about 7.5 TB and **[E]** ~1–2M HLS requests → exceeds Free, so **Pro $15**.

### Database **[E]** (rates not fetched)
- DynamoDB on-demand at these volumes ≈ $0–5/mo (12-month free-tier eligible). RDS Postgres db.t4g.micro ≈ $12–15/mo plus storage. Verify at https://aws.amazon.com/dynamodb/pricing/ and https://aws.amazon.com/rds/postgresql/pricing/.

**Pilot total:** Cognito $0 + S3 ~$0.43 + CloudFront $0 + DynamoDB ~$0 + SES ~$0 → **≈ $1/mo** + **≈ $7.50 one-time** encoding. (RDS would add ≈ $15.)
**Launch total:** CloudFront $15 + S3 ~$86 + MediaConvert ~$150 + DB $1–15 → **≈ $252–266/mo**. With no new uploads: **≈ $102–116/mo**.
- **Data residency:** you choose the AWS Region, so all data stays in a US region. CloudFront serves from global edges unless you restrict price class or geography.
- **Gotchas:** you build the upload pipeline, job orchestration, signed URLs/cookies, player, and analytics yourself. Watch the MediaConvert 10-second minimum and the per-rendition multipliers. CloudFront flat-rate plans can't be combined with other offers.

## Bottom line
- **Cheapest pilot:** Supabase Free + Mux PAYG ($0), with AWS a close second (~$1 plus encoding).
- **Launch:** Supabase + Mux ≈ $125 (≈ $65 total with Mux Launch credits) beats Firebase + Stream ≈ $350, mainly because of Mux's 100k free delivery minutes and lower per-minute storage. AWS is ≈ $102–266 depending on upload volume at the current conservative bitrate estimate, but it carries the most engineering and ops work.
- The biggest cost lever at launch is **storage minutes** (on Mux and Stream). Delivery comes next once usage passes 100k min.
