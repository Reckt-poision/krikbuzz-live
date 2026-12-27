# Hackathon submission checklist

This is a targeted audit, not a declaration that every feature or provider is ready. The audited implementation, README, architecture document and AI usage log are now published together on the default `main` branch through a normal history-preserving merge. The initial one-commit/95-commit divergence is retained in the dated audit evidence; no force-push or credential rotation was performed.

| Requirement | Result | Evidence or action still needed |
| --- | --- | --- |
| Repository public | PASS | GitHub reports `PUBLIC`: https://github.com/Reckt-poision/krikbuzz-live. |
| Created after the brief unlocked | UNVERIFIED | GitHub `createdAt` is **2026-12-24 11:56:42 UTC / 17:26:42 IST**. The brief's unlock timestamp has not been provided. Earliest reachable project commit is dated 23 December; that is separate from repository creation and may matter if the rules prohibit pre-existing code. |
| No secrets in current files or history | FAIL | The live admin password was committed in six reachable README blob versions and was present in the old default-branch README. Removed from the current `main` and submission-branch README; that does not remove historical exposure. Rotation and a reviewed history rewrite are still required. |
| Live link works incognito | PASS FOR RECOVERED LOCAL DATA | Fresh mobile/desktop browsers return 200 without runtime errors or outage banners. New admin login, database readiness and ordered advancing WebSocket data pass against the new Neon project. Old cloud-only accounts/fixtures remain unavailable in the preserved quota-blocked source. See [recovery evidence](docs/maintenance/neon-local-recovery.json). |
| Free availability through 31 January 2027 | NOT YET ESTABLISHED | Live link currently responds, but the continuous Vercel/Neon architecture does not fit the verified free monthly allowances. Background AI is paused; an allowed host/cold-start decision is pending. See [free-tier plan](docs/free-tier-availability-plan.md). |
| README setup and `.env.example` | AVAILABLE ON MAIN | Native setup, commands, prerequisites and backend/frontend/Compose templates are linked. Cloud versus native PostgreSQL precedence is documented. |
| README test logins | PARTIAL | Public scorecards need no login and reviewers can register fan accounts. The recovery admin login was verified; its credentials are stored in ignored `.vercel/admin-access.json` for private handover. A pre-provisioned judge account was not created by this recovery. |
| README feature status and AI usage log | AVAILABLE ON MAIN | Feature status distinguishes current, earlier, blocked and device-unverified checks. [AI usage log](AI_USAGE_LOG.md) documents assistance, runtime functions/models and quota limitations. |
| Root `ARCHITECTURE.md` with diagram, data model and trade-offs | AVAILABLE ON MAIN | [Architecture](ARCHITECTURE.md) contains component flow, ER diagram, actual table invariants and deployment/AI/offline trade-offs. |
| Required endpoint names preserved | VERIFIED AGAINST AVAILABLE ROADMAP | Source routes retain the paths below. Five foundation contract tests passed; ten limited production HTTP checks passed. Authenticated mutation semantics are supported by prior isolated tests, not fresh production writes in this audit. |
| Required tool names preserved | UNVERIFIED AGAINST ORIGINAL BRIEF | The supplied roadmap does not prescribe a mandatory AI function/tool-name list. Existing code identifiers are documented in the AI usage log; the original naming section is needed before asserting compliance. |
| Default branch presents the final project | PASS | The latest implementation and documentation were merged into `main`, with the exposed password omitted from the current README. Historical credential exposure remains a separate failure. |

## Required API names

No endpoint or runtime tool was renamed by this audit.

| Method | Exact route |
| --- | --- |
| GET | `/api/health` |
| POST | `/api/auth/signup` |
| POST | `/api/auth/login` |
| GET | `/api/matches` |
| GET | `/api/matches/:id/balls?since=<seq>` |
| WebSocket upgrade | `/ws?matchId=<id>&since=<seq>` |
| POST | `/api/matches/:id/predictions` |
| GET | `/api/matches/:id/leaderboard` |
| POST | `/api/matches/:id/chat` |
| POST | `/api/matches/:id/ask` |
| POST | `/api/matches/:id/simulate` |

The original roadmap's examples `demo` and `since=0` remain supported. Public health remains exactly `{"status":"ok"}`; balls remain `{balls:[...]}` and Ask remains `{answer:...}`. New admin queue and diagnostic routes are additive. See [API contract](docs/api-contract.md), [limited HTTP checks](docs/maintenance/submission-contracts.json) and the [restored replay check](docs/maintenance/fixture-controls-public.json).

## Secret audit scope

Gitleaks v8.30.1 was downloaded from its official release and checked against the published archive checksum. It scanned all fetched, locally reachable branch history with fully redacted output. A second exact-value scan searched reachable Git objects for the configured provider/database/signing values and the live administrator password. Raw scanner output and credential values stay in ignored local files.

The confirmed finding is the administrator password. One scanner finding is a false positive on the migration script's comparison against the literal placeholder `[SENSITIVE]`; it is not an embedded signing secret. No matches for the configured service credentials were found by the exact scan. This does not prove absence of unknown or revoked credentials, unfetched pull-request refs, GitHub caches or copies in forks.

## Remaining decisions and blockers

The immediate live-functionality blocker is now Neon database quota (`53000`). The page startup bug is fixed, but database capacity and worker recovery remain necessary. See [outage recovery](docs/database-outage-recovery.md).

1. Approve rotation of the exposed live administrator password. Removing documentation alone does not revoke it.
2. Review a history cleanup, then approve rewriting affected remote branches. Commit hashes will change, clones must be resynchronized, and remote caches/forks may require separate cleanup. Do not delete production data or credentials for unrelated services.
3. Default-branch publication is complete; preserve that reviewed implementation when performing any later history cleanup.
4. Supply the official brief unlock timestamp and exact required tool-name list, if any.
5. The replacement Gemini project key passes both model checks, nine grounded questions and thirty commentary lines. Full chat, recap and voice rechecks are deferred at the owner's request to conserve hackathon quota; the earlier quota failure remains historical evidence.

The owner's earlier authorization excludes account security changes, so the password has not been rotated. This audit also does not authorize a destructive force-push implicitly. See the [remediation plan](docs/submission-remediation-plan.md) for the reviewable sequence.
