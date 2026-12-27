# Free-tier availability through 31 January 2027

The owner requires a working public link through 31 January 2027 and permits only free tiers listed in the hackathon brief. This document does not promise future uptime or claim that the current architecture fits those limits.

## Current outage update

Update, 27 December: the site now uses a new free Neon project restored from the separate local database. Simulator and publisher have resumed; AI remains paused. The old quota-blocked cloud project is preserved. A high-volume demo innings listing was reduced to the current cycle. This restores current service but does not resolve the continuous January worker/compute budgets below. See [recovery evidence](maintenance/neon-local-recovery.json).

Before this recovery, Neon refused connections with a quota error and all three background daemons were paused to preserve resources. The API readiness gate continues to serve the shell/liveness independently and returns safe 503 responses if data becomes unavailable. The earlier budget measurements below remain historical. See [database outage recovery](database-outage-recovery.md).

## Changes applied

- Kept the existing public project, Neon records, live simulator, publisher, chat moderation and Ask.
- Scaled only the `ai` daemon to zero and set its checked-in default instance count to zero. Automatic commentary and highlight generation are paused to reserve the replacement Gemini project's quota; factual fallback and saved highlights remain available. Pending jobs are preserved.
- Stopped further AI acceptance testing. The already-finished checks used 13 provider requests; live background use before the pause was additional and was not measured by those tests.
- No paid plan, billing upgrade, database deletion or historical-data cleanup was performed.

The site remains https://krikbuzz-live-arena.vercel.app. The pause does not disable on-demand chat moderation, freeform Ask or voice transcription; those can still consume quota when a user invokes them.

## Verified limits and measurements

| Resource | Evidence | Consequence |
| --- | --- | --- |
| Vercel web service | The account reported 12.79 / 360 GB-hours of Provisioned Memory at inspection. [Hobby allowance](https://vercel.com/docs/plans/hobby). | This is a separate meter from daemon memory; do not count it as remaining worker capacity. |
| Vercel daemons | Hobby has 420 worker GB-hours and 5 active CPU-hours per month; 1 GiB is the minimum daemon size. [Daemon limits](https://vercel.com/docs/daemons/limits). | Two always-on 1 GiB core workers require 48 GB-hours/day, or 1,488 for January. Even combining them into one minimum-size worker would require 744, above 420. Pausing AI alone cannot make continuous January operation fit. |
| Neon | Free includes 100 CU-hours per project/month, 1 GB project storage and 5 GB network transfer. [Neon plans](https://neon.com/docs/introduction/plans). | A continuously active 0.25 CU database uses 186 CU-hours over 31 days. That illustrative minimum-size calculation already exceeds 100; the actual endpoint size and usage meter were not available in this inspection. |
| Existing database | Read-only PostgreSQL inspection reported 409,944,064 database bytes, 104,016 balls and 91,835 unfinished AI jobs. | `pg_database_size` is not the Neon billing storage meter. Continued demo writes grow storage; no records were pruned. |
| Gemini | The replacement project responded in the limited checks. Earlier free-project daily quota exhaustion is recorded. | Avoid tests/backfill outside presentation needs. A new key does not imply unlimited requests. |

Vercel stops Hobby daemons when their quota is reached, until the next calendar month or a plan upgrade. A new project name in the same team does not change that budget. Worker and web usage must be reviewed separately.

## Compliant hosting decision still needed

The actual allowed-hosting list and whether sleeping/free cold starts are accepted have not been supplied. The available project roadmap prefers Vercel but does not enumerate the brief's free-tier list.

If a sleeping free host is permitted, an HTTP/WebSocket container that wakes on real traffic can keep a public URL usable while reducing idle database and worker usage. For example, [Render Free](https://render.com/docs/free) documents 750 monthly instance hours, a 15-minute idle sleep and an approximately one-minute wake-up. That is a candidate only if the brief permits it, the owner can connect an account, and its limits/behavior pass the actual acceptance checks. It has not been provisioned or selected by this work.

A sleeping configuration would also need an explicit decision about the existing zero-viewer, continuously running simulator requirement. Do not silently weaken that requirement or claim a sleeping host meets it. No artificial keep-alive traffic is part of this plan. If uninterrupted zero-viewer simulation is mandatory, a compliant always-on free runtime and sufficient database capacity are still necessary; the current free Vercel/Neon combination does not establish that.

## Presentation operations

For an authenticated owner CLI, start background AI only when needed:

```sh
npx vercel daemons scale ai iad1=1 --project krikbuzz-live-arena --scope hacthon1
```

After the presentation, pause it again:

```sh
npx vercel daemons scale ai iad1=0 --project krikbuzz-live-arena --scope hacthon1
```

The explicit scale override takes precedence over `vercel.json`. The checked-in default is zero so resetting overrides keeps AI paused. Resuming the current worker also resumes its existing historical backlog behavior; it can spend quota quickly and should not be left running unattended under the free allowance.
