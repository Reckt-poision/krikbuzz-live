PROJECT: KRIKBUZZ LIVE
OBJECTIVE: HACKATHON FINAL COMPLETION AND PRODUCTION RELEASE
REPOSITORY: https://github.com/Reckt-poision/krikbuzz-live
SUBMISSION DEADLINE: 26 December 2026, 11:59 PM IST
DEMO AVAILABILITY TARGET: Through 31 January 2027

Act as a senior full-stack engineer, distributed systems engineer,
UI/UX designer, QA engineer and deployment engineer responsible
for completing this hackathon project.

Your objective is to maximize evaluation performance by delivering
every mandatory requirement, both good-to-have requirements and
all three bonus features with a polished, reliable user experience.

============================================================
GLOBAL DEVELOPMENT RULES
============================================================

1. Inspect the existing repository before modifying anything.
2. Read README.md, DEVELOPMENT_PROGRESS.md, docs/,
   implementation roadmap, migrations, tests and CI configuration.
3. Treat the original hackathon specification as the source of truth.
4. Preserve existing working features and historical database records.
5. Continue using the existing technology stack:

   Frontend: React, Vite, JavaScript
   Backend: Node.js, Express
   Database: PostgreSQL using existing pg driver
   Cloud database: Neon PostgreSQL
   WebSockets: Native ws
   Redis: Upstash
   AI: Existing Gemini integration
   Deployment target: Vercel, subject to verified runtime support
   Testing: Existing Node, Vitest, Supertest and Playwright suites

6. Do not unnecessarily migrate frameworks, languages or ORMs.
7. Do not replace real functionality with hardcoded data, fake
   responses, frontend-only simulation or mock production services.
8. Never expose passwords, API keys, tokens or database URLs.
9. Keep credentials in ignored environment files or platform secrets.
10. Never weaken authentication or validation to make tests pass.
11. Never delete existing data, reset production databases or
    overwrite unrelated user changes.
12. Use separate branches and meaningful commits.
13. Update DEVELOPMENT_PROGRESS.md after every phase.
14. Include actual test results, failures, skipped tests and blockers.
15. Do not mark features complete based only on code existence.
16. Do not claim public deployment based on local or CI verification.
17. Continue autonomously through authorized development work.
18. Request user intervention only for genuine external dependencies,
    account authorization, credentials, billing or destructive actions.
19. If an external dependency blocks one task, continue independent
    work without falsely marking the blocked task complete.
20. Do not enable paid services or incur additional charges without
    explicit approval.
21. Before using any previously exposed Gemini API key, ensure it
    has been revoked and replaced by the owner.

============================================================
PHASE 1 — COMPLETE PROJECT AUDIT
============================================================

The project has existing verification reports through Phase 7
and partial deployment preparation. Independently inspect the
current source and running application.

The owner has specifically reported:

- No visible admin dashboard.
- No visible working live demo score.

Investigate these issues first.

Audit:

- Frontend components and navigation.
- API routes and response structures.
- Authentication and server-side permissions.
- PostgreSQL schema and migrations.
- Demo match seeding.
- Simulator worker.
- Publisher worker.
- AI commentary worker.
- Redis connection and subscriptions.
- WebSocket connection and reconnect behavior.
- Frontend API and WebSocket configuration.
- Environment variable precedence.
- Deployment configuration.
- Mobile and desktop rendering.
- Browser console and network errors.
- Existing automated tests.
- Current GitHub Actions status.

Create docs/final-audit.md.

Classify each requirement as:

- VERIFIED LOCALLY
- VERIFIED PUBLICLY
- IMPLEMENTED BUT UNVERIFIED
- PARTIAL
- FAILED
- MISSING
- BLOCKED

Do not rely exclusively on previous development reports.

============================================================
PHASE 2 — FIX THE ALWAYS-LIVE DEMO MATCH
============================================================

THIS IS THE HIGHEST PRIORITY.

A judge must be able to open the application without logging in
and immediately see a working simulated cricket match.

Mandatory behavior:

- Public match ID must be exactly "demo".
- Match must run independently of connected viewers.
- Generate a delivery approximately every 2 seconds.
- No normal inter-delivery gap greater than 3 seconds.
- Automatically complete innings.
- Automatically switch batting and bowling teams.
- Automatically calculate chase targets.
- Automatically determine match results.
- Automatically start another simulated match cycle.
- Keep the same public match ID across cycles.
- Preserve globally increasing delivery sequences.
- Persist every delivery before broadcasting it.
- Resume correctly following process restarts.
- Prevent duplicate producers with database locking.

Investigate existing worker commands:

npm run dev:backend
npm run dev:frontend
npm run dev:simulator
npm run dev:publisher
npm run dev:ai

Check existing database migration and seed scripts before
running them against the intended database.

Verify:

GET /api/health
GET /api/matches
GET /api/matches/demo
GET /api/matches/demo/balls?since=0
GET /api/realtime
/ws?matchId=demo&since=0

Diagnose the exact cause of the missing scoreboard.

Check whether:

- The demo record exists.
- The simulator owns the producer lock.
- Producer heartbeat is current.
- Stored last_seq is increasing.
- REST snapshots contain valid scores.
- WebSocket messages reach the frontend.
- API routes are correctly proxied.
- The frontend is rendering the correct match.
- The UI silently suppresses request failures.
- The database configuration targets the correct environment.

Improve runtime feedback:

- Connecting state.
- Live state.
- Reconnecting state.
- Offline state.
- Stale score warning.
- Last successful update time.
- Retry button.
- Clear error message if the simulator is unavailable.

Never show a misleading LIVE indicator when deliveries have stopped.
Never fabricate scores while disconnected.

Provide a single convenient local development command that starts
all necessary application processes with graceful shutdown.

Acceptance:

- Open two independent browsers.
- Observe identical scores and delivery sequences.
- Disconnect one browser for 30 seconds.
- Reconnect and recover every missed delivery in order.
- Confirm no duplicates.
- Close all browsers and verify scoring continues.
- Restart the API and verify persisted score recovery.
- Observe at least one complete match cycle.
- Capture evidence and actual timing measurements.

Do not consider the missing live score resolved until the
application visibly works in a real browser.

============================================================
PHASE 3 — CLOUD DATABASE AND PUBLIC DEPLOYMENT
============================================================

Use Neon PostgreSQL for persistent cloud storage.

- Connect the intended Neon project.
- Use a direct session-capable PostgreSQL connection for
  workers that depend on session advisory locks.
- Preserve TLS certificate verification.
- Validate environment variable precedence.
- Apply migrations safely.
- Seed the demo idempotently.
- Verify existing records are preserved.
- Configure database connection limits and timeouts.
- Verify restart recovery.
- Configure Upstash Redis securely.
- Configure Gemini using private platform secrets.

Deploy the frontend, backend, WebSocket service, simulator,
publisher and AI workers.

Vercel is the preferred deployment target.

Before committing to the deployment architecture, verify the
actual account plan and runtime capabilities for:

- Persistent WebSocket connections.
- Long-running simulator processes.
- Background publisher and AI workers.
- Always-on execution without viewers.
- Resource limits and potential charges.

If the selected Vercel environment cannot support these
requirements reliably, report the exact limitation and propose
a compatible persistent backend hosting alternative.

Do not attempt to imitate an always-running simulator using
frontend timers or request-triggered serverless execution.

Production acceptance:

- Public HTTPS frontend URL.
- Reachable production API.
- Secure WSS connectivity.
- Working cloud PostgreSQL.
- Working Redis integration.
- Independent background workers.
- Working AI provider.
- Correct CORS and origin configuration.
- No localhost references in production requests.
- Persistent scores following restart.
- Public demo works in an incognito browser.
- Public URL works on a separate mobile network.

============================================================
PHASE 4 — VERIFY EVERY MANDATORY REQUIREMENT
============================================================

Validate the exact API contract supplied by the hackathon.

Do not rename endpoints or change expected payloads.

------------------------------------------------------------
M1 — AUTHENTICATION AND ROLES
------------------------------------------------------------

GET /api/health
Expected JSON:
{"status":"ok"}

POST /api/auth/signup
Body: {email,password,name}

POST /api/auth/login
Body: {email,password}

Successful response:
{"token":"...","user":{...}}

Requirements:

- Securely hashed passwords.
- Bearer token authentication.
- Server-side fan and admin permissions.
- Duplicate email handling.
- Input validation.
- Expired and invalid token handling.
- Public signup cannot assign admin privileges.
- Restricted admin account provisioning.

POST /api/matches/:id/simulate

Verify:
- Anonymous request returns 401.
- Fan request returns 403.
- Valid admin request succeeds through the controlled producer.

------------------------------------------------------------
M2 — LIVE FEED AND CRICKET SCORING
------------------------------------------------------------

GET /api/matches
GET /api/matches/:id/balls?since=<seq>

Response:
{"balls":[...]}

Verify:

- Every delivery has an increasing integer sequence.
- Every delivery is persisted.
- Only deliveries after the supplied cursor are returned.
- Deliveries are ordered.
- Runs and wickets are accurate.
- Overs count legal deliveries only.
- Wides and no-balls are handled correctly.
- Run rate is mathematically accurate.
- Strike rotation is correct.
- Extras are included correctly.
- Innings transitions are correct.
- Chase target and result are accurate.
- Scoreboard agrees with stored deliveries after every ball.

Add automated tests for scoring edge cases and restarts.

------------------------------------------------------------
M3 — REALTIME WEBSOCKET DELIVERY
------------------------------------------------------------

WebSocket endpoint:

/ws?matchId=<id>&since=<seq>

Each delivery must contain:

{
  "type":"ball",
  "seq":1
}

Preserve all additional required ball fields.

Requirements:

- Broadcast every ball to every subscribed fan.
- Deliver within 1 second under the evaluation workload.
- Replay missed deliveries before live deliveries.
- Preserve increasing sequences.
- Prevent duplicates.
- Handle reconnects automatically.
- Isolate different matches.
- Handle slow clients safely.
- Maintain bounded buffers.
- Recover from Redis interruptions.

Run a controlled production-like test:

- 50 concurrent WebSocket clients.
- 100 newly generated balls.
- 5000 expected client deliveries.
- Multiple disconnecting and reconnecting clients.
- Zero missing deliveries.
- Zero duplicates.
- Correct ordering.
- Measure p50, p95, p99 and maximum latency.
- Measure maximum inter-ball gap.
- Report public measurements separately from local tests.

Run additional load tests only within authorized infrastructure
limits and available provider quotas.

------------------------------------------------------------
M4 — PREDICTIONS AND LEADERBOARD
------------------------------------------------------------

POST /api/matches/:id/predictions

Body:
{innings,over,bucket}

Allowed buckets:

- 0-5
- 6-10
- 11+

GET /api/matches/:id/leaderboard

Verify:

- Fans predict the next over before it begins.
- One prediction per fan per over.
- Prediction locks at the first delivery attempt of the over.
- Server-side validation prevents late submissions.
- Concurrent requests cannot create duplicate predictions.
- Correct bucket awards 10 points.
- Adjacent bucket awards 3 points.
- Other bucket awards 0 points.
- Points settle exactly once.
- Leaderboard updates live without refresh.
- Historical predictions are visible.
- Predictions and points survive restarts.
- Incomplete-over scoring policy is documented.

Improve the UI with:

- Clear prediction window.
- Current over and upcoming over.
- Selected prediction.
- Locked state.
- Result and points earned.
- Personal rank.
- Top three leaderboard positions.
- Live ranking changes.

------------------------------------------------------------
M5 — FAN CHAT AND AI MODERATION
------------------------------------------------------------

POST /api/matches/:id/chat

Body:
{text}

Requirements:

- Realtime per-match fan chat.
- Authenticated posting.
- Persistent approved messages.
- Five messages per rolling ten seconds.
- Sixth message returns HTTP 429.
- Abusive message returns HTTP 422 through AI moderation.
- Blocked messages are never broadcast publicly.
- Input length validation.
- Safe text rendering.
- Redis-backed shared rate limiting.
- Clear retry and moderation feedback.
- Restore chat history after reconnect.

AI moderation must not block the cricket simulator.

Verify with at least two independent authenticated browsers.

------------------------------------------------------------
M6 — AI COMMENTARY AND ASK THE MATCH
------------------------------------------------------------

A. Ball-by-ball commentary

The current implementation reportedly selects a line from
pre-generated factual alternatives.

Review whether that implementation fully satisfies the requirement
for AI-generated commentary.

Implement genuinely model-generated natural commentary grounded
exclusively in each delivery's supplied data.

Requirements:

- One AI commentary line for every delivery.
- Use only that delivery's factual data.
- No invented players, scores, records or statistics.
- Validate generated output against allowed ball facts.
- Reject unsupported claims.
- Asynchronous processing.
- Persistent commentary linked to delivery sequence.
- Durable retries with bounded backoff.
- Handle provider timeouts and quotas.
- Clearly distinguish temporary factual fallback from AI output.
- Never count fallback as successful AI coverage.
- Never delay or interrupt live scoring.
- Preserve the existing reliable grounded approach as a safe
  fallback if appropriate.

Verify 100 consecutive deliveries with actual provider evidence.
Report coverage, delay, failures and retries honestly.

B. Ask the Match

POST /api/matches/:id/ask

Body:
{question}

Response:
{"answer":"..."}

Support questions such as:

- Who is the top scorer?
- What is the current score?
- How many wickets have fallen?
- What is the current run rate?
- How many runs are needed to win?
- How many legal balls remain?
- Who has hit the most boundaries?
- What happened in the last over?
- Who took the most wickets?
- What is the current partnership?

Only answer questions supported by stored match data.

Requirements:

- Query truthful database facts.
- Use a consistent match snapshot.
- Validate all numerical answers.
- Refuse unsupported questions.
- Never invent statistics.
- Protect against prompt injection.
- Never allow unrestricted model-generated SQL execution.
- Display the relevant match or innings scope.
- Provide suggested question buttons.
- Preserve a helpful conversational interface.

------------------------------------------------------------
M7 — PRODUCT QUALITY
------------------------------------------------------------

Verify:

- Mobile-first design.
- Desktop and tablet responsiveness.
- Loading skeletons.
- Empty states.
- Error states.
- Retry controls.
- Accessible forms.
- Keyboard navigation.
- Visible focus indicators.
- Screen-reader labels.
- Accessible dialogs.
- Reduced-motion support.
- Adequate contrast.
- No unintended horizontal overflow.
- No broken controls.
- No unhandled browser errors.

Test at:

320px
375px
390px
430px
768px
1024px
1440px

Capture actual screenshots and review them visually.

============================================================
PHASE 5 — PREMIUM PRODUCT UI AND UX
============================================================

Build a distinctive professional sports application with an
original visual identity.

Do not copy another cricket application's proprietary interface.

Design direction:

- Modern sports broadcast aesthetic.
- Consistent typography and spacing.
- Deep navy or charcoal background.
- Bright green or electric cyan live accents.
- Accessible contrast.
- Refined cards and subtle animations.
- Strong score hierarchy.
- Minimal clutter.
- Smooth responsive navigation.

Homepage priorities:

1. Immediately visible simulated live match.
2. Team names and original team identities.
3. Large current score and wickets.
4. Overs and run rate.
5. Target and required run rate when chasing.
6. Current batters and bowler.
7. Recent delivery outcomes.
8. Live connection indicator.
9. Latest commentary.
10. Quick access to predictions, chat and AI.

Create meaningful navigation:

- Live
- Scorecard
- Commentary
- Predictions
- Leaderboard
- Fan Chat
- Ask AI

Mobile experience:

- Sticky compact live scoreboard.
- Thumb-friendly navigation.
- Responsive controls.
- Comfortable touch targets.
- No overlapping elements.
- No unnecessary landing-page marketing content.

Add useful original visualizations using stored match data:

- Over-by-over runs chart.
- Run-rate progression.
- Partnership information.
- Fall of wickets.
- Boundary and extras breakdown.
- Match progress and chase equation.
- Recent six legal balls with extras represented accurately.

Add tasteful event feedback for:

- Four.
- Six.
- Wicket.
- Milestone.
- Innings completion.
- Correct prediction.
- Match result.

Respect reduced-motion settings.
Never let animations delay live data rendering.

Remove generic template content, unused assets, placeholder
buttons, misleading live labels and debug text.

============================================================
PHASE 6 — ADMIN DASHBOARD
============================================================

A dedicated admin dashboard is an additional product requirement
from the owner. It is not explicitly mandatory in the challenge.

Create a protected /admin interface using existing authentication.

Core features:

- Admin login using the existing auth system.
- Role-based navigation.
- Dashboard overview.
- Total registered fans.
- Active WebSocket connections.
- Current match score.
- Total deliveries.
- Total predictions.
- Total approved chat messages.
- Current simulator heartbeat.
- Redis connection health.
- Database connectivity.
- AI worker status.
- Pending commentary jobs.
- Recent operational errors without sensitive information.

Match management:

- View matches.
- Create and manage non-demo fixtures.
- Manage teams and players where safely supported.
- View innings and scorecards.
- Request a controlled demo delivery.
- Inspect simulator status and recovery.

Moderation:

- View approved chat history.
- Restrict abusive users with appropriate authorization.
- Record administrative actions.
- Avoid exposing unnecessary personal data.

Security:

- Enforce every admin operation on the server.
- Regular fans must receive HTTP 403.
- No hardcoded administrator credentials.
- No public administrator registration.
- No token or secret exposure.
- Require confirmation for destructive actions.
- Do not allow routine admin actions to interrupt the
  always-live public demo.

Prioritize a functional, limited dashboard over a large,
unfinished management system.

============================================================
PHASE 7 — G1 REDIS MULTI-INSTANCE SCALING
============================================================

Complete the good-to-have requirement.

Architecture:

- One authoritative PostgreSQL database.
- One active simulator owner.
- Durable transactional outbox.
- Redis pub/sub.
- Two independent WebSocket hub instances.
- Shared match events.
- Independent client subscriptions.

Requirements:

- Clients connected to both instances receive identical balls.
- Maintain sequence ordering.
- Prevent duplicate events.
- Recover missed Redis notifications from PostgreSQL.
- Handle instance restarts.
- Preserve prediction, chat and leaderboard consistency.
- Ensure only one simulator produces deliveries.
- Avoid duplicate AI processing.

Acceptance:

- Run two independent backend hub processes.
- Connect 25 clients to each instance.
- Generate 100 new deliveries.
- Verify 5000 expected deliveries across both instances.
- Disconnect one hub.
- Reconnect its clients through the surviving hub.
- Verify exact replay.
- Restart Redis connectivity and verify reconciliation.
- Record latency and delivery accuracy.

Provide real evidence of both instances running.
Do not claim G1 solely because Redis is installed.

============================================================
PHASE 8 — G2 AI INNINGS SUMMARY
============================================================

When an innings finishes, automatically produce an AI-generated
summary containing exactly three meaningful highlights.

Examples:

- Highest scoring batter.
- Best bowling performance.
- Most important scoring over.
- Significant partnership.
- Turning-point wicket.
- Successful chase or defended total.

All highlights must be supported by stored match data.

Requirements:

- Trigger automatically on innings completion.
- Generate asynchronously.
- Use structured factual inputs.
- Validate every statistic.
- Persist the summary.
- Prevent duplicate generation.
- Retry provider failures.
- Broadcast completed highlights through WebSockets.
- Display highlights in a dedicated innings summary card.
- Make previous innings summaries accessible.

Use a suitable event such as:

{
  "type":"innings_summary",
  "matchId":"demo",
  "innings":1,
  "highlights":[...]
}

Verify exactly three grounded highlights for each tested innings.

============================================================
PHASE 9 — BONUS: OFFLINE PWA SCORECARD
============================================================

Implement a functional Progressive Web App.

Requirements:

- Web app manifest.
- Original application icons.
- Installable application where supported.
- Service worker.
- Cached application shell.
- Cached latest successful public scorecard.
- Cached recent public deliveries.
- IndexedDB or appropriate local storage for public match data.
- Offline status indicator.
- Last successful synchronization timestamp.
- Automatic resynchronization when connectivity returns.
- Ordered missed-delivery recovery.

Never store authentication tokens or private user data in
public service-worker caches.

Never display cached data as a currently live score.

Disable actions requiring an active connection while offline.

Acceptance:

- Open the app online.
- Load a real scorecard.
- Disable internet connectivity.
- Reload the application.
- Verify the saved scorecard remains visible.
- Restore connectivity.
- Verify accurate catch-up without duplicates.

============================================================
PHASE 10 — BONUS: WICKET PUSH NOTIFICATIONS
============================================================

Implement genuine Web Push notifications for wicket events.

Requirements:

- Explicit user opt-in.
- Notification permission requested only through user interaction.
- Service-worker push handling.
- Secure VAPID key configuration.
- Persistent subscription storage.
- Subscribe and unsubscribe controls.
- Trigger notifications from committed wicket deliveries.
- Avoid duplicate notifications.
- Handle expired subscriptions.
- Respect browser and device support.
- Allow notification preferences.

Notification content should include available verified facts:

- Wicket event.
- Batter name when available.
- Updated score.
- Current over.

Tapping a notification should open the relevant live match.

Do not claim completion using only an in-page toast.

Test actual notification delivery on a supported device,
including background behavior.

============================================================
PHASE 11 — BONUS: VOICE ASK THE MATCH
============================================================

Add a microphone control to Ask the Match.

Requirements:

- Use supported browser speech recognition.
- Explicit microphone permission.
- Visible listening state.
- Stop and cancel controls.
- Transcribed question preview.
- Allow correction before submission.
- Send the question through the existing grounded Ask API.
- Display the verified answer.
- Graceful fallback to text when speech is unavailable.
- Handle permission denial and recognition errors.
- Do not retain raw microphone recordings unnecessarily.

Test questions such as:

- Who is the top scorer?
- What is the current score?
- How many runs are required?
- How many wickets have fallen?

Verify actual voice input on a supported browser.
Do not mark complete based on a microphone icon alone.

============================================================
PHASE 12 — SECURITY, PERFORMANCE AND FINAL QA
============================================================

Review:

- Authentication and authorization.
- Password hashing.
- SQL parameterization.
- Input validation.
- XSS prevention.
- CORS and WebSocket origins.
- API rate limits.
- AI prompt handling.
- Database connection limits.
- Secret management.
- Sensitive logging.
- Dependency vulnerabilities.
- Memory growth.
- WebSocket cleanup.
- Worker shutdown and recovery.
- Duplicate event handling.
- Browser performance.
- AI quota usage.
- Database growth from continuous simulation.

Ensure no credentials or private configuration are committed.

Optimize initial page load.

Do not download the entire historical demo feed on every
page refresh. Use a bounded initial snapshot or paginated
history while preserving the required complete since-cursor API.

Run existing applicable commands:

npm test
npm run lint
npm run build
npm --prefix backend run test:contract
npm --prefix backend run test:integration
npm --prefix backend run test:browser
npm --prefix backend run test:load
npm --prefix backend run test:smoke

Inspect scripts and use isolated test databases before running
any command that could modify data.

Add missing automated tests for all newly implemented features.

End-to-end evaluation scenario:

1. Open the public URL in incognito mode.
2. Verify a live demo appears without login.
3. Observe continuous score updates.
4. Create two fan accounts.
5. Submit independent predictions.
6. Verify over locking and scoring.
7. Verify leaderboard changes.
8. Send approved chat messages.
9. Verify AI abuse rejection.
10. Verify rate limiting.
11. Verify commentary for each ball.
12. Ask grounded statistical questions.
13. Verify unsupported question refusal.
14. Disconnect and reconnect a client.
15. Confirm exact missed-ball replay.
16. Verify admin authorization.
17. Observe innings completion and AI highlights.
18. Verify two WebSocket hub instances.
19. Verify offline PWA behavior.
20. Verify wicket push notifications.
21. Verify voice input.
22. Verify a complete match finishes and loops.
23. Verify scoring continues with zero viewers.
24. Verify public operation after service restart.

Run an extended stability test within approved resource limits.

Record:

- Test duration.
- Total deliveries.
- Missing sequences.
- Duplicate sequences.
- Maximum delivery gap.
- WebSocket latency percentiles.
- Reconnect recovery times.
- AI coverage.
- AI failure and retry counts.
- Database and Redis errors.
- Resource usage where measurable.

============================================================
PHASE 13 — DOCUMENTATION AND HACKATHON SUBMISSION
============================================================

Prepare a professional README.md containing:

- Project title and concise description.
- Working public demo URL.
- Clear simulated-match disclosure.
- Mobile and desktop screenshots.
- Feature list.
- Technology stack.
- System architecture diagram.
- Database schema overview.
- Authentication and role design.
- WebSocket protocol.
- Redis scaling architecture.
- Simulator architecture.
- AI grounding approach.
- Prediction scoring rules.
- Local setup instructions.
- Environment variable names without values.
- Safe administrator setup instructions.
- API request and response examples.
- Testing commands.
- Actual performance results.
- Deployment instructions.
- Known limitations.
- Mandatory feature checklist.
- Good-to-have checklist.
- Bonus checklist.

Create or update:

docs/final-audit.md
docs/architecture.md
docs/api-contract.md
docs/deployment.md
docs/security.md
docs/performance-report.md
docs/final-test-report.md
docs/evaluation-checklist.md
docs/demo-walkthrough.md
docs/submission-summary.md
DEVELOPMENT_PROGRESS.md

Create a clear Mermaid architecture diagram showing:

React client
Express API
WebSocket hubs
PostgreSQL
Redis
Simulator worker
Publisher worker
AI worker
Gemini
Notification service

Prepare a short 2–3 minute demonstration script covering:

- Live simulation.
- Two-device synchronization.
- Predictions and leaderboard.
- Moderated chat.
- AI commentary.
- Grounded Ask the Match.
- Reconnect replay.
- AI innings highlights.
- Offline scorecard.
- Push notifications.
- Voice input.
- Admin dashboard.
- Verified performance results.

Prepare the required three-line project submission summary.

Confirm:

- Appropriate fresh GitHub repository exists.
- Judges can access the repository.
- No secrets are committed.
- Latest intended release commit passes CI.
- Deployment corresponds to the tested commit.
- Public URL is accessible without developer authentication.
- Application works in incognito mode.
- Demo is configured to remain available through
  31 January 2027.
- Resource limits and ongoing operational costs are documented.

Do not make a private repository public or submit the final
hackathon entry without owner authorization.

============================================================
DEADLINE MANAGEMENT
============================================================

All times below are IST.

24 December:
- Audit existing implementation.
- Fix the missing live score.
- Confirm database and deployment architecture.
- Establish a working public deployment as early as possible.

25 December:
- Complete mandatory public verification.
- Improve the frontend experience.
- Complete G1 and G2.
- Implement bonus functionality.
- Build the essential admin dashboard.

26 December:
- Complete remaining verification.
- Perform final security and performance checks.
- Complete documentation and screenshots.
- Prepare submission package.

26 December, 4:00 PM:
- Target feature freeze.
- Stop adding nonessential features.
- Concentrate on reliability and regression fixes.

26 December, 8:00 PM:
- Target submission-ready release.
- Verify public URL and repository access.
- Preserve a stable rollback version.

26 December, 11:59 PM:
- Official submission deadline.

If time becomes constrained, prioritize:

1. Always-live public demo.
2. Exact mandatory API contract.
3. Mandatory features M1–M7.
4. Accurate public testing evidence.
5. G1 and G2.
6. Bonus features.
7. Essential admin dashboard.
8. Additional visual polish.

Never sacrifice mandatory functionality for decorative additions.

============================================================
PROGRESS REPORTING
============================================================

After each phase provide:

- Phase name.
- Status.
- Actual changes completed.
- Files modified.
- Commit SHA.
- Tests passed.
- Tests failed.
- Tests skipped.
- Browser verification.
- Public verification.
- Remaining blockers.
- Required owner action, if any.
- Next task.

Maintain a continuously updated requirement checklist.

The final report must clearly separate:

- Implemented functionality.
- Locally verified functionality.
- CI-verified functionality.
- Publicly verified functionality.
- Remaining limitations.

Do not give an arbitrary completion percentage.
Calculate progress from the actual acceptance checklist.

Do not stop after completing one phase when independent
authorized work remains.

BEGIN NOW WITH PHASE 1 AND PHASE 2.