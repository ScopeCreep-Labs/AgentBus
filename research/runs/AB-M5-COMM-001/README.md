# AB-M5-COMM-001 · Independent communication matrix

2026-12-31 UTC. Three sequential rounds of IDLE, SILENT, BUSY, DUPLEX and BURST on separate subscription-backed OpenCode services. Reserve ISO-019–023, 024–028 and 029–033 in that order; each attempt has its own `.jsonl` and `.time` here. Same authorization, observer-first setup, fresh private homes, plans and limits as [REP-002](../AB-M5-REP-002/README.md). GLM-5.4 initiates, MiniMax M4 receives; in DUPLEX both enroll and then reverse direction after idle. No production changes. Stop unsafe runs, retain every failure, never silently replace attempts.

Apply the [communication criteria](../../../docs/feasibility.md#trial-matrix): exact nonce echo keyed to each request and separate ACK within 60 s of commit. Observe both idle for another 60 s. SILENT requires zero new receiver inference or admissions despite info, project broadcast and duplicate SDK ACK. BUSY and BURST require the original barrier marker and commit during the call. BURST requests three parallel sends followed by one identical retry, withholds first event bytes to force one replay, and expects one activation. Distinguish new prompts from durable receipts and repeated tool calls. Keep three admissions and eight agent steps. Report tool and activation ordering.

Before participant inference, isolated empty-profile preflights passed for BURST and DUPLEX. Base `426555403718af93b71c5d21ddfe68c21474be33`. Initial SHA-256:

```text
9a6e7bd34b945795cc127e00af59963071aae0f890d58e9efe9c788c4c8f4522  experiments/recovery/communication.mjs
45701e07d71c3b0b1e4a45930ff71c026d6cebb8ba391ec1caa910004a5efab4  experiments/recovery/isolated.mjs
47d2712757be7fdef6bc60b808c38c9decb5af5e6d3210527a100c7b22dbf072  experiments/recovery/live-link.mjs
```

Round one passed all five cases. ISO-024 failed the exact-reply check: one synthetic input, one request read, one informational message to the correct sender and one ACK at 4.643 s. The launcher recorded `exact:false`; the redacted log cannot separate an incorrect reply body from a wrong retry key. Retain as a failed application-level result. Starting with ISO-025 add independent redacted match flags after evaluation. No prompt, permissions, timing or acceptance changes.

ISO-027 stopped with a generic error after Nova's first inbox call. No final database snapshot; cause unknown. Count it as a failed attempt with incomplete delivery evidence. Starting at 028 record error codes and allow the read-only controller up to 3 s for database contention as a precaution. Production limits and scoring unchanged. Communication script since 025: `fd04c70345e03a12ea4d8a999d8be1d312a5d50bbf1f9324a3fc3fcaaeaa440c`.

## Results

**10/15 passed. The release criterion remains unmet.** No replacements. Each cell links to the redacted trace; times are milliseconds from commit to ACK, even when payload validation failed. BURST shows the slowest ACK. DUPLEX lists the two directions in order.

|Case|Round 1|Round 2|Round 3|
|---|---|---|---|
|IDLE|[019](AB-M5-ISO-019.jsonl) pass 4130|[024](AB-M5-ISO-024.jsonl) fail 4643|[029](AB-M5-ISO-029.jsonl) fail 4534|
|SILENT|[020](AB-M5-ISO-020.jsonl) pass|[025](AB-M5-ISO-025.jsonl) pass|[030](AB-M5-ISO-030.jsonl) pass|
|BUSY|[021](AB-M5-ISO-021.jsonl) pass 9264|[026](AB-M5-ISO-026.jsonl) pass 8556|[031](AB-M5-ISO-031.jsonl) pass 9902|
|DUPLEX|[022](AB-M5-ISO-022.jsonl) pass 4744/16623|[027](AB-M5-ISO-027.jsonl) incomplete|[032](AB-M5-ISO-032.jsonl) fail 5843/17589|
|BURST|[023](AB-M5-ISO-023.jsonl) pass 13867|[028](AB-M5-ISO-028.jsonl) pass 17998|[033](AB-M5-ISO-033.jsonl) fail 12869|

029 and 033 had correct request keys, expected nonces and correctly keyed replies but failed exact body comparison on all four replies. The traces cannot distinguish punctuation, formatting or changed payloads. In 032 the first outbound body matched neither planned nonce. Both replies exactly echoed the actual messages. The scorer looked up the missing planned request and raised `TypeError`; the redacted flags independently identify the mismatch. These observations do not identify where text changed.

The 14 complete snapshots show 19 acknowledged requests and 19 informational responses across the positive cases. No extra synthetic inputs observed. SILENT showed no admissions or receiver token changes. All six barrier runs committed during the tool call. Synthetic inputs appeared 7–10 ms after release, then the inbox was read. Each original marker appeared in assistant text. No manual reprompt. Each BURST had four send calls, one three-item batch, one replay and one activation. The first two verified identical retry arguments. In 033 the earlier payload assertion prevented that comparison. Acknowledgement alone does not establish correctness.

## Reproduction and accounting

After checkpointing, the controller gained explicit missing-request and missing-reply errors plus two diagnostic flags: whether the keyed reply contains the original body verbatim and whether case and whitespace normalization makes it match. Exact scoring remains unchanged. These flags are unavailable retrospectively. Run `node --test experiments/recovery/communication.test.mjs` for synthetic examples.

Run `node research/runs/AB-M5-COMM-001/verify.mjs` from the root. The verifier checks the recorded observations and totals. It cannot reconstruct discarded message bodies or independently re-score early exact comparisons. For authorized new trials follow [REP-001](../AB-M5-REP-001/README.md) with fresh IDs and lowercase case names in table order. Use the [prompts and barrier](../../../experiments/recovery/communication.mjs), [launcher](../../../experiments/recovery/isolated.mjs) and [proxy](../../../experiments/recovery/live-link.mjs) at tag `research/AB-M5-COMM-001`. Launcher from 028: `69d9e2a9388a91b3cdfa3569270658b527783eaed0c45039e006791a19858b2f`. Same host, versions and settings as REP-002. The human view opened before both participants. No observer plugin. The operator authorized continuation; the controller initiated both directions sequentially and made the diagnostic changes above.

|Scope|Input|Output|Reasoning|Cache reads|
|---|---:|---:|---:|---:|
|Participants, including failed attempts|234147|18497|20221|508816|
|GPT-6.3 Astra coordinator|70340|4323|135|6029436|

Coordinator cumulative readings span 04:57:53.995–05:23:25.148 UTC, including diagnostics and a context checkpoint. This is session overhead; attribution to individual trials is unavailable. Cache writes and reported cost zero. Interrupted work and actual provider quota consumption unknown. Matching `.time` files give elapsed, user, system seconds and peak KiB: 1376.40 s elapsed summed across attempts, 179.05 user, 28.75 system, highest RSS 503216 KiB. No recorded participant processes or temporary profiles remained.
