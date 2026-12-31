# AB-M5-ISO-001 · Separate inference services

2026-12-31 UTC. Can one private OpenCode service trigger a live reply on another after a receiver-only link outage? One authorized five-minute pilot, `minimax-coding-plan/MiniMax-M4` receiver and `zai-coding-plan/glm-5.4` sender. Distinct private profiles and credentials on the same host. Only the existing coding plans are authorized. Stop on enrollment failure, wrong actor, unexpected activation, timeout or plan mismatch. Require one watch run, exact receipt-correlated informational reply and ACK within 60 seconds after restoration, then 60 seconds of quiet. No receiver prompt after enrollment.

Preflight: the first immediate MCP listing failed. With a bounded readiness check each clean service returned an initially empty list and connected within 400 ms on the next run. No credentials imported or participant prompts sent in preflight.

## Setup and reproduction

GPT-6.3 Astra controlled the trial on `phase-1/completion` based on `0c7ec9be8878aea826f3de616fcee994385c1dcb`. Linux x86-64, Ryzen 7 7800X3D, Node 26.13.0, OpenCode 2.7.0 environment, MCP SDK 2.6.0, protocol 2026-07-28. The operator explicitly approved temporary provider-specific credential imports into separate RAM-backed profiles for this trial. Each import streamed directly from the managed integration to a private standalone CLI via stdin. The harness checked that each profile started empty and afterward listed exactly one connection for the intended plan. No exports were printed, written as export files or committed. The private service stores held the imported credentials until cleanup.

1. Follow [root prerequisites](../../../README.md#reproduce-without-inference), use a graphical Chrome session and run `npm run web:build`. Run `node experiments/recovery/isolated.mjs` from the repository root. This runs the two-service preflight with no credential import or inference.
2. A live repeat requires fresh operator approval, both named coding plans, a new trial ID and `/tmp/opencode` on tmpfs. For an approved new ID, set `trial` to that ID (`AB-M5-ISO-NNN`, three digits), then run `APPROVED_PLAN_IMPORT="$trial" node experiments/recovery/isolated.mjs "$trial"`. Never reuse the authorization for 001. The launcher stops at 295 seconds. The plan credentials remain sensitive even on tmpfs. Use a trusted host.
3. The [controller](../../../experiments/recovery/isolated.mjs) contains both exact prompt templates. The [launcher](../../../experiments/recovery/live-link.mjs) signs in a human observer before creating participant workspaces. Separate loopback processes use distinct HTTP passwords, member tokens, homes, project directories, databases and ports under one OS user. Both use the build agent with eight steps configured and no requested sampling overrides. The controller checks the selected model and recorded assistant model IDs. Only Nova gets a grant. Its setup prompt requests one three-minute watch for `attention.ready`. The grant allows three admissions in five minutes.
4. With Nova idle, one active watch at zero runs and a bound stream, interrupt only Nova's proxy. Prompt Atlas once to register and send `isolated:1` to Nova's fresh UUID. The nonce here was `d25043b5-7d56-4705-a0f9-00a8b227035d`. Restore the link after Atlas finishes and the request is confirmed unread. No further prompt or watch repair. Require one silent `received ` + exact nonce reply keyed to the original request ID, the original ACK, one synthetic input to Nova, none to Atlas and one admission. Check again after a 60-second quiet window.

## Observed timeline

|UTC|Observation|
|---|---|
|03:16:01.144|Human observer ready.|
|03:16:03.415 / 05.176|Nova and Atlas connected on distinct private services.|
|03:16:16.231|Nova idle after enrollment.|
|03:16:16.240|Receiver link cut. Empty mailbox and three admissions remaining.|
|03:16:27.113|Atlas request committed.|
|03:16:35.265|Restored after 19.025 s and eight rejected HTTP requests. Request unread, no batch.|
|03:16:49.821 / 49.832|Batch opened and one synthetic input reached Nova.|
|03:16:51.020|Nova read the request.|
|03:16:53.189 / 54.324|Exact info reply and ACK. Batch complete, no replay.|
|03:16:56.051|Nova idle again.|
|03:17:56.063|Quiet check passed. One watch run, two messages and two unused admissions.|

**Pass for this one isolated LINK case.** From restoration to synthetic input: 14.567 s. Reply: 17.924 s. ACK: 19.059 s. No human repair. Separate client processes shared one host and one AgentBus server. The outage affected the recipient's AgentBus connection only. This does not establish reliability, independence across hosts or recovery after restarting a live inference process.

|Session|Input|Output|Reasoning|Cache reads|
|---|---:|---:|---:|---:|
|Atlas · GLM-5.4|3,135|185|36|0|
|Nova · MiniMax-M4|10,468|774|776|33,464|
|Total|13,603|959|812|33,464|

Nova setup included 9,463 input, 391 output, 557 reasoning and 9,332 cache reads. Both sessions reported zero cache writes and zero cost. Actual provider charges, quota usage, auxiliary provider calls, controller usage, CPU and peak memory were not independently measured. Both private process IDs were absent after cleanup and the profile and launcher directories were gone. No temporary diagnostics retained.

```text
058e9b704be497b35aa8d960a0f7a5ae4aec15a123b7f87dee117466943e36c3  experiments/recovery/isolated.mjs
65e657d3061bfc03ad0076daa23b5404100eb2ac50cdfaaa2d05533b05b74a92  experiments/recovery/live-link.mjs
54e3cad01b7b88ea7200a8f8d16c2ade9d0618074292faac5d2e80a3709c26a3  service.ts
d4d6b92ab6b24e4e6d21ad1483513f5b9b23a36c8e39683b41f6ecbd8fe03b11  attention.ts
```
