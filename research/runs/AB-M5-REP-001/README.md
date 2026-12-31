# AB-M5-REP-001 · Independent recovery replications

2026-12-31 UTC. Prospective fixed sequence, approved by the operator: ISO-002/004/006 LINK alternating with ISO-003/005/007 OFFLINE. No replacement attempts. Same host and plans as [ISO-001](../AB-M5-ISO-001/README.md). Each attempt starts a fresh observer, profiles, services, database and sessions. GLM-5.4 sends; MiniMax-M4 receives. No OpenAI participant. Keep the 295 s deadline, three grant admissions, eight build steps and a four-minute watch for both conditions.

Can automatic recovery and intentional pause preservation repeat on independent processes? After enrollment, cut only the recipient link or deliberately disable its MCP entry. Send one nonce while disconnected. Require unread pending mail and no admission. For OFFLINE, reconnect tools and require the same paused watch and unread mail through 60 s, then explicitly resume. Record pause notifications separately. Measure from the controller's release command through exact reply and ACK (60 s maximum), then check another 60 s after idle. Require one delivery activation, one complete batch, no replay, no extra mail. Preserve failures. Stop the series on credential or billing uncertainty, unintended recipients or loops.

## Observations

All six attempts passed on the first enrollment. The operator authorized the series; GPT-6.3 Astra launched each attempt and sampled its own session between runs. The harness issued each OFFLINE resume. No human repair or additional receiver prompt occurred.

|Evidence|Condition|Reply (s)|ACK (s)|Participant input|Output|
|---|---|---:|---:|---:|---:|
|[002](AB-M5-ISO-002.jsonl)|LINK|14.556|15.401|9,677|1,060|
|[003](AB-M5-ISO-003.jsonl)|OFFLINE|4.455|5.418|17,125|1,034|
|[004](AB-M5-ISO-004.jsonl)|LINK|8.214|9.075|12,511|866|
|[005](AB-M5-ISO-005.jsonl)|OFFLINE|3.728|4.495|16,448|797|
|[006](AB-M5-ISO-006.jsonl)|LINK|8.395|9.789|11,345|954|
|[007](AB-M5-ISO-007.jsonl)|OFFLINE|2.741|3.470|21,174|1,143|

Each LINK outage rejected eight HTTP requests. Each OFFLINE reconnect preserved the pause for at least 60 seconds; the clock for the table begins at explicit resume. Each delivered one exact reply and ACK, with no replay or duplicate activation. Receiver counters stayed flat across the paused controls and both agents' counters stayed flat in the final quiet controls. Three synthetic pause notices together used 13,906 input, 169 output, 147 reasoning and 2,688 cache reads. These are included below.

|Scope|Input|Output|Reasoning|Cache reads|
|---|---:|---:|---:|---:|
|Participants|88,280|5,854|4,845|213,236|
|Coordinator|2,622|1,156|27|1,029,656|
|Combined|90,902|7,010|4,872|1,242,892|

The [verifier](verify.mjs) pairs each final accounting event with adjacent coordinator snapshots. The window 03:25:06.462–03:39:32.634 UTC includes launch commands and progress updates, excluding harness development, preflight and subsequent analysis. Cache writes and reported costs were zero. Provider billing, plan depletion and auxiliary calls remain unverified. Cache reads are reported separately; these counters do not translate directly to price.

Each `AB-M5-ISO-NNN.time` file contains GNU time elapsed seconds, user CPU seconds, system CPU seconds and maximum RSS in KiB. Launches totaled 817.40 s elapsed, 65.77 s user and 10.68 s system. Largest reported RSS was 499,964 KiB; this is not a simultaneous sum across processes. All twelve service PIDs and temporary profiles were gone after the series.

## Reproduction

From the repository root, `node research/runs/AB-M5-REP-001/verify.mjs` checks the saved traces and totals without inference. `npm test` passed 37 tests and `npm run check` passed. Base `0c7ec9be8878aea826f3de616fcee994385c1dcb` plus local Phase 1 changes; Linux x86-64, Ryzen 7 7800X3D, Node 26.13.0, OpenCode 2.7.0 environment, MCP SDK 2.6.0. No sampling or variant overrides. Exact prompts in [isolated.mjs](../../../experiments/recovery/isolated.mjs); fresh UUIDs and nonces each time.

Follow the [isolated setup](../AB-M5-ISO-001/README.md) including credential-free preflight and obtain fresh approval for any new series. For each fresh `trial` ID set `scenario` to `link` or `offline` as above. Set `out` to a new durable evidence path. Use the [coordinator protocol](../AB-M5-USAGE-001/README.md) at each boundary. Inspect results before continuing.

```bash
set -o pipefail
APPROVED_PLAN_IMPORT="$trial" /usr/bin/time -o "$out.time" -f '%e %U %S %M' \
  node experiments/recovery/isolated.mjs "$trial" "$scenario" | tee "$out.jsonl"
```

SHA-256 of the experimental code:

```text
a95c40f4683ce52b062b9d450dc35a08fa208418272193313cb608df729806ad  experiments/recovery/live-link.mjs
f7a5b6cee9e9613fbf2e809d9ef86205f28486880fa272fc1b0d937952c48158  experiments/recovery/isolated.mjs
f1d2562cf819ef4f804b33de5197b1e723a15cde55754db12253e6387c415b14  experiments/recovery/usage.mjs
```

Three observations per condition on one host with fixed sender and receiver cannot establish a general reliability rate. Outage duration depended on sender completion. The release mechanisms differ, so these latencies cannot establish a provider speed advantage. Live process restart, checkpoint gaps, reversed roles and other workloads remain untested in this series.
