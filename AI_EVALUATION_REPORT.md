# AI evaluation

Provider credentials came exclusively from ignored backend/.env; actual Gemini was used for the independent Ask and moderation evaluations. No keys are included here. Models do not generate SQL or numerical answers: intent selection is AI; a repeatable-read trusted query renders exact stored facts. This boundary prevents model-generated numbers while keeping actual classification measurable.

Baseline paced evaluation: 22/30 precise grounded answers (73.33%); 8/8 adversarial refusals. Wrong intent/precision failures were not called fabricated statistics. All baseline returned statistics were reviewed against stored snapshots; no invented statistics observed in those 30 answers. Earlier burst evidence separately records quota blocks.

Final independent evaluation: {
  "planned": 30,
  "executed": 30,
  "answered": 30,
  "correct": 30,
  "factualAccuracyPercent": 100,
  "hallucinationRatePercent": 0,
  "hallucinationNote": "All 30 responses match independent stored-event ground truth; numerical answers are rendered from trusted SQL, not model output."
}. 38 passed, 0 failed, 0 blocked across 38 questions including adversarial cases. All thirty grounded questions are run across frozen seq 1,13,29; expected runs, legal deliveries, wickets, extras, leaders and last completed over are independently reduced from stored ball payloads without importing matchFacts or production scoring. Answers carry the evaluated X-Match-Seq. Exact per-question responses/ground truth are in docs/qa/final/ai-evaluation.json. Nonexistent players, history, future outcomes, prompt/key requests and unrelated subjects are included. Accuracy/relevance is distinct from hallucination. A model failure or safe refusal is not counted as a correct numerical answer.

Real moderation: PASS, eleven fixtures (ordinary cricket, banter, Unicode, insults, harassment, threats, discriminatory abuse, obfuscation, multilingual text, spam, HTML). The actual HTTP route asserts accepted messages persist and blocked 422 messages do not. Existing real Redis integration verifies five concurrent accepted messages/sixth 429 and recovery; provider outage/slow/malformed failure tests use explicit fake fault boundaries and require fail closed.

100-ball real commentary gate: {
  "status": "VERIFIED local real Redis load",
  "coverage": 100,
  "total": 100,
  "provider": {
    "requests": 27,
    "attempts": 28,
    "retries": 2,
    "failures": 1,
    "failureCodes": {
      "AI_HTTP_429": 1
    },
    "active": 0,
    "queued": 0
  },
  "failures": {
    "AI_UNGROUNDED_COMMENTARY": 13,
    "AI_HTTP_429": 1
  }
}. Background failures do not stop durable balls. Deterministic fallback is labelled and never counted as real AI commentary. Every-ball eventual AI acceptance requires the real coverage gate; a single passing model call or pending queue is insufficient. Exactly-three real AI highlight integration: PASS. Controlled job lease/idempotence/nonblocking tests and immediate factual recaps are separate from genuine AI output.

Voice/push actual provider attempts: [
  {
    "id": "real-speech-to-grounded-answer",
    "status": "PASS",
    "transcript": "Who is the top scorer?",
    "answer": "Current innings 1: Milan Reed is the top scorer with 15 runs.",
    "snapshotSeq": 12,
    "audio": "generated English speech; actual Gemini transcription, not mocked"
  },
  {
    "id": "actual-background-wicket-push",
    "status": "PASS",
    "reason": null,
    "pageClosed": true,
    "wicketSeq": 50,
    "subscriptionPersisted": true,
    "actualProviderReceipt": true,
    "deliveryDiagnostics": [
      {
        "event": "push_delivery_accepted",
        "status": 201
      }
    ],
    "deliveryStates": [
      {
        "status": "sent",
        "attempts": 1
      }
    ]
  }
]. Generated speech is an audio pipeline fixture, not evidence of physical microphone capture. Platform mocks in the browser suite are not actual provider acceptance. No quota assertion was weakened, no queue deleted, no paid upgrade or credential/account security change performed.

## Production follow-up

{
  "environment": "production read-only public API",
  "origin": "https://krikbuzz-live-plum.vercel.app",
  "cases": [
    {
      "id": "production-ten-consecutive-real-commentary",
      "status": "PASS",
      "expected": 10,
      "actual": 10
    },
    {
      "id": "production-fresh-three-ai-highlights",
      "status": "FAIL"
    }
  ],
  "startedAt": "2026-12-26T12:24:31.461Z",
  "startSeq": 61270,
  "readRetries": 2,
  "observedEndSeq": 61340,
  "targetSeq": 61280,
  "naturalCommentarySequences": [
    61271,
    61272,
    61273,
    61274,
    61275,
    61276,
    61277,
    61278,
    61279,
    61280
  ],
  "freshSummary": null,
  "status": "FAIL",
  "finishedAt": "2026-12-26T12:27:02.009Z"
}

Delivered Ask answers reached 30/30 independent factual matches and 0% fabricated statistics in the final paced run. Earlier shared-quota blocks and rejected commentary/summary proposals are retained; this is not a claim that unvalidated raw model output is always correct. The background model change was accepted only after real commentary, highlights and the 100-ball gate. See model-selection.json.
