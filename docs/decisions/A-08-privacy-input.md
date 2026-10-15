# A-08 privacy input: region, data residency, backups

**Status:** Input for Garnet's A-08 recommendation (Freya). Not decided. **Legal points are marked "Counsel" and need a lawyer's review; nothing here is legal advice or settled.**
**Issue:** #12. **Related:** A-05 (#8, approved 2026-10-14, gated on legal review with A-08), A-06 (#11).

## What data is sensitive

- **The child:** name and photo on a Bookshelf. Personal data of a child under 13. Counsel: COPPA (US) likely applies; GDPR/UK GDPR treat children's data with extra care if any EU/UK families use the app.
- **Readers:** face and voice in recordings. Not used for identification, so not "biometric" processing as designed; Counsel to confirm. Recordings can also show the child, their home, and other family members.
- **Accounts:** emails, relationships (who reads to which child).

## Recommendations

1. **Single primary region: US** (one provider region, e.g. us-east) unless Jake intends to invite EU/UK families at launch. One region keeps cost, operations, and legal scope simple.
2. **If EU/UK families are allowed:** either (a) keep US hosting and rely on a transfer mechanism (EU-US Data Privacy Framework certified providers or Standard Contractual Clauses plus UK addendum), with a GDPR privacy notice, lawful basis, DPA with each processor, and possibly a representative in the EU/UK; or (b) add an EU region with per-family data residency (much more complexity). Recommend (a) for a small beta, (b) only if EU becomes a target market. Counsel: which is required.
3. **Backups:** encrypted, same jurisdiction as primary data, retention **≤35 days** (aligns with A-05: 30-day recovery window plus a short margin). Restores reapply deletions before going live (A-05 item 8). Erasure is live immediately; backup copies are kept out of use and age out within the window.
4. **Encryption:** TLS 1.2+ in transit everywhere (app, API, storage, CDN). At rest: provider-managed encryption (AES-256) on storage, database, and backups; on device, app-private encrypted storage (A-06). Media served only via short-lived signed URLs; no public buckets.
5. **Processors / subprocessors:** keep a written list before real data goes in: cloud host/storage, database, CDN, transcoding (if separate), email (magic links, invites), push notifications, error monitoring. Each needs a DPA and its region recorded. Prefer fewest vendors.
6. **No analytics or third-party SDKs touching media.** No ad SDKs. Crash/error reporting must scrub media URLs, file names, and names (IDs only, as A-06). No third-party analytics on child-facing screens; any analytics opt-in, aggregate, no child data. No AI/ML processing of recordings without a separate decision.
7. **Access:** staff access to media only for support with logged, time-limited access; no browsing of family media.
8. **Cost/scale note for Garnet:** a 30-min Story at 720p is about 0.5-0.7 GB before transcoding (A-06 limit); storage estimates should use this.

## What changes if EU/UK users are allowed

- Privacy notice, lawful basis (likely consent for the child's data via the Parent), data subject rights process (access, erasure within 30 days fits A-05), DPIA likely needed (children + video). Age of digital consent varies by country (13-16).
- Transfer mechanism for US hosting, or an EU region.
- Records of processing; breach notification within 72 hours.

## Questions for counsel

1. Does COPPA apply (is the service "directed to children" or do we have actual knowledge of under-13 data)? Is the Parent's consent at Bookshelf creation verifiable parental consent?
2. Who controls the child's data: the Parent account holder? Can a Reader's recording that shows the child be erased by the Parent alone?
3. Are face/voice recordings biometric data under any state law (e.g. Illinois BIPA, Texas, Washington) if we never extract identifiers?
4. Is ≤35-day backup retention acceptable for erasure requests under GDPR/UK GDPR and CCPA/CPRA?
5. If EU/UK families join a US-hosted beta, is DPF/SCCs enough, and do we need an EU/UK representative or DPIA before beta?
6. Do we need state-specific notices (California CCPA/CPRA, children's privacy codes such as the California Age-Appropriate Design Code)?
7. Minimum processor terms (DPA, subprocessor notice) required before the first real family uses the app.
