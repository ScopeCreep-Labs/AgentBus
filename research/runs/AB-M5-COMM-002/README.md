# AB-M5-COMM-002 · Explicit payload instructions

2026-12-31 UTC. Does giving senders literal JSON arguments and receivers a lowercase worked example improve exact round trips? Expect all nine to pass. Repeat [COMM-001](../AB-M5-COMM-001/README.md)'s IDLE, DUPLEX and BURST in that order three times (ISO-034–036, 037–039, 040–042). Previous scores 1/3, 1/3 and 2/3. Keep all failures. This is a sequential comparison changing both prompts together; it cannot isolate their individual effects.

Base `d5f09054c9699892abf931d3d670f2040faeb31b` plus opt-in `AGENTBUS_PROMPT=strict` in the [controller](../../../experiments/recovery/communication.mjs). Same host, versions, temporary plan authorization, observer-first enrollment, GLM-5.4 initiator, MiniMax M4 receiver, eight steps, three admissions, four-minute watch, 60 s response and quiet checks, 295 s controller deadline and unchanged exact scoring. Record whether each enrolled action matches the supplied text. No repairs, replacements or production changes. Stop for unexpected recipients, loops, permission or plan problems.

## Observations

**8/9 full passes.** All 12 enrolled watches preserved the action text. All 18 requests matched their assigned nonce and key, received one exact keyed echo and were acknowledged. The table shows the slowest commit-to-ACK time per trial in seconds. The operator authorized the follow-up. The controller initiated each leg and withheld the first BURST event. No human intervention during the runs.

|Case|Round 1|Round 2|Round 3|
|---|---|---|---|
|IDLE|[034](AB-M5-ISO-034.jsonl) pass 6.779|[037](AB-M5-ISO-037.jsonl) pass 4.448|[040](AB-M5-ISO-040.jsonl) pass 3.343|
|DUPLEX|[035](AB-M5-ISO-035.jsonl) pass 14.147|[038](AB-M5-ISO-038.jsonl) pass 17.248|[041](AB-M5-ISO-041.jsonl) pass 12.978|
|BURST|[036](AB-M5-ISO-036.jsonl) pass 16.548|[039](AB-M5-ISO-039.jsonl) pass 11.814|[042](AB-M5-ISO-042.jsonl) fail 12.699|

ISO-042 relative to first commit: the first batch opened at +1 ms. The next commits arrived at +3 and +5 ms. Replay at +5246 ms. One inbox read covered all three at +7896 ms. The first ACK at +12364 ms completed the single-item batch. At +12513 ms the other two receipts were still pending and formed another batch. Their ACKs arrived at +12526 and +12699 ms. The second synthetic input arrived at +12710 ms. Two inbox calls, three sends and three ACKs by Nova. Four completed Atlas sends, three logical requests. The single-activation assertion failed before retry argument comparison. No duplicate replies or further token changes during quiet observation.

The [ISO-042 local test](../../../attention.test.ts) reproduces this ordering with a simulated clock. A control acknowledging the original batch item last leaves one admission unused. This demonstrates the effect of ACK ordering in that sequence. It does not establish a general fix. The text results improved over COMM-001; prompt changes, timing and model variation were not independently controlled. The earlier interrupted DUPLEX remains unexplained.

## Accounting and reproduction

|Scope|Input|Output|Reasoning|Cache reads|
|---|---:|---:|---:|---:|
|Participants|159746|14437|16483|523004|
|GPT-6.3 Astra coordinator|1310|593|0|356259|

Coordinator session deltas 05:28:47.644–05:44:49.030 UTC cover launch and progress updates, excluding preparation and analysis. Cache writes and reported costs zero; provider billing and plan consumption unknown. Matching `.time` files report elapsed, user, system seconds and maximum RSS KiB. Totals 942.53 s elapsed, 110.59 user, 17.89 system, highest RSS 504540 KiB. Temporary profiles removed; no recorded participant processes remained.

Run `node research/runs/AB-M5-COMM-002/verify.mjs` and `npm test` at the repository root without inference. The verifier checks recorded comparison flags, timing, tool counts and usage. Bodies are omitted. Empty-profile DUPLEX and BURST preflights and both scorer tests passed. For fresh authorized trials follow the [REP-001 procedure](../AB-M5-REP-001/README.md) with new IDs, `AGENTBUS_PROMPT=strict` in the launch environment and `idle`, `duplex`, `burst` in order. Use the [REP-002 host and software settings](../AB-M5-REP-002/README.md). Controller SHA-256 `334a644557c2ffefebcc5670f3a9892947f9cd20fe6303783ecc39038afae30f` for `experiments/recovery/communication.mjs`.
