# Hackathon demo walkthrough

This is a local walkthrough. There is no public deployment URL yet. Matches are simulated; the independent producer keeps generating persisted deliveries even without viewers.

1. Follow README setup, migration and seed commands. Start API, frontend, simulator, publisher and AI worker in separate terminals using the five `dev:*` commands. Keep PostgreSQL/Redis reachable and configure Gemini privately in ignored backend/.env. Open http://localhost:5173.
2. Open a second independent browser profile/context as another fan. Create separate accounts or sign in. Refresh intentionally signs a fan out; tokens remain in memory.
3. Show the sticky demo score, legal overs, run rate and recent outcomes. During a chase, show the target. Explain that global innings and delivery sequences continue across simulated cycles.
4. Before an over starts, each fan selects one runs bucket. Show the submitted/locked state, complete an over and show settled points on both leaderboards. A partial final over is void. A missed submission must wait for the next open window.
5. Send a friendly chat message and show it to both fans. Explain the five-per-ten-second rolling limit and AI moderation. Rejected/unchecked text never enters public chat; provider unavailability appears as a retryable error.
6. Show fallback commentary changing to labelled AI-selected grounded text when the independent worker completes. Gemini chooses among verified ball-only lines; fallback is not presented as AI. Provider quota can delay commentary while scores continue.
7. Ask “Who is the top scorer?” or “What is the current score?” Show the current-innings answer and snapshot delivery number. Ask for an invented final score and show the refusal.
8. Disconnect one browser, let deliveries continue, then reconnect. Show the stale/reconnecting label and restored score after ordered replay. Use the automated replay report for exact sequence evidence.
9. Resize to mobile and use the keyboard to navigate sections and open/close a scorecard. Show loading/error recovery when appropriate. The screenshots in screenshots/ are synthetic acceptance fixtures, not a public runtime capture.

Local evidence: 13 browser tests, real PostgreSQL/Upstash/Gemini checks and the 50-client/100-ball AI coverage report. The private GitHub project is uploaded, hosted CI and production containers pass, and the target has changed to Vercel with an existing hosted PostgreSQL database. Remaining blockers: Vercel account/project and hosted database linkage, public URL and public SLA measurement. Combined provider quota under sustained production traffic remains a deployment capacity check.
