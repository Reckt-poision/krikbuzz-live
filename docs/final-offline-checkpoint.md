# Offline production-build checkpoint - 24 December 2026

The production PWA browser check passed with real PostgreSQL data: open online, load a real public scorecard, authenticate a fixture fan, inspect all caches for private API entries and credential leakage, disable networking, reload through the service worker, display the saved scorecard and 12 recent deliveries, disable network actions, restore networking and recover sequences 13 through 17 exactly once. The final saved score and wickets matched the database. Chromium reported no installability errors. See [machine-readable evidence](final-offline-report.json). This is local Chromium evidence; actual phone installation and public-origin acceptance remain pending.

The service worker precaches only the app shell and its build-hashed assets. Every API response and Authorization-bearing request bypasses caches. A separate whitelist persists public scorecard fields and at most 40 recent balls. No account details, tokens, chat drafts or personal predictions are persisted there. Saved data is labelled as not live until ordered synchronization completes. Registration is production-only; ordinary Vite development does not install a worker. An install button appears only when the browser offers installation.

Failures found and repaired during acceptance:

- Offline reload initially failed to match CORS-varied immutable assets. The explicit public shell allowlist now ignores those Vary variants.
- Chromium reported navigator.onLine as true after a service-worker offline reload. Actions now also require a synchronized snapshot.
- The complete browser suite exposed a pool closed by another test file. The offline fixture now owns its pool.
- Hosted runs 51604585284 and 51606959376 failed, respectively, on a fast-handshake smoke listener race and a prediction check that asserted frame arrival before independent reconciliation completed. The smoke listener now attaches before opening, and the browser check awaits the actual frame gate. Native smoke and the corrected whole browser suite passed; a fresh hosted result is pending.

Final local results: lint passed, 44 unit checks passed, 13 browser checks passed with three real-Gemini cases skipped. The PWA fixture builds the production bundle before exercising it. Phone microphone, push notifications and public availability are separate gates.

Hosted run 51609377667 passed the production offline check but failed the mobile administrator overflow check on Linux. Header actions now wrap onto their own row below 600 pixels. Local admin, seven-width fan layout and production offline checks all passed afterward; fresh hosted confirmation remains pending.

The owner confirmed rotation, but the subsequent check still found no AI_KEY_ROTATION_CONFIRMED flag in the exact ignored backend/.env, last modified at 08:10 IST on 24 December. The confirmation is recorded; no real Gemini request was made because file validation still failed. No key supplied in chat was copied or invoked.
