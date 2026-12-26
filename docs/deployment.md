# Deployment and operations

Target: Vercel web service plus simulator, publisher and AI Daemons, with the owner's existing Neon PostgreSQL project and Upstash Redis. See [Vercel configuration and official references](vercel.md). Railway is superseded.

## Current state

First production URL: https://krikbuzz-live-plum.vercel.app. Vercel CLI is authenticated as reckt-poision and the project is linked to the existing private GitHub repository. The free Neon resource krikbuzz-live-db was provisioned through the authenticated Vercel integration after finding no existing linked resources. Verified direct TLS connection/certificate, all 12 additive migrations and idempotent demo seed; native local PostgreSQL settings remain unchanged. See final-cloud-database-report.json. Public health returns 200 and its independent cloud simulator is advancing. Full public acceptance is in progress; this is not a final release claim.

## Authorized deployment sequence

1. Sign in to the owner's Vercel account and identify/link the existing Neon project. Check actual plan support, availability, limits and costs for persistent WebSockets and three background Daemons. Do not enable a paid upgrade without owner approval.
2. Link the intended `krikbuzz-live` Vercel project. Configure direct `DATABASE_URL_UNPOOLED` / `POSTGRES_URL_NON_POOLING`, JWT signing secret, allowed HTTPS origins and TLS Redis through private platform settings. Do not overwrite native DB_HOST credentials or put secrets in chat.
3. Run the guarded private sync helper described in vercel.md. Its payload includes Gemini rotation attestation/key/model, external Redis test URL if present, and configured VAPID fields. Database/JWT secrets are not uploaded by that helper.
4. Build the tested commit and run additive migrations/idempotent seeding. Confirm existing hosted records are preserved; never import native credentials into source or reset the database.
5. Verify all four service roles, fresh producer and AI heartbeats, live score, HTTPS/WSS, exact reconnect replay, fan signup/predictions/chat/Ask, summary persistence, admin authorization and worker restart recovery on the actual public URL.
6. Run the public 50-fan/100-delivery acceptance and inspect provider retries/backlog. Test incognito access, a separate mobile network, installed offline PWA, background phone push and actual microphone recognition. Record failures rather than substituting local measurements.

## Capacity and availability gate

At one delivery every two seconds the simulator writes about 43,200 balls/day, plus deliveries, scores, outbox/events and AI jobs. This exceeds 1.5 million balls over the requested availability period. Verify actual Neon storage/compute quotas, Redis limits, Daemon cost and Gemini request quotas before promising availability through 31 January. No retention deletion or paid upgrade has been performed. Commentary batching and background pacing reduce provider pressure; they do not remove project quotas. Real HTTP 429/503 responses were observed locally.

Do not promise continuous availability while the machine is the only runtime. Retain the last passing commit and an operational rollback plan; take a hosted database backup before deployment migrations. No final release/tag or public submission has been published.


## Actual free-tier capacity finding

The authenticated Vercel team is Hobby. Current official Daemon limits allow 420 GB-hours/month and five active CPU-hours across the team. Three 1 GiB workers consume that memory allowance in about 140 hours (5.8 days), independent of idle time. This is adequate for the immediate hackathon window if other usage stays low, but cannot meet continuous January availability. Neon Free currently includes 100 CU-hours/month and 1 GB storage per project; an always-active database and append-only ball history need actual consumption review. No paid plan was selected. Owner approval for a paid upgrade or a revised availability plan is required before promising January uptime.

Sources: https://vercel.com/docs/daemons/limits and https://neon.com/pricing (checked 25 December IST). The earlier project-branch API update rejected an unsupported gitProductionBranch field without changing settings. Production deploys are explicit CLI deployments from the tested feature branch; Git remains linked and main has not been merged or rewritten.


Current public transport acceptance passed: 50 fans / 100 balls / 5000 exact deliveries, conservative live max 475 ms, server max 216 ms. A real managed publisher restart, public offline recovery and provider-to-worker background push also passed. Prior deployed app 869280d passed hosted CI run 51664418695. The quota-retry fix 8993622 is now deployed; its fresh public regression passed 1,000 exact deliveries with a 487 ms upper latency bound. Hosted CI 51716315574 is pending at this checkpoint. Gemini daily quota and physical-device/January-capacity gates remain open. Production Redis uses a dedicated namespace to isolate native IDs. Source upload inspection excludes .vercel, actual environment files and private browser profiles. See final-audit.md for the complete evidence, preserved failures and current limitations.


## Paid-plan approval preparation (no upgrade executed)

The existing deployment is concrete and reviewable: three 1 GiB workers, the container web service and the project-specific Neon database. The earlier capacity snapshot was 26,509,312 bytes at 2,195 balls; the latest post-retry-fix snapshot is 120,340,480 bytes at 13,221 balls (final-public-quota-retry-report.json). This is a snapshot, not a guaranteed future growth rate.

If the owner approves paid hosting, configure a project-scoped Vercel budget with automatic production pausing, rather than relying on notification-only defaults. Vercel's budget excludes base seats and Marketplace integrations, and enforcement is delayed by several minutes; it cannot guarantee an exact combined invoice ceiling. Neon requires its own enforced spending/consumption limit. Confirm that the Vercel-managed Neon resource supports those controls before selecting its paid plan. Do not affect unrelated projects or enable a paid plan while those approval conditions are unresolved.

Official references checked 25 December IST: [Vercel Spend Management](https://vercel.com/docs/spend-management), [Neon spending limits](https://neon.com/docs/introduction/spending-limits). A US$100 combined proposal remains conditional and unapproved; no billing or spending-limit changes have been made. Gemini quota/billing is a separate owner action and is not accessible through the connected Vercel/Neon/GitHub accounts.


## Replacement Vercel account

The owner requested a separate-account deployment named `krikbuzz-live-arena` under the `hacthon1` scope. The current URL is https://krikbuzz-live-arena.vercel.app. Existing Neon data, signing identity, Redis configuration and private provider settings were preserved; no native database settings changed. HTTP health, the public page, administrator login/dashboard and three standard stored-data questions returned HTTP 200. Gemini still returned AI_HTTP_429. See docs/maintenance/new-account-http-verification.json and docs/qa/migration/public.json for actual verification; this does not overwrite earlier audit findings.

The new account needs a GitHub Login Connection before Vercel can link the repository for automatic deployments. Direct CLI deployment succeeded independently. Removing the old Vercel project requires authentication to its old account; database resources/integrations must be preserved.


## Restored project and Neon verification

After the owner accidentally removed the replacement project, it was recreated in the same hacthon1 scope and restored at https://krikbuzz-live-arena.vercel.app. The existing Neon database remains connected directly through sensitive production environment configuration, independently of a Marketplace Storage listing. Verified TLS connectivity, all 16 applied migrations and fixture #423 were confirmed. The native local PostgreSQL configuration was preserved. See [restored deployment verification](maintenance/fixture-controls-verification.json) and [public fixture verification](maintenance/fixture-controls-public.json). Historical migration reports describe the earlier project and are retained as historical evidence.
