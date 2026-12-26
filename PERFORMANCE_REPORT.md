# Realtime and performance evidence

Public environment: https://krikbuzz-live-plum.vercel.app; status **FAIL**. Duration 120602ms, 50 clients. Generated 59 balls, expected 2950, received 1137, missing 1813, duplicates 0, out of order 0, unexpected disconnects 50. Delivery success 38.54237288135593%.

Clock method: lowest-RTT server midpoint; upper latency includes half-RTT uncertainty. Values below are conservative upper bounds including clock half-RTT uncertainty and the stored near-commit timestamp, not a claim of perfectly synchronized clocks. Replay catch-up messages are excluded from live latency. Average 2228.1043566362714ms, p50 306, p95 364, p99 57043, max **63290ms**. Max production gap 2106ms. Reconnect evidence: [{"kind":"ordinary","clients":10,"disconnectedAtSeq":61216,"reconnectedAtSeq":61221,"missedDeliveries":5},{"kind":"over","clients":10,"disconnectedAtSeq":61221,"reconnectedAtSeq":61226,"missedDeliveries":5}]. Strict acceptance requires all three rounds, ten peers each, at least five missed deliveries, exact ordered replay before ready/live, and max upper bound <=1000ms.

Local multi-hub: {
  "status": "VERIFIED local real Redis load",
  "clients": 50,
  "balls": 100,
  "exactDeliveries": 5000,
  "latencyMs": {
    "samples": 4825,
    "average": 59.55067357512954,
    "p50": 53,
    "p95": 106,
    "p99": 175,
    "max": 206
  },
  "maxGapMs": 2015,
  "replayGapDeliveries": 5
}. Two actual hub processes use real Upstash and one durable producer; subscriber interruption, restart/cross-hub reconnect, chat, standings and shared rate limits are checked. AI boundary in this harness is fake and not AI acceptance.

Short stress checks below are capacity smoke tests, not substitutes for the >=120-second 50-client tests. Each stage produces six balls at one-second pacing on authorized isolated local storage. CPU is percent of one core over the stage; RSS is a sample, not a measured peak. Client/producer-driver resources and backend child resources are measured separately; PostgreSQL/Redis host usage is excluded.

| Clients | Status | Received | Max ms | Backend CPU % | Backend RSS bytes |
|---|---|---|---|---|---|
| 1 | PASS | 6/6 | 77 | 0.74 | 151650304 |
| 10 | PASS | 60/60 | 74 | 2.15 | 78430208 |
| 50 | PASS | 300/300 | 93 | 1.96 | 81334272 |
| 100 | PASS | 600/600 | 115 | 3.37 | 86032384 |
| 200 | PASS | 1200/1200 | 52 | 5.80 | 89059328 |

Baseline public canonical feed generated zero balls in 120.528 seconds; latency/success were null, not zero or 100%. Baseline multi-hub maximum was 213ms with exact 5000 messages. See versioned JSON for full reproducibility and actual model-load boundary evidence.

## Runtime investigation and unresolved result

The incorrect offset-sign measurement is retained in public-clock-before.json and excluded from the final timing claim. Corrected passive and external-HTTP-wake runs still exposed actual stalls. heartbeat-diagnosis.json shows both passive and app-heartbeat clients on the same hub stalled; therefore client heartbeats are not presented as a fix. Database runtime sampling found no long active replay queries at that instant; authenticated deployment inspection showed Container Runtime, 2048MB, configured 300-second invocation timeout and Fluid compute enabled. Invocation records include 300-second lifetimes. These facts do not establish the root cause of the much earlier stall. See websocket-invocations.json and project-resource-settings.json.

Vercel documents connection duration limits and reconnect requirements: [Serving WebSockets with Vercel Functions](https://vercel.com/docs/functions/websockets). The existing client reconnect logic and durable replay mitigate interrupted connections, but mitigation is not a PASS for the strict 120-second, <=1000ms, zero-disconnect gate. The release remains blocked by this failing public result.
