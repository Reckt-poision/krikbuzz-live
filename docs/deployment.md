# Deployment and operations

Target: Vercel web service plus simulator, publisher and AI Daemons, with the owner's existing Neon PostgreSQL project and Upstash Redis. See [Vercel configuration and official references](vercel.md). Railway is superseded.

## Current state

No public URL exists. Vercel CLI was signed out at the last check, and no Neon project was linked. The active native database is local PostgreSQL and has been preserved. Prepared container smoke tests do not prove platform deployment. Repository: private Reckt-poision/krikbuzz-live; active branch feat/hackathon-final-completion.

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
