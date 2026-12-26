# Two-to-three minute demo script

The public deployment is https://krikbuzz-live-arena.vercel.app; local rehearsal remains http://localhost:5173. Public AI quota and acceptance/device gates are still open. Do not describe local tests or mocked browser permissions as public/device proof.

| Time | Demonstration |
|---|---|
| 0:00-0:20 | Open incognito without signing in. Show the advancing simulated demo score, legal overs, run rate, target and fresh connection status. Open a second device and show identical deliveries. |
| 0:20-0:45 | Sign in as two fans. Predict the next over, show locked submission and later settled points, personal rank and top three fans. |
| 0:45-1:05 | Send friendly chat visible on both screens; show abuse rejected and explain the five-per-ten-second limit. Provider failures remain visible errors. |
| 1:05-1:30 | Show a labelled natural AI line and exactly three saved highlights from a completed innings. Ask for the stored top scorer, then an invented future score to demonstrate refusal. |
| 1:30-1:50 | Disconnect one browser while the other keeps advancing. Reconnect and show ordered recovery; quote exact sequence counts only from the corresponding measured report. |
| 1:50-2:15 | Show an installed production PWA's saved scorecard offline, with clear cached status. Return online and recover missed balls. |
| 2:15-2:40 | On a supported phone, explicitly enable wicket notifications and background the app; demonstrate a real delivered wicket. Use voice input, review/edit its transcript and explicitly submit the question. These steps require actual device acceptance before the final demo. |
| 2:40-3:00 | Sign in as admin at /admin. Show producer/AI heartbeats, current scores and audited controls. Close all fan views to explain viewer-independent scoring; cite the local 50-fan/100-ball report as local evidence. |

Start all native services with `npm run dev -- --with-ai` after private configuration, stopping older instances first to avoid port conflicts. Alternatively keep the existing five individual commands. Use `npm --prefix backend run configure:admin` in a local terminal to choose administrator credentials; none are hardcoded. Web Push needs the production service worker and secure browser support; the development server does not register it.

Latest status and failed/blocked checks are in final-audit.md. A public URL and cloud owner admin account now exist. The private access file is .vercel/admin-access.json; no credential is printed here. Real phone push and microphone acceptance remain pending. The owner has made the repository public. Complete the credential/history cleanup and remaining submission checks before declaring a final release.
