# AB-M4-002 · Recipient-only loss and project pause

2026-12-31 UTC. Does the current service allow an isolated recipient to recover a request sent during an outage while preserving a human pause? Expect one durable request and one admission after recovery, with zero admissions during pause. The operator approved scripted checks. GPT-6.3 Astra implemented and ran the harness on `phase-1/completion` based on `0c7ec9be8878aea826f3de616fcee994385c1dcb`. Linux x86-64, Ryzen 7 7800X3D, Node 26.13.0, MCP client 2.6.0, OpenCode 2.7.0 environment. No participant models, prompts, provider keys, plugins or live watches. CPU and peak memory unmeasured.

## Reproduce

Follow the [root setup](../../../README.md#reproduce-without-inference). From the repository root run each command twice:

```sh
bash experiments/recovery/test.sh
bash experiments/opencode/discovery.sh
```

The [recovery harness](../../../experiments/recovery/scenarios.mjs) starts one loopback service and a fresh schema-v7 store per case. Two [scripted peers](../../../experiments/recovery/client.mjs) have separate processes, working directories, homes, temporary directories and member credentials. They register, verify the roster and empty inboxes, and negotiate events. B subscribes once. A loopback proxy closes B's connections while A sends `Check sample` twice with key `once`. Both sends must return the same receipt. B must have one pending request and no admitted batch. The proxy rejects at least one retry before forwarding traffic again.

- **LINK:** B must receive a batch referencing A's request, read exactly one message, acknowledge it and finish with an empty inbox and two admissions remaining. No manual resubscription.
- **PAUSE:** Before the cut, the authorized human pauses publication. After HTTP returns, require 750 ms without delivery, all three admissions remaining, the pause still set and one pending request. The script explicitly resumes publication using the pause revision. Apply the same delivery checks as LINK. Each case times out at 18 seconds.
- **Discovery:** The [OpenCode script](../../../experiments/opencode/discovery.sh) uses two private client services with separate homes, projects, server passwords and member credentials. Both must list `attention.ready` with required grant and batch fields against the same AgentBus instance. Keep the first service running while starting the second.

## Observations

Times in milliseconds from the cut to the rejected request and the first forwarded HTTP 200 response, respectively. These are transport timestamps, not reply latency.

|Run suffix|LINK failed / restored|PAUSE failed / restored|Suite seconds|
|---|---:|---:|---:|
|01|927 / 2041|631 / 724|4.062|
|02|583 / 1238|97 / 1324|3.911|
|03|714 / 1673|547 / 2097|5.172|
|04|646 / 1080|301 / 1080|3.548|

All eight cases passed without retries of failed tests. The first two runs preceded a test-file rename and temporary-directory guard. Runs 03 and 04 ran concurrently with separate stores. Both two-client catalog checks passed. The 33 root tests and type check passed before/after the change in the merged-baseline and regression checks. Disposable workspaces were removed; no temporary diagnostics retained.

**Limits:** The SDK clients share a trusted OS account. The proxy simulates connection loss with one rejected retry. This cannot establish a backoff ceiling, behavior during a long partition, automatic inference, or recovery after a process restart. The project pause is distinct from disabling a client watch. The quiet window is a short regression check. Keep the longer [live protocol](../../../docs/feasibility.md#trial-matrix) separate.

Final harness SHA-256:

```text
882bd83bb9905e05870c17867cd75fa46b9065c5208dfe114bff2b547af6135c  experiments/recovery/client.mjs
380ef8588163291d65b68ebecfcc20faa4d9ff027ed204499f69933eefb0959c  experiments/recovery/scenarios.mjs
1302305fbfed93d29d23a0829dfa01a753018d26993aaecd7342491687927bd7  experiments/recovery/test.sh
b6d58280477e18f7b4cd8fdf0bb282b705028d573c8bba5240a475ed3e814bc5  experiments/opencode/discovery.sh
```
