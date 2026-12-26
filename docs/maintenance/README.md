# Maintenance result

Removed 43 obsolete, unaliased Krikbuzz deployments. At cleanup completion, four protected deployments remained: current production, two production rollback versions and the active branch preview. No project or database was deleted. Deleting artifacts does not refund consumed Vercel Provisioned Memory usage; a new project under the same team would not reset that shared allowance.

Deployed commit bb91b42 to https://krikbuzz-live-plum.vercel.app (deployment dpl_4wk6KP44ZsRLj2gNHUtphs8PqEm9). Current partnership, top scorer and current score returned HTTP 200 with fresh stored-data sequence numbers on the public URL. Standard questions now use the existing SQL snapshot directly; freeform questions retain Gemini classification. AI-generated numeric claims are never accepted as match facts.

Chat retains mandatory AI moderation, HTTP 422 rejection, server roles and rate limits. Exact repeated text can reuse a validated AI decision for 60 seconds; failures are never cached and changing the model or credential clears decisions and cooldown. Provider failure preserves the draft, explains the unavailable allowance and honors Retry-After. An admin-only, rate-limited diagnostic tests moderation and intent without creating messages or match records.

Both configured Gemini models exhausted their free-tier daily allowance during verification. Google returned HTTP 429 with GenerateRequestsPerDayPerProjectPerModel-FreeTier and quota value 500. The freshly deployed production diagnostic independently returned AI_HTTP_429 for moderation and intent, with configuration present. Chat, freeform questions and new generated commentary remain externally blocked until quota is available. A different key in the same Gemini project does not replenish that allowance. No billing upgrade was performed. Retry-After is a minimum backoff, not a guarantee that daily allowance will have reset.

Validation: 67 unit tests, six integration tests, three browser tests, syntax, lint and production build passed. Two real Gemini integration tests failed on the confirmed quota; those failures were not skipped, relabeled or replaced with mock passes. PostgreSQL integration fixtures used isolated schemas. Public diagnostics performed no application record writes. The ignored backend/.env is untracked and the configured-secret scan found no tracked matches.

This is targeted maintenance verification. The earlier full QA report's separate WebSocket continuity and recap release gates have not been rerun or declared fixed.


## Separate-account deployment

The owner-selected replacement is https://krikbuzz-live-arena.vercel.app in the hacthon account. Existing Neon data and signing identity were preserved. The homepage, health API, administrator login/dashboard and standard stored questions passed. The new 50-client passive public monitor passed over 120 seconds: all 2,900 expected updates, no missing/duplicate/out-of-order deliveries, no unexpected disconnects, three reconnect rounds and maximum conservative latency 832 ms. This is new evidence for the replacement host; the historical failed result remains unchanged in docs/qa/final/public.json. Full migration results are in new-account-migration.json.

Gemini daily quota remains blocked. Automatic GitHub linking needs a GitHub Login Connection on the new Vercel account; direct CLI deployment works. Old project deletion requires old-account authentication, and Neon resources/integrations must remain intact.


## Fixture controls and project restoration

The owner accidentally deleted the replacement project. Recreated `krikbuzz-live-arena` in hacthon1 and restored the same public URL, Neon connection, signing identity and provider settings. Read-only inspection before restoration confirmed 429 match records and 15 migrations; the additive queue migration brought the schema to 16. No application records were deleted or test fixtures inserted into production.

Fixture controls now provide immediate start when idle, a durable FIFO next-up queue while occupied, cancellation, clear readiness and loading states, and pause/resume. Explicit requests take priority over random rotation and survive simulator restart even with rotation off. A paused current match continues to hold its place until resumed and completed. Older upcoming fixtures remain visible ahead of recent archived results.

Validation: 67 unit tests, five isolated database integration cases and four browser scenarios passed, along with lint/build. The browser queue case covered fan score visibility, pending controls, cancel/requeue, automatic worker start and pause/resume; responsive overflow checks used 320, 375 and 1440 widths, with a scoped desktop axe audit. The restored public dashboard shows fixture #423 ready with Queue next enabled. Homepage, administrator login, queue fields, migration 16 and exact ordered replay/live delivery passed production read-only verification. The first live probe timed out and is retained separately; the later diagnostic and exact single-peer recheck passed. This targeted verification does not rerun or replace the full submission audit or AI provider quota gate.
