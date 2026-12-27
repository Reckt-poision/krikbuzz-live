# AI usage log

This log describes development assistance and application AI usage. It is not a complete prompt transcript or token/cost ledger; no such complete ledger was recorded. It contains no API credentials or private user audio.

## Development assistance

OpenAI Codex assisted with implementation, debugging, tests, deployment operations, documentation and the submission audit under the owner's requirements and approvals. Changes and test evidence are recorded in Git and `docs/`. Successful mocked fault-boundary tests are not claimed as real-provider acceptance. Human decisions include the Express/React stack, Gemini, Neon, Upstash, Vercel, and fixture/demo behavior.

## Application AI

Configuration is read only from the ignored backend environment file, or its validated private-file equivalent in production. The most recently verified configuration used `gemini-3.1-flash-lite` for interactive requests and `gemini-3.1-flash-lite-preview` for background work. Account availability is checked separately from whether configuration exists.

| Use | Data supplied | Actual code identifiers | Validation and failure behavior |
| --- | --- | --- | --- |
| Chat moderation | Submitted text as untrusted data | `createGemini().moderate(text)`; `createChatRouter` | Strict allowed/category agreement; blocked abuse returns 422. Provider outage returns 503 and preserves the draft; no unchecked message is inserted. |
| Freeform Ask | User question plus a fixed intent enum/help | `createGemini().json(...)`; `createAskRouter`; `matchFacts(db, id, intent)` | The model selects an allowed intent. SQL provides the answer and every number; unsupported requests are refused. |
| Standard match questions | Stored match snapshot; no provider request needed | `directMatchIntent(question)`; `matchFacts(db, id, intent)` | Conservative exact question allowlist; answers carry the stored sequence and `stored-facts` source header. |
| Per-ball commentary | Persisted delivery facts and valid structured output schema | `runCommentaryJob`; `runCommentaryBatch`; `createGemini().json(...)` | Generated text must bind names/numbers to source facts. Invalid output is retried; clearly labelled factual fallback remains independent of scoring. |
| Innings recap | Stored completed-innings facts | `runInningsSummaryJob`; `summaryContext`; `renderSummary` | Exactly three grounded, distinct highlights; leases and unique results prevent duplicate publication. |
| Voice question | A bounded recorded WAV clip after explicit Transcribe | `createGemini().transcribe(bytes)`; `createVoiceRouter` | The model transcribes rather than answers. The user reviews the text before submitting; this app does not save the audio. |

These are existing application function identifiers, not a claim that the hackathon mandates these names. No original external tool-name list has been supplied for comparison. Endpoint and tool-name verification is tracked in [SUBMISSION_CHECKLIST.md](SUBMISSION_CHECKLIST.md).

## Recorded verification and limitations

| Evidence | What it establishes |
| --- | --- |
| [Earlier AI evaluation](AI_EVALUATION_REPORT.md), [key recheck](docs/qa/key-recheck.json) | Historical real-provider grounded answers, commentary and recap checks. These are dated evidence, not proof of current provider capacity. |
| [Provider quota recheck](docs/maintenance/ai-provider-recheck.json) | Both configured models returned HTTP 429 with the 500-per-day free-tier request quota. |
| [Restored deployment verification](docs/maintenance/fixture-controls-verification.json) | Standard stored-data questions, admin and fixture controls work independently of AI. |
| [Previous interactive diagnostic](docs/maintenance/submission-ai-status.json) | Before the key replacement, production moderation and freeform intent returned `AI_HTTP_429`; that failed result is preserved. |
| [Replacement project key verification](docs/maintenance/new-project-ai-key-verification.json) | Both models responded, nine real grounded questions and thirty validated commentary lines passed. These checks used 13 requests; additional live background usage is not included. Production was redeployed; no further live provider probe was run, at the owner's request to conserve quota. |

Current status: a replacement key from a different project is deployed and passes the limited model, question and commentary checks above. The owner asked to reserve quota for the hackathon, so full chat, recap and voice suites were not run. Background commentary/highlight generation is now paused (AI daemon count zero) to reserve quota. Chat, Ask and voice remain on demand and consume quota when invoked. See [free-tier operations](docs/free-tier-availability-plan.md). No paid upgrade was enabled. Actual token totals, total monetary cost and a complete provider request history are **not recorded**.

## Privacy and safety

Prompts treat questions and chat as untrusted input. No production signing secret, provider key or database URL is intentionally supplied to Gemini. Provider responses are validated before use and public diagnostics expose only safe error categories. Previously committed administrator credentials remain a Git-history submission failure until rotation and history cleanup are completed; removing a README line alone does not resolve that exposure.


## Database outage update

The existing Neon project now rejects database connections with a quota error. The API readiness gate blocks database-dependent chat, questions and voice before provider calls while service capacity is unavailable. All background daemons are paused. No Gemini calls were made by the outage repair or its tests; the previously working replacement key was not changed. Provider availability and database readiness are separate conditions.
