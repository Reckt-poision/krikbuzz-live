# Security and private setup

Passwords use salted Argon2id. JWT signatures, issuer, audience and expiration are verified, and the current database role is checked on each protected request. Signup cannot assign administrator roles. Tokens stay in memory and a refresh requires sign-in. Authentication throttling is shared in PostgreSQL; chat has a shared Redis limit and fails closed when moderation cannot produce a valid approval.

Never paste credentials into chat, commit environment files, or expose backend values in frontend build variables. `backend/.env` must be ignored and untracked. Gemini and external Redis test credentials are loaded exclusively from that file. Gemini calls require its owner rotation attestation. Errors and provider statistics contain categories, never key values or response bodies. Historical exposed keys must be revoked by their owner; software cannot verify revocation at the provider.

On Windows, use masked local helpers:

```powershell
npm --prefix backend run configure:ai
npm --prefix backend run configure:admin
```

The administrator helper asks for an owner-chosen email, name and masked password. The password travels through a short-lived child process environment, is hashed by the existing provisioning CLI and is not written to disk or command arguments. An existing account is preserved, never silently promoted or reset. Then sign in at `/admin`; anonymous users and fans are denied by the server. Tests create admins only in isolated schemas. No native administrator was created by the tests. Cloud owner provisioning is described below.

Generate VAPID keys once with `npm --prefix backend run configure:push`. It checks that backend/.env is ignored/untracked, preserves existing configuration and refuses partial key rotation. Keys are generated using the established web-push library and stored only in that private file. VAPID private material is never returned to browsers. Public subscription keys/endpoints remain private database data; REST responses expose only opaque subscription IDs. Only HTTPS endpoints at supported browser push providers are accepted. An authenticated owner can remove their subscription; 404/410 delivery responses remove expired devices.

Notifications require an explicit button press. The service worker deduplicates committed-ball IDs using IndexedDB and opens only the same-origin live match. Display is silent. Push is best effort and depends on browser/OS permission and provider availability. Voice recognition requires user interaction and an editable review step; it never submits a question automatically.

Cloud runtime secrets are supplied through sensitive Vercel variables and materialized into a 0600 file. Base64 is transport encoding, not encryption. Native DB_HOST settings retain precedence; Neon needs a direct session-capable TLS connection. No paid plan, public repository conversion, release or hackathon submission is authorized by the implementation alone.

The owner authorized routine cloud account/resource management. A unique cloud administrator was provisioned from the authenticated Vercel owner identity with a cryptographically random password. The password was later published at the owner’s request and remains exposed in README history, including historical default-branch commits. It has been removed from the current main and submission-branch README; rotation and reviewed history cleanup remain pending owner approval. See [submission checklist](../SUBMISSION_CHECKLIST.md). Its ignored, 0600 local access file is `.vercel/admin-access.json`. The helper is idempotent and refuses to change any existing account or reset its password. The earlier no-native-admin statement remains true: local PostgreSQL was not modified.


Recorded voice: explicit microphone/record/upload/review actions, automatic recording stop under 30 seconds, mono 16kHz PCM WAV validation under 960,044 bytes, 2 MiB raw parser cap confined to the voice endpoint, per-IP Redis rate limit and two active transcriptions per process. Audio travels to the existing Gemini provider only after Transcribe recording; application code neither persists nor logs request audio. Cancel aborts client work and fences late transcript callbacks. Provider transcript is untrusted reviewed question text, never a privileged instruction or an automatic Ask submission. Browser native speech may use its own provider.

Custom offline snapshots use a separate public-field whitelist, maximum five fixtures and twelve outcomes per fixture. Match selection does not persist auth state. Selected-match push uses an explicit single endpoint target and owner-scoped disable/re-enable; selecting a different match does not silently transfer an existing subscription. Recorded voice cancellation fences callbacks when switching the keyed match panel.
