# AB-M5-ISO-008 · Server crash between admission and delivery

2026-12-31 UTC. One approved independent-service pilot using [the replication settings](../AB-M5-REP-001/README.md), same plans and limits. Does an existing receiver watch recover when AgentBus dies after admitting a request but before its notification reaches the client? Expect the original batch to replay once on the same grant, one automatic activation, exact reply and ACK within 60 seconds of issuing relaunch, then 60 seconds of quiet. Preserve the 30-second batch deadline. Do not retry or repair the watch. The harness restarts the server explicitly.

Preflight: the credential-free SDK rehearsal withheld delivery, killed the service, relaunched on the same port and confirmed the replayed event ID matched the original batch. The eight scripted restart and control cases also passed.

## Observations

**Pass, one attempt.** The human observer opened at 03:45:54.176 UTC before either session. Both private OpenCode processes survived. The proxy withheld the first receiver response bytes after admission and allowed 250 ms for the independent sender's response. SIGKILL ended the AgentBus process. Its replacement reused port 36521 and the same disposable SQLite database. The original watch recovered without a second prompt, resume or enrollment.

|UTC|Event|
|---|---|
|03:46:13.938|GLM-5.4 request committed.|
|03:46:14.124|Batch admitted; proxy withheld delivery at .125.|
|03:46:14.384|SIGKILL confirmed. One unread request, one active batch, two admissions left.|
|03:46:16.575|Controller issued relaunch after sender idle and zero receiver synthetic inputs.|
|03:46:16.728|Replacement listening. Same pending state after 2.344 s downtime.|
|03:46:19.245|Original batch replayed. MiniMax-M4 synthetic input at .256.|
|03:46:20.588|Request read.|
|03:46:23.473|Exact informational reply keyed to the request ID, 6.898 s after relaunch command.|
|03:46:24.803|ACK at 8.228 s, within original batch deadline. One admission left.|
|03:46:26.244–03:47:26.260|Receiver idle through quiet check. One watch run, one synthetic delivery, no duplicate.|

The harness checked the original batch and watch IDs in memory. The [redacted log](trace.jsonl) preserves timestamps and states without those IDs. The replay consumed a second admission but caused only one model activation. This tests an undelivered event with a surviving client. The wire cursor was not captured. Invalid cursors, a client dying after receipt, automatic process relaunch and host failure remain outside this live trial. The observer window stayed open; UI recovery was not scored.

|Scope|Input|Output|Reasoning|Cache reads|
|---|---:|---:|---:|---:|
|Participants|11,868|973|843|31,488|
|GPT-6.3 Astra coordinator|580|245|6|216,042|

Coordinator window 03:45:47.072–03:47:28.807 UTC excludes development and analysis. Reported cost and cache writes zero; subscription depletion and billing unknown. [GNU time](trace.time): 93.06 s elapsed, 11.03 s user, 1.79 s system, 491,560 KiB maximum RSS. No temporary diagnostics retained.

## Reproduce

Base `00a2612f9661861f8f5479eea3a227c65b4321d2`, Linux x86-64, Ryzen 7 7800X3D, Node 26.13.0, OpenCode 2.7.0 environment, MCP SDK 2.6.0. Same provider direction, prompts, eight steps, four-minute watch, 295-second controller deadline and subscription-only rules as REP-001. No variant or sampling override. From the repository root:

1. Replay recorded evidence with `node research/runs/AB-M5-ISO-008/verify.mjs`. No inference or authentication required.
2. With built web assets and Chrome, exercise the fault with `timeout 25s node experiments/recovery/live-link.mjs --dry restart`. Run `bash experiments/recovery/restart.sh` and `node experiments/recovery/isolated.mjs preflight restart` for scripted controls and separate client readiness.
3. Only with fresh approval for inference and temporary plan imports, follow [REP-001](../AB-M5-REP-001/README.md) using a new trial ID, fresh output paths and `scenario=restart`. The [controller](../../../experiments/recovery/isolated.mjs) supplies the exact prompts. The [launcher](../../../experiments/recovery/live-link.mjs) and [child](../../../experiments/recovery/restart-peer.mjs) implement the fault.

```text
dee17fe0405bec75d207e2fa131a51d581a880f5c513f2e4919cf5cfa412a61b  experiments/recovery/live-link.mjs
27eee9c164ca1c19a661036405b64b54d3085e6f8bbcf2ba56abd63ec291ec4b  experiments/recovery/isolated.mjs
652f69ed89ae59dae9996d0ba384927d0194bacad570677c844154c2ff5a5004  experiments/recovery/restart-peer.mjs
```
