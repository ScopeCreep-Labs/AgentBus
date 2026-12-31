# AB-M5-ISO-009 · Receiver crash after a saved checkpoint

2026-12-31 UTC. One approved live attempt. Can a private OpenCode receiver recover an interrupted delivery after its watch saves the batch cursor but before ACK? Keep the [ISO-008](../AB-M5-ISO-008/README.md) plans and limits. Require one synthetic input and one watch run, verify the cursor against the original batch before and after SIGKILL, and confirm no ACK at process death. Relaunch only the receiver using its existing temporary home. Leave the receiver untouched for 60 seconds from listening. Require one exact automatic reply and ACK in that window, then 60 seconds of quiet on success. On timeout record the durable state before diagnostics. No requeue, repair prompt, enrollment retry or change to expiry.

Preflight: without importing credentials, OpenCode accepted a read-only query of the trial automation table and recovered the original empty session after the receiver process was killed and relaunched. This checks the setup only.

## Result: automatic recovery failed

One attempt, no retry. AgentBus and Atlas stayed up. Nova's watch had saved the original batch ID, and its synthetic input persisted, but Nova never read, answered or acknowledged the request during the observation. No assisted recovery was attempted.

|UTC|Observation|
|---|---|
|04:00:00.467|Human observer ready before both private services.|
|04:00:26.161|Batch opened; synthetic input recorded at .173.|
|04:00:26.187|One watch run, saved cursor matched the batch.|
|04:00:26.217|SIGKILL confirmed; at .219 the cursor still matched and the receipt was unread and unacknowledged.|
|04:00:26.334|Replacement process listening under the same home. One HTTP stream response at .635.|
|04:00:30.604|Sender completion recorded; the controller logged the earlier listening timestamp as the observation start.|
|04:00:56.161|Original batch deadline.|
|04:01:26.342|60.008 s after listening: one request, no read, ACK, reply or replay. Two admissions remaining. Same saved watch status, position and run count. No new grant stream binding observed.|

The raw batch row still said `active`. Its expired deadline and unresolved receipt meet the [observer's stalled-work condition](../../../attention.ts). A stream response alone cannot identify a watch subscription. The saved `active` state cannot establish a working listener. This trial cannot distinguish a startup problem from interrupted prompt processing or other causes. An already saved cursor also suppresses replay of that batch under the current server rules. Check the authorized inbox after a restart and examine previous side effects before retrying work. Respect intentional pauses.

## Accounting

|Scope|Input|Output|Reasoning|Cache reads|
|---|---:|---:|---:|---:|
|GLM-5.4|3,264|196|67|0|
|MiniMax-M4|5,184|366|674|13,568|
|GPT-6.3 Astra coordinator|491|180|7|249,479|

Coordinator readings cover 03:59:55.511–04:01:29.108 UTC, excluding preparation and analysis. Nova's reported counters were unchanged from enrollment. A killed process may omit in-flight provider usage. Reported costs and cache writes were zero; actual plan consumption and billing unknown. [GNU time](trace.time): 86.70 s elapsed, 11.52 s user, 1.84 s system, maximum RSS 503,372 KiB. Harness exit 1 reflects the unmet ACK criterion. [Sanitized trace](trace.jsonl) retained; temporary profiles and database removed.

## Reproduction

Base `d154b8a6a2c2fa929f4cd22bc813254246b64a3a` with the updated [controller and exact prompt templates](../../../experiments/recovery/isolated.mjs), SHA-256 `5772d30f95e85c97ddf727f2e3fe0e13be0b5d973ea802678158d83c5e49111e`. Same launcher, host and software as ISO-008. OpenCode 2.7.0 environment, independent build sessions with eight steps and no sampling overrides. Four-minute watch, three admissions, 295 s controller deadline.

1. From the root run `node research/runs/AB-M5-ISO-009/verify.mjs` to check the **negative** evidence without inference. The verifier checks recorded match flags; raw cursor values stay private.
2. With the [isolated prerequisites](../AB-M5-ISO-001/README.md), run `node experiments/recovery/isolated.mjs preflight client` for a credential-free empty-session crash rehearsal.
3. For a separately approved repeat follow [REP-001](../AB-M5-REP-001/README.md) with a new ID and `scenario=client`. The controller samples only the disposable watch's `automation.event_position` cursor match, status and run count read-only, checking every 25 ms after admission until the checkpoint and synthetic input are present or the limit expires. It kills only the receiver, confirms the unresolved receipt and saved match, then explicitly relaunches the process. No session API calls to the replacement until the observation window ends. No user intervention during the trial.
