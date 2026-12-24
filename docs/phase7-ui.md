# Phase 7: local UI acceptance

Verified on 24 December 2026. Thirteen Playwright cases passed with no skips; lint and production build passed. All browser data was isolated in disposable PostgreSQL schemas with synthetic accounts.

The score remains visible while scrolling. Its polite atomic live region announces the current score rather than the entire feed. Demo/global-innings labels distinguish the continuous simulator from real cricket fixtures. Connection changes explicitly warn that a score may be stale. Predictions, chat and questions are reachable through real section links; mobile navigation exposes expanded state. A skip link, input labels, visible focus, reduced-motion support and a labelled native match dialog provide keyboard/screen-reader basics. The dialog contains focus, closes with Escape and restores focus to its opener.

| Acceptance | Evidence |
|---|---|
| 320 / 375 / 768 / 1440 px | Whole-document width checks, sticky summary, section navigation, dialog bounds and keyboard checks pass at each width. Screenshots are in screenshots/. |
| Two independently authenticated fans | Desktop/mobile fans submit predictions, see settled points and score updates, send real Gemini-moderated chat to both viewers and receive real grounded answers matching the stored score. No page/console errors in the complete flow. |
| Refresh / reconnect | Existing refresh-session and offline exact replay/innings-transition tests pass. Initial ball/bowler details now come from the snapshot's recorded delivery. |
| Loading / empty / server recovery | Delayed feed, empty deliveries/chat, history outage/recovery and actionable match-list retry pass. The independent demo stays visible when the match list fails. |
| Auth / chat / AI errors | Session expiry is visible; fan controls disable. Moderation/Ask outages preserve drafts and show safe errors. Rate-limit countdown disables sending until expiry. Real abuse rejection and unsupported-question refusal pass. |
| Late responses | Score snapshot/cursor protection remains; historical scorecard requests are fenced against responses from a closed/replaced selection. |

Run `npm --prefix backend run test:browser` with real Redis/Gemini configured in ignored backend/.env. CI without Gemini skips the real-provider cases; that is not full AI acceptance. The complete local run used configured real services. The 100-ball commentary gate is separate evidence in phase6-load-report.json; visible fallback in a layout screenshot never counts as AI coverage.

Earlier test failures and their fixes are preserved in test-report.md. Browser semantics and keyboard checks cover the required accessibility basics; they are not exhaustive manual assistive-device certification. Public HTTPS/WSS, hosted CI, container startup, deployment availability and public latency remain Phase 8 gates.
