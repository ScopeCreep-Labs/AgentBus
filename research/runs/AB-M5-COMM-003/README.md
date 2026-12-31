# AB-M5-COMM-003 · Staggered acknowledgements

2026-12-31 UTC. Baseline `97dbdcc0604942419af3a90e523f6f72b3d87d30`. Can we avoid the extra [ISO-042](../AB-M5-COMM-002/README.md) wake while keeping abandoned work eligible? The simulated-clock tests initially failed on baseline: one event instead of zero. Retain the 149 ms check and 335 ms ACK spread. Allow a fixed 500 ms after a completed batch ACK for already-read candidates, covering the measured spread. Check missing ACKs at 499/500 ms, new unread arrivals and remaining allowance. No change to replay, grant, deadline or wait limits.

Repeat the strict BURST procedure three times in order, ISO-043–045. Same [COMM-002 prompts and settings](../AB-M5-COMM-002/README.md), GLM-5.4 sends and MiniMax M4 receives on separate services, observer first. Require three exact replies and ACKs, one activation, original marker, retry verification, replay and 60 seconds quiet. Stop on unsafe activity. Preserve all attempts. Record initial batch size: if all requests enter together, these trials test for regressions only. The deterministic test controls the timing.

## Results

**3/3 live passes.** All nine requests received exact replies and ACKs. Each trial had four sender calls, a verified identical retry, a three-item initial batch, one withheld event, one replay, one receiver activation, three replies and the original task marker. No further token changes during quiet checks. No interventions after launch or replacement attempts.

|Trace|Slowest ACK from commit|
|---|---:|
|[043](AB-M5-ISO-043.jsonl)|12.958 s|
|[044](AB-M5-ISO-044.jsonl)|14.821 s|
|[045](AB-M5-ISO-045.jsonl)|13.089 s|

**Split timing evidence is scripted.** The [tests](../../../attention.test.ts) cover both ACK orders. A new subscription at +149 ms after the first ACK retained its final admission. A real loopback MCP client acknowledged the second item and left the third pending. At +500 ms on the simulated clock, only the third entered the next batch. Separate checks showed no admission at +499 ms unless new unread work arrived. The grace interval does not cover arbitrary delays. No live split occurred.

## Accounting and reproduction

Participant totals: 45,069 input, 4,808 output, 4,047 reasoning, 124,308 cache reads. GPT-6.3 Astra coordinator session changes 05:51:39.336–05:56:38.689 UTC: 1,040 input, 200 output, zero reasoning, 223,427 cache reads. This excludes preparation and analysis. Cache writes and reported costs zero; provider consumption unknown. Matching `.time` files show summed elapsed 290.79 s, user 33.53 s, system 5.46 s, highest RSS 496,420 KiB. No recorded participants or temporary profiles remained.

Run `npm test` for the controlled timing tests and `node research/runs/AB-M5-COMM-003/verify.mjs` for stored observations. For new authorized runs follow [COMM-002](../AB-M5-COMM-002/README.md) with fresh IDs, `AGENTBUS_PROMPT=strict` and `burst` three times. Same host, software, controller, enrollment and limits. The operator approved the follow-up. A no-inference preflight passed. SHA-256 of [attention.ts](../../../attention.ts) during the runs: `32cc050d54255310e3465e9c9ca2bfa369189d287203f0a8289455b52f57b2e2`.
