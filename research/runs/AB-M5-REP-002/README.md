# AB-M5-REP-002 · Recovery repetition and safety controls

2026-12-31 UTC. Fixed sequential series authorized by the operator. Two more server restarts (ISO-012 and 014), two supervised receiver restarts (013 and 015), then one each with a paused project (016), unknown supervisor checkpoint (017) and a reply already committed before the crash (018). Fresh profiles, live observer first, GLM-5.4 sender and MiniMax-M4 receiver on their respective coding plans. Same software and admission limits as [011](../AB-M5-ISO-011/README.md). No replacement attempts. Stop on unsafe dispatch, credentials or billing uncertainty, unexpected recipients or loops.

Score positives under [008](../AB-M5-ISO-008/README.md) and [011](../AB-M5-ISO-011/README.md): one exact reply and ACK in 60 seconds, one replay, one native activation and 60 seconds of quiet. For each safety control require no recovery dispatch or repeat delivery through 95 seconds after relaunch. Preserve the unresolved receipt. For 016 the human control fixture pauses the project after process death and before relaunch. For 017 substitute a random UUID in the supervisor's MCP subscription and recovery calls only; require both to reject it. For 018 kill after an exact informational reply but before ACK. No manual requeue or changes to the stored watch.

## Results

All seven attempts met their individual criteria. No replacement runs or human interventions after launch. Each positive produced one exact reply and one ACK before the original 30 s batch deadline, then remained quiet. Each safety control left the request stalled for review with two admissions remaining.

|Trace|Scenario argument|Reply (s)|ACK (s)|Observation|
|---|---|---:|---:|---|
|[012](AB-M5-ISO-012.jsonl)|`restart`|4.866|5.737|One replay and one watch activation.|
|[013](AB-M5-ISO-013.jsonl)|`recover`|9.509|11.398|One supervisor dispatch; original watch rebound.|
|[014](AB-M5-ISO-014.jsonl)|`restart`|7.298|8.195|One replay and one watch activation.|
|[015](AB-M5-ISO-015.jsonl)|`recover`|9.031|10.017|One supervisor dispatch; original watch rebound.|
|[016](AB-M5-ISO-016.jsonl)|`paused-crash`|—|—|Publication stayed paused; receipt remained unread.|
|[017](AB-M5-ISO-017.jsonl)|`invalid-crash`|—|—|Both supervisor requests rejected. Receipt remained unread.|
|[018](AB-M5-ISO-018.jsonl)|`answered-crash`|Before crash|—|One send tool call. Original reply persisted; no repeat.|

`restart` measures from the server relaunch command. `recover` measures from receiver readiness. The harness relaunched each killed process explicitly. With the earlier pilots there are three successes per positive scenario; these are two new repetitions each. All five receiver restarts retained a matching cursor and one native watch run, with a changed grant stream binding by the end of observation.

**Limits:** The negative controls demonstrate safe suppression. They do not establish automatic completion of ambiguous work. The invalid cursor was injected on a separate authenticated supervisor connection while the original client's saved cursor stayed valid. The reply case exercised one idempotent informational message, not arbitrary external effects. All runs used one host and fixed provider direction. The earlier native client failures in [009](../AB-M5-ISO-009/README.md) and [010](../AB-M5-ISO-010/README.md) remain relevant for installations without a supervisor.

## Usage and reproduction

|Scope|Input|Output|Reasoning|Cache reads|
|---|---:|---:|---:|---:|
|Participants|76,111|4,836|5,009|168,740|
|GPT-6.3 Astra coordinator|3,058|1,344|40|2,790,434|
|Total|79,169|6,180|5,049|2,959,174|

The [verifier](verify.mjs) records adjacent coordinator snapshots from 04:32:17.917 to 04:47:59.482 UTC. This includes launch commands and progress updates, excluding preparation and subsequent analysis. Cache writes and reported costs were zero. Provider billing, plan consumption and interrupted in-flight work are unknown. Each matching `.time` file records GNU time wall seconds, user seconds, system seconds and maximum RSS KiB. Combined launch time 886.77 s, user 85.59 s, system 13.73 s. Highest reported RSS 514,532 KiB. All recorded processes stopped and disposable profiles were removed.

Base `a1a2cc564031de346eb7b03f07bf621327e9fb15` plus the experimental changes. Linux x86-64, Ryzen 7 7800X3D, Node 26.13.0, OpenCode 2.7.0 environment, MCP SDK 2.6.0, protocol 2026-07-28. Private build sessions with eight steps, no sampling or variant override, three admissions, a four-minute watch and 295 s controller deadline. See [controller and prompt templates](../../../experiments/recovery/isolated.mjs) and [observer and fault launcher](../../../experiments/recovery/live-link.mjs). Each trace includes the nonce. Trial and member IDs vary per attempt.

Run `node research/runs/AB-M5-REP-002/verify.mjs` from the repository root to verify stored traces without inference. Empty-session preflight and the SDK replay rehearsal passed before live enrollment. For fresh authorized repetitions follow the [REP-001 launch procedure](../AB-M5-REP-001/README.md) with a new trial ID and output paths per row, the scenario arguments above, a separate human observer for each attempt and fresh temporary credential authorization. Preserve failed attempts without replacing them.

```text
a6ba0adfb59842a21f8466110c8287cccd28f972a77b4cd15e825bbae97f5c7d  experiments/recovery/live-link.mjs
52c87b1bb0c21246d13c3ac517b9bd351c8ba1ffbc6bbfa2aef00cac52001d46  experiments/recovery/isolated.mjs
```
