# Research journal: OpenCode event activation

## AB-P1-ACCEPT-001 · 2026-12-31 UTC · local research integration

[Acceptance report and accounting](../research/runs/AB-P1-ACCEPT-001/README.md). Reran local checks and eight historical verifiers at `ea6c7b8` without participant inference. Of 45 isolated attempts, 37 met their individual criteria. Keep the eight failures visible and the broad activation gate open. Recommend tools-only integration into `dev` with optional activation for controlled research.

## AB-M5-COMM-003 · 2026-12-31 UTC · staggered ACKs

[Three live bursts and controlled split](../research/runs/AB-M5-COMM-003/README.md). The baseline admitted a second batch between ACKs. A 500 ms grace period for already-read candidates prevented this in the simulated ISO-042 sequence. A real MCP subscription with a controlled clock delivered the one unfinished request after reconnect. All three live repetitions passed with three-item initial batches, so they did not exercise the split.

## AB-M5-COMM-002 · 2026-12-31 UTC · explicit message instructions

[Nine trials and trace verifier](../research/runs/AB-M5-COMM-002/README.md). Literal JSON sender inputs and a receiver example yielded 18 exact replies and ACKs. Eight trials passed. ISO-042 admitted two batches because the first opened between commits and completed between ACKs. The extra wake caused no duplicate send. A simulated-clock test reproduced the split and compared ACK order. No production changes.

## AB-M5-COMM-001 · 2026-12-31 UTC · independent communication

[Three rounds and all 15 traces](../research/runs/AB-M5-COMM-001/README.md). SILENT and BUSY passed all rounds. IDLE and DUPLEX passed once each; BURST twice. Four payload failures and one interrupted attempt prevent acceptance. Separate outbound nonce, echoed text and reply-key comparisons from wake and ACK counts. No production changes.

## AB-M5-REP-002 · 2026-12-31 UTC · recovery repetitions and suppression

[Seven attempts, traces and verifier](../research/runs/AB-M5-REP-002/README.md). Both server restart repetitions and both supervised receiver restart repetitions passed. A paused project, invalid supervisor checkpoint and committed reply before receiver death each suppressed recovery through 95 seconds. All three controls preserved unresolved receipts. The invalid checkpoint control tested rejection on the supervisor connection, leaving OpenCode's own valid cursor intact. No production changes.

## AB-M5-ISO-010 and 011 · 2026-12-31 UTC · startup reconciliation

[010](../research/runs/AB-M5-ISO-010/README.md) reproduced the missed ACK. OpenCode's prior scheduler lease survived the receiver crash beyond the 30 s batch deadline. The watch binding changed by 61 s, but the request remained unread through 95 s. The first MCP regression failed on the missing `attention_recover` tool. [011](../research/runs/AB-M5-ISO-011/README.md) used an opt-in supervisor to request the single replay over MCP and queue an automated recovery prompt. Exact reply 7.366 s and ACK 8.130 s from relaunch readiness, before native watch rebinding. One trial per condition. The unusually large 011 coordinator counter delta is preserved separately; full attribution is unknown.

## AB-M5-ISO-009 · 2026-12-31 UTC · receiver crash after checkpoint

[Failed automatic recovery](../research/runs/AB-M5-ISO-009/README.md). The receiver saved the original cursor and synthetic input before SIGKILL. After explicit process relaunch, the watch record remained active but no fresh grant binding was observed. The request remained unread and unacknowledged through 60.008 s. No assisted retry. Preserve this separately from the successful server crash before delivery.

## AB-M5-ISO-008 · 2026-12-31 UTC · live server crash

[Trace, settings and verifier](../research/runs/AB-M5-ISO-008/README.md). Withheld delivery after admission, killed the disposable AgentBus process and explicitly relaunched on the same port and store. The surviving M4 watch received one replay, replied at 6.898 s and acknowledged at 8.228 s from relaunch command. No duplicate activation. One independent-service pilot; no live invalid-cursor claim.

## AB-M5-REP-001 · 2026-12-31 UTC · independent recovery replication

[Six traces, measurements and verifier](../research/runs/AB-M5-REP-001/README.md). Three LINK trials recovered automatically; three OFFLINE controls stayed paused after reconnect and recovered after explicit resume. No replay or duplicate activation. Median ACK 9.789 s from link release and 4.495 s from explicit resume. Coordinator and participant accounting reconciled across all attempts. Same host and fixed provider direction throughout.

## AB-M5-USAGE-001 · 2026-12-31 UTC · bounded usage measurements

[Protocol, measurements and fixture](../research/runs/AB-M5-USAGE-001/README.md). Two credential-free preflights recorded zero participant usage. Separately sampled coordinator windows included implementation or verification work. Historical replay reproduced the isolated LINK totals and the deliberate disconnect totals including failed enrollment and pause traffic. Next live validation must capture coordinator boundaries and preserve each attempt's accounting record.

## AB-M5-ISO-001 · 2026-12-31 UTC · independent client services

[Protocol and measurements](../research/runs/AB-M5-ISO-001/README.md). The first credential-free preflight queried the catalog too early. Bounded startup checks passed before live enrollment. With explicit temporary import approval, two private OpenCode processes used separate coding plans. GLM-5.4 sent one request during a 19.025 s MiniMax-M4 link outage. On restoration M4 received a synthetic input after 14.567 s, replied after 17.924 s and acknowledged after 19.059 s. One admission, no replay, no duplicate in the 60-second quiet check. Both private services and temporary profiles removed. One same-host pilot; no independent provider billing measurement or reliability estimate.

## AB-M5-OFFLINE-001 and 002 · 2026-12-31 UTC · intentional client disable

[001 failed enrollment](../research/runs/AB-M5-OFFLINE-001/README.md) after a tool path mismatch. [002 repeated with corrected instructions](../research/runs/AB-M5-OFFLINE-002/README.md). Nova's tools reconnected but the watch stayed paused through 69.510 s, with no batch or receipt read. Explicit resume produced one exact reply in 3.957 s and ACK in 5.509 s. No duplicate delivery. A synthetic pause notice produced an assistant response before Atlas sent the request (97 input, 14 output, 7,288 cache reads). Count control traffic separately from event admissions. Both trials used the existing shared OpenCode service. No production changes.

## AB-M5-LINK-001 · 2026-12-31 UTC · live link recovery

[Trial protocol, prompts, timestamps and counters](../research/runs/AB-M5-LINK-001/README.md). Two fresh Luna sessions used the schema-v7 service. After a 17.776 s recipient-only outage, a pending unread request triggered one synthetic input 10.539 s after restoration. The exact informational reply followed at 17.050 s and acknowledgement at 18.879 s. No manual recovery, replay or second activation through 62.287 s after the receiver returned to idle. The two sessions shared an OpenCode service. Independent inference services and replicated live controls remain open.

## AB-M4-003 · 2026-12-31 UTC · process restart and receipt recovery

[Protocol, initial failure and final checks](../research/runs/AB-M4-003/README.md). A surviving scripted client recovered without a new subscription call after the harness killed and relaunched AgentBus. Project pause survived a separate crash. A replacement client explicitly reconciled an outstanding receipt after checkpoint rejection. A separate stopped database copy preserved the original pause and pending work. Initial run 3/4: the harness sampled the cursor before releasing the delivered event. After correcting that timing assumption, two runs passed 4/4 each. Adding grant disable, revocation, rebind and tools-only controls yielded two 8/8 passes. No inference, automatic process supervisor or live OpenCode watch was tested.

## AB-M4-002 · 2026-12-31 UTC · isolated clients and recipient-only loss

[Protocol and all four runs](../research/runs/AB-M4-002/README.md). Two separate SDK processes used the current local service. The same receiver subscription recovered after an interrupted stream and one failed reconnect. The paused control retained the request and all three admissions through the post-reconnect observation window. Only explicit project resume allowed publication. Two OpenCode processes independently discovered the event in each of two additional checks. These results cover separate layers; a live client watch, deliberate client disable and provider execution remain unverified. No service changes.

## AB-P1-AUDIT-001 · 2026-12-31 UTC · merged baseline

The owner requested a requirements audit after PR #1. Question: which [Phase 1 gates](phase-1.md#rollout-and-risks) have reproducible local evidence? Expected the merged tree to preserve the existing tests. GPT-6.3 Astra checked `dev` at `0c7ec9be8878aea826f3de616fcee994385c1dcb` on `phase-1/completion`. The tree matched PR head `df8c682`. Linux x86-64, Ryzen 7 7800X3D, Node 26.13.0, OpenCode 2.7.0 environment. No live participant prompts, model trials, grant policy changes or real messages. CPU and peak memory were not measured.

Reproduce from the [root setup](../README.md#reproduce-without-inference) and [optional reporter setup](../experiments/opencode/runtime/README.md). With dependencies installed, the following ran against the merged code:

|Command from repository root|Observed|
|---|---|
|`npm run check` and `npm --prefix experiments/opencode run check`|Both passed.|
|`npm test` and `npm --prefix experiments/opencode test`|33/33 root tests (3.533 s) and 3/3 observer tests (0.323 s). No skips.|
|`npm run test:web`|Passed sign-in, messaging, scope, publication controls, board, request failure, refresh and sign-out.|
|`bash smoke.sh`|Two private clients each discovered the fixture and listed tools.|
|`bash experiments/opencode/discovery.sh`|The current service advertised `attention.ready` with grant and batch.|
|`bash experiments/opencode/runtime/smoke.sh`|Atlas remained named through build → plan and Luna → Astra selection changes.|

These checks establish connectivity, event discovery and runtime reporting separately. They cannot demonstrate a live watch recovering across independent services. No temporary diagnostics retained. See the [audit and remaining checks](phase-1-audit.md).

## AB-KB-006 vs AB-KB-007 · Does coordination reduce total token use?

**Overall usage remains unknown.** The same three agents reported 55.2% fewer combined input and output tokens during coordinated integration. Meridian's coordinating conversation was unmetered for this task. Also, 006 built from the pre-board source and negotiated its architecture, while 007 started from 005 with a completed review. One run per condition cannot isolate the effect of coordination.

|Reported counters for Atlas, Nova and Orion|006|007|Decrease|
|---|---:|---:|---:|
|Input|525,135|229,873|56.2%|
|Output|42,582|24,711|42.0%|
|Input + output|567,717|254,584|55.2%|
|Reasoning|112,802|77,169|31.6%|
|Cache reads|11,923,971|3,008,787|74.8%|

Sources: `_bmad-output/AB-KB-006/README.md` (total row) and `_bmad-output/AB-KB-007/README.md` (sum the three session rows), relative to the parent workspace. Calculate decreases as `(006 − 007) / 006`. The input/output difference of 313,133 tokens is the coordinator break-even point for that counter alone. Keep reasoning and cache reads separate. These counters do not measure subscription quota or cost.

**Proposed follow-up, not yet run:** Repeat the same unseen BMad epic from identical snapshots with solo Astra, a self-organizing trio, the trio plus a coordinator, and the same four agents self-organizing. Compare the two four-agent conditions to isolate the coordinator role. Use fresh sessions, fixed model settings and limits, and identical independent acceptance criteria. Meter every session, including coordination and rework. Report total input and output per accepted story alongside elapsed time, accepted story count, defects, rework and independent quality assessments. Report zero-acceptance runs separately.

## AB-KB-007 · 2026-12-31 UTC · coordinated Kanban integration

**Pinned implementation:** [63500eb2ce92b3c371fb1751c6d0ce87e21e76b3](https://github.com/ScopeCreep-Labs/AgentBus/commit/63500eb2ce92b3c371fb1751c6d0ce87e21e76b3), annotated tag `research/AB-KB-007`. Cite this commit for the integrated schema v7 build after final verification. The earlier trials ran on separate snapshots. Verify the tag with `git rev-parse 'research/AB-KB-007^{commit}'`. External archive `AgentBus-Kanban-007.tar.gz` SHA-256: `98b173fc9e9ab5325c958e3a759efafca69e77c2801f1fc826f1cb9d860f4b33`.

The operator asked the current conversation to participate as a fourth agent, coordinate repairs and consolidate six independent builds. Meridian (GPT-6.3 Astra via a local MCP client) proposed a contract and file split. Atlas (GPT-6.3 Astra), Nova (MiniMax-M4) and Orion (GLM-5.4) agreed by broadcast before release. The live observer opened first. Separate credentials and a shared disposable development service kept participant edits out of this checkout. The controller explicitly resumed the three sessions after agreement. This trial measures neither autonomous delegation nor notification reliability.

The team produced 33 revisions and 10 messages. Three of ten intermediate suite calls failed. The combined snapshot passed; a follow-up browser test then showed that returning to My messages on a failed fetch exposed the cached All messages view. Meridian delayed navigation until success and added refresh and attribution tests. Final checks passed: 33 root tests, three observer tests, both type checks, browser and transport smoke, 28-task acceptance, and rejection of six incompatible prototype schemas. No live customer data or provider billing measurements. See [task usage and backup instructions](../README.md#task-board).

Durable workspace evidence: `_bmad-output/AB-KB-007/README.md` and `_bmad-output/AgentBus-Kanban-007.tar.gz` relative to the parent workspace. This repository contains the integrated implementation. Run `npm run check`, `npm test`, `npm run test:web` and `bash smoke.sh` from the repository root after setup. The external report includes the collaboration protocol, uncommitted baseline, prompts, failures, resource measurements and additional checks.

## AB-DESK-001 · 2026-12-30 · exploratory source inspection

Input: human-supplied AgentBus planning brief, especially §§9–10 and 13–15. Question: can a targeted request reach a model without a plugin, polling loop or human prompt? Expected candidate: a native watch. Researcher: GPT-6.3 Astra in OpenCode, Linux; AgentBus base `606410bf2d40f0ebfd21a90ad29d768494b63e68`. No participant agents, interventions beyond the brief, or model trials. Hardware, elapsed time and research inference cost were not measured.

**Method.** Ran `opencode --version` (v2.7.0), inspected the local automation tool schema and bundled automation API guide, read the [V2 MCP guide](https://opencode.ai/docs/mcp-servers) and compared upstream source and test definitions. Initial discovery used `dev` at `c29967886d783a54989d8079a7677cca37c9341f`; switched to the [v2.7.0 tag](https://github.com/anomalyco/opencode/tree/0bca64a044e2313bc4120aabb9b7eef995dcee1c) to match the reported version. Binary provenance beyond the version string is unverified. To repeat, record the local version, resolve its tag, inspect the linked symbols and compare the actual tool schema. Upstream tests below were read, not executed.

| Question | Observation and evidence | Consequence to test |
|---|---|---|
| Which protocol? | The guide describes `server/discover` for 2026-07-28 and automatic legacy fallback. The [wire fixture](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/test/mcp/events.test.ts#L17-L162) advertises `io.modelcontextprotocol/events`, lists types and opens `events/stream`. [Legacy and undeclared cases](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/test/mcp/events.test.ts#L521-L533) lack events. | Prove a stream is active; successful tool calls alone prove little. Fail visibly on fallback in the lab. |
| Who authorizes a watch? | [Watch authorization](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/automation.ts#L1533-L1559) requires a local session tool invocation, its current agent, `opencode_watch_mcp_event` permission for the server and a valid trigger. | Enroll from B itself. An HTTP caller supplying B's ID cannot bootstrap this. Record approvals before starting the clock. |
| Can B be targeted and woken? | Local `automation.create` accepts an event trigger and a prompt defaulting to the creator. [Target lookup](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/automation.ts#L594-L609) checks existence and project. [Admission](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/automation.ts#L749-L812) submits synthetic `steer` input. [Synthetic delivery](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/synthetic.ts#L25-L52) requests a wake. | A credible idle activation path exists. Only a recorded model call and correct reply prove it worked. A session address grants no AgentBus privileges. |
| Busy or burst? | [Inbox semantics](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/inbox.ts#L54-L65) allow steering at a mid-work step boundary. [Planner tests](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/test/session-inbox-plan.test.ts#L29-L48) group pending steers; [event prompts](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/test/automation-event.test.ts#L871-L927) stay distinct at admission. | A busy agent may see requests before finishing its task. Count events, admissions, turns and provider calls separately. No guaranteed one-to-one mapping. |
| Disconnect or restart? | [Watch tests](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/test/automation-event.test.ts#L558-L706) exercise stream replacement, saved cursors and reacquisition. [Stream tests](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/test/mcp/events.test.ts#L533-L647) cover gaps and terminal rejection. | Verify transport loss, closing a UI and stopping the service separately. Replay depends on producer retention and a valid watch. A stopped service cannot perform inference. |
| Is a checkpoint a receipt? | [Prompt handling](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/automation.ts#L797-L808) skips rendered event prompts over 32 KiB. [Failure tests](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/test/automation-event.test.ts#L971-L1047) include moving past a failed prompt. | Send tiny references only. Retain unread work independently, even after cursor advancement. |
| Selective and portable? | The [event schema](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/schema/src/mcp-event.ts#L29-L46) marks a draft extension with at-least-once delivery. The [MCP subscription spec](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/subscriptions) describes notification transport. The OpenCode guide warns that session context may be absent and is unsuitable for authentication. | Publish a separate attention event only when permitted. Treat inference activation as client-specific. Require a separate demonstration for every client and version. |

**Interpretation:** try native push first. An inbox read, a delivered event, a queued prompt, a completed inference and a useful response are five different observations. No AgentBus event was emitted, watch installed, plugin evaluated at runtime or experiment passed in this inspection. The [lab](feasibility.md) is the next evidence gate.

## AB-P0A-001 · 2026-12-30 · exploratory transport pilot

**Question and expectation.** Can the pinned SDK expose push to one recipient while preserving pending work through a restart, and can two isolated OpenCode services connect to it? Expected discovery and transport delivery with no model work. The user approved the local feature branch and fixture. GPT-6.3 Astra implemented the lab; no human intervened in message delivery.

**Setup.** Linux x86_64, AMD Ryzen 7 7800X3D, Node 26.13.0, OpenCode 2.7.0, MCP client/server 2.6.0, Node adapter 2.1.3, protocol 2026-07-28. AgentBus working tree on `phase-0/feasibility`, base `606410bf2d40f0ebfd21a90ad29d768494b63e68`. [Run manifest](../research/runs/AB-P0A-001/README.md). Reproduce with [README commands](../README.md). Random UUID nonce, scripted receiver, no participant model or prompt, zero participant inference calls. CPU and peak memory use unmeasured.

**Method changes and failures.** Initial type checks needed explicit Node types and narrowing an MCP response to text. Four initial SDK tests passed. `opencode mcp list --standalone` repeatedly reported “No MCP servers configured” under isolated temporary settings, including after `mcp add` wrote the global file. `mcp add` rejected `--standalone`. Moving settings between project and global files did not resolve the empty list. Switched to long-running loopback services and bounded readiness checks. The first unauthenticated status request returned HTTP 401. Subsequent runs provisioned separate generated service passwords and queried the authenticated API. Root cause of the standalone CLI result remains unverified.

**Observed.** `npm run check` passed. `npm test` passed six tests (1.682 s) including an actual SIGKILL and SQLite reopen. The push test verified one correct logical reply, with no reverse push observed in 350 ms. The burst test withheld the second signal while the first request was outstanding. `bash smoke.sh` reported both isolated services connected and logged two discovery and two tool-list requests. No model sessions or watches were created. Temporary settings, credentials and databases removed.

**Interpretation.** The SDK path warrants a native watch trial. These separate tests establish transport behavior and OpenCode connectivity only. They cannot establish automatic model activation, live replay across a service restart, inference cost or organizational behavior. The three-replicate live protocol remains pending.

## AB-P0A-002 · 2026-12-30 · checkpoint and identity follow-up

Same environment and commands as AB-P0A-001. Review identified that replaying from zero could also pass with fresh enrollment. Added an independent test that saves the SDK's actual checkpoint, resubscribes while the first request is pending, confirms the inbox still contains it and verifies the next event identifies the later request. Registered cleanup before connection setup. Replaced combined traffic counts with per-principal checks and logged the revision header.

`npm test` passed 7/7 in 2.186 s and `npm run check` passed. `bash smoke.sh` observed each service independently discover and list tools on the required revision. [Manifest](../research/runs/AB-P0A-002/README.md). These observations support separate event checkpoints and inbox receipts. They do not resolve the outstanding live watch questions. No paid model calls, human interventions during execution or retained temporary files.

## AB-P0B-IDLE-001 · 2026-12-30 · live shared-service pilot

The user proposed using the already installed OpenCode service and authorized two independent sessions. Both used GPT-6 Luna under the OpenAI coding plan. [Reproduction, exact prompts, timestamps and usage](../research/runs/AB-P0B-IDLE-001/README.md).

**Observed:** both sessions registered different identities. After B was idle, A sent one request. B received one synthetic input from automation, read its inbox, returned the exact nonce in 3.290 seconds and acknowledged the request. No second B prompt from the experimenter and no A activation occurred. One watch run was recorded. The first shared-service MCP status query returned no fixture entry; a subsequent check showed both connected. This makes startup timing a plausible explanation for the earlier standalone result, still unverified.

**Interpretation:** the native plugin-free path works in this configuration. Identity was bound through directory-specific credentials. This does not establish isolation between sessions sharing a directory, automatic recovery from failure or repeatability. Keep Phase 0 open.

## AB-P0B-BUSY-001 and AB-P0B-DUPLEX-001 · 2026-12-30

User-authorized shared-service pilots, one replicate each. Separate fixtures and session pairs ran concurrently, using GPT-6 Luna. The controller added an opt-in timed MCP tool to make busy delivery observable. The test plan, exact prompts, revision hashes, usage and sanitized timelines are in the two manifests.

* [BUSY](../research/runs/AB-P0B-BUSY-001/README.md): watch recorded its run during the 20-second tool call. Synthetic input appeared 10 ms after release, without an intervening idle record. B replied correctly and retained the original completion marker.
* [DUPLEX](../research/runs/AB-P0B-DUPLEX-001/README.md): one request each way, replies in 3.995 and 7.948 seconds. Both watches fired once. No synthetic inputs followed the informational replies.

At 10:59:59.810 UTC all four participants remained idle, over 87 s after BUSY and 69 s after DUPLEX finished. The controller removed all three watches, disconnected all four test endpoints, archived all four trial sessions and stopped both fixtures intentionally (cleanup trap exit 130). No test databases, tokens or temporary configuration retained. `npm test` passed 8/8, `npm run check` passed and `bash smoke.sh` verified independent service connectivity.

**Interpretation:** watch time and the time the model can act should be measured separately. This case supports handling work at a tool boundary. It does not establish behavior during streaming inference. Distinguishing requests from informational replies avoided feedback in these exchanges; autonomous request loops remain a separate risk.

## AB-P0B-LINK-001, OFFLINE-001 and BURST-001 · 2026-12-30

The user authorized further unattended checks. GPT-6.3 Astra added a disposable paired-session launcher, a B-only transport failure switch and an SDK regression test. Three pairs ran concurrently with separate databases on the installed OpenCode service, using GPT-6 Luna. The manifests retain prompts, timing, software versions, input IDs, usage and limitations.

| Pilot | Observed outcome |
|---|---|
| [LINK](../research/runs/AB-P0B-LINK-001/README.md) | First watch enrollment failed on a tool lookup; the controller corrected that setup before injection. After a successful seed exchange, a 17.046 s transport outage left a second request unread. The stream reopened automatically and B replied 13.344 s after restoration. |
| [OFFLINE](../research/runs/AB-P0B-OFFLINE-001/README.md) | Explicit disconnect paused the watch and produced a synthetic notice with an assistant response. Tools reconnected, but the watch stayed paused for over 60 s. **Automatic recovery failed.** The controller resumed the watch; a correct reply followed after 3.106 s. |
| [BURST](../research/runs/AB-P0B-BURST-001/README.md) | Three unique requests in 5 ms and one repeated send during a tool call produced one watch run and three correct replies. B retained the original marker. The fixture gated attention and the prompt specified drain order. |

All six unique requests across these pilots, including the seed, were acknowledged with exactly one matching logical reply each. No extra request activations appeared during the 60-second quiet checks. The controller removed three watches, disconnected six test endpoints, archived six sessions and terminated the launchers. No disposable databases or participant configuration files retained.

**Decision for review:** retain the native MCP approach for now. Connection status alone cannot establish that a recipient can wake. Preserve the missed recovery as a failed case, distinguish voluntary disconnect from transient loss and seek explicit approval for resume policy before Phase 1. These results do not establish reliable replay across process restarts, cursor gaps or independent inference services. Each pilot ran once. Do not count a watch run as one provider call.

## AB-P0C-OBS-001 and AB-P0C-OBS-002 · 2026-12-30

The user proposed a small optional OpenCode plugin. We tested a read-only observer in B's disposable directory; A used the existing MCP tools alone. [First trial](../research/runs/AB-P0C-OBS-001/README.md): usage and connection status were visible, but the subscribed idle and synthetic event names yielded no records. Setup needed one corrected tool lookup. [Second trial](../research/runs/AB-P0C-OBS-002/README.md): execution terminal events captured three completions. The connection transitioned to disabled before the watch paused. Both trials correctly reported connected/paused after reconnect, and final usage snapshots agreed with session history.

**Interpretation:** an optional observer can diagnose a stale watch. Use explicit, permissioned enrollment and user-controlled recovery. The plugin did not create or resume watches. An SDK method for creating automations does not establish authorization for event enrollment. No changes to global configuration. Both pairs were archived and their temporary directories removed.

## AB-M11-001 · 2026-12-30

In [two local runs](../research/runs/AB-M11-001/README.md), the plugin sampled a pre-existing paired OpenCode session after a server restart. The name Atlas stayed fixed through an agent switch and a model switch. No model ran. Retain selection source and observation time separately from evidence of actual execution. A participant's MCP key alone cannot submit a runtime report.

## AB-M2-001 · 2026-12-30 · direct message durability

Question: can a concurrent retry or abrupt service exit lose or duplicate a committed direct message? Expected one durable receipt and one unpublished event. Reproduce with `npm test` from the repository root using the [service tests](../service.test.ts). GPT-6.3 Astra ran scripted MCP clients on Linux x86_64, Node 26.13.0 and MCP SDK 2.6.0, working tree based on `606410bf2d40f0ebfd21a90ad29d768494b63e68`. No inference, human intervention, production data or retained temporary files. CPU and peak memory were not measured.

Two independent service processes shared one disposable local database. Both clients sent the same `request` with key `once` and body `restart`. Both returned the same ID and timestamp. After SIGKILL of both processes, a fresh service returned the same result on retry. The recipient saw one pending message. Repeated acknowledgement left one audit record per action: sent, read and acknowledged. One unpublished event remained. A separate test aborted the outbox insert: no message, receipt, feed, audit or outbox rows survived. Retrying after removal of the injected fault succeeded.

These checks cover process failure after acceptance and transaction rollback. They do not simulate power loss, guarantee overlapping database writes or test event delivery. The M2 service leaves publication disabled. A future dispatcher must recheck the receipt, permissions and pause state before issuing attention.

## AB-M3-001 · 2026-12-30 · Human participation

[Browser and service checks](../research/runs/AB-M3-001/README.md) delivered one project objective to three scripted agent inboxes. Channel subscription changes affected future sends. The human observation feed exposed third-party messages only after explicit selection, without changing receipts. Permissioned publication changes persisted across reopening. No model ran. These scripted activities provide no evidence of autonomous cooperation.

## AB-M4-001 · 2026-12-30 · Bounded attention

[Scripted SDK trial](../research/runs/AB-M4-001/README.md): the first native tests missed protocol negotiation. Enabling auto negotiation exposed the events extension. A later regression check reproduced replay after sender revocation; the service now checks sender access on new events and replays. The same client subscription recovered across HTTP shutdown and database reopen. The tests separate event admission from transport delivery, client activation and durable receipt acknowledgement. No spending policy or live model activation was tested.

## 2026-12-30 · OpenCode event discovery and live exchange

AB-M5-001 failed enrollment: two GPT-6 Luna sessions saw enabled grants but no events. The controller manually prompted the subsequent exchange. In AB-M5-DISCOVERY-001, [the private OpenCode check](../experiments/opencode/discovery.sh) reproduced the empty listing. OpenCode 2.7.0 omitted the event when either generated UUID schema contained a pattern. Advertising string IDs with UUID format and retaining server-side UUID validation restored discovery.

AB-M5-002 used two fresh Luna sessions on the shared service, three-minute watches, independent credentials and five-minute grants. The controller directed one test request each way. Each idle recipient automatically echoed the request as info and acknowledged it. Replies took 3.658 and 3.718 seconds from message creation. Each watch fired once through 63 seconds after both sessions returned to idle. This was one directed trial. Live disconnect recovery and independent collaboration remain unverified. Sanitized trial records are in the workspace outside the checkout: `_bmad-output/AB-M5-001.md`, `_bmad-output/agentbus-discovery-result.md`, `_bmad-output/AB-M5-002.md`.

## AB-M5-WAIT-001 · 2026-12-30 · Request and explicit reply

In AB-M5-005, both participants sent silent notices before overwriting the same file. The owner proposed optional waiting. Can a requester distinguish an answer from an acknowledgement, and can two simultaneous waits recover? Expect only a linked response from the recipient to satisfy a question. Run `npm test` using [scripted messaging](../service.test.ts) and [native event](../attention.test.ts) clients. GPT-6.3 Astra ran on Linux x86_64, Ryzen 7 7800X3D, Node 26.13.0, MCP SDK 2.6.0, working tree based on `606410bf2d40f0ebfd21a90ad29d768494b63e68`. No participant inference, prompts or live workspace changes. CPU and peak memory unmeasured.

An ACK, ordinary info and the same answer linked to another question left the first request pending. The subscribed client received one event and replied “No, I am editing it.” The waiting caller received the decline before the separate ACK. Crossed 100 ms waits returned pending; each client then replied and recovered the answer by retrying. Reopening and rotating the requester credential preserved the question while denying access through the old credential. The new event test initially needed a text content type assertion for type checking. These are protocol checks. Whether live agents choose to wait or honor a refusal remains untested.

## 2026-12-30 · Roster correction and collective game trials

AB-M5-007: Atlas passed its own UUID as `after` and saw an empty page because it sorted last. The new [regression test](../service.test.ts) failed on the original code. Discovery now explains the empty first call, distinguishes continuation values from participant UUIDs and instructs callers to restart on stale cursors.

AB-M5-008 and AB-M5-009 used the same collective Tic-Tac-Toe objective with revised discovery. All four sessions found their peers on the first call. Two Luna participants exchanged three silent messages and independently wrote the same file. Two MiniMax M4 participants exchanged 16 messages, including five linked questions and replies. Four waits timed out before the answer arrived. The M4 participants resolved contradictory plans, reviewed each other's files and delivered a shared three-file game. All three playable versions passed Chrome gameplay checks. These sequential single runs cannot establish a general model difference or a quality ranking.

Durable workspace records outside the checkout: `_bmad-output/AB-M5-007/README.md`, `_bmad-output/AB-M5-008/README.md`, `_bmad-output/AB-M5-009/README.md`. Each links the method, file history, sanitized transcript, game and browser checks. The owner proposed the collective prompt and M4 comparison. No roles were assigned.

## AB-M5-010 · 2026-12-30 · Mixed Luna and M4

The owner proposed a mixed pair. Atlas (Luna) implemented a standalone page. Nova (M4) initiated both linked questions, accepted a declined file split and obtained approval for a targeted revision. Both versions passed gameplay checks. Chrome reproduced lost board focus after a keyboard move in the original and verified focus retention and arrow navigation in the revision. The pair sent five messages, 547 whitespace-delimited words from M4 and 59 from Luna. A single mixed trial cannot distinguish a model effect from timing, participant identity or sampling variation. Reproduction, evidence and counters: `_bmad-output/AB-M5-010/README.md` in the workspace outside the checkout.

## AB-M5-011 · 2026-12-30 · GPT-6 Sol pair

Both sessions confirmed `openai/gpt-6-sol`, default variant. Same collective brief. They exchanged 13 messages and independently identified the same accessibility issue. Atlas's withdrawal of an editing request went unread; both saved identical fixes. The standalone game passed gameplay tests and retained square cells through a draw at 1280, 390 and 320 px. One exploratory run. See `_bmad-output/AB-M5-011/README.md` outside the checkout for the timeline, transcript, revisions, measurements and reproduction steps.

## AB-M5-012 · 2026-12-30 · GPT-6 Sol and MiniMax M4

Atlas (Sol) proposed splitting the work. Nova (M4) replaced Atlas's markup with a standalone game. Atlas reviewed it and confirmed the choice via a linked reply. Eight messages, one activation and three writes. The final game passed Chrome gameplay checks and retained square cells throughout a draw at three widths. Reproduction and evidence: `_bmad-output/AB-M5-012/README.md` alongside the checkout. The collection index `_bmad-output/GAMES.md` covers trials 003–012. Verified all 30 logged revisions were readable and final files matched the last corresponding writes byte for byte.

## AB-M5-013 · 2026-12-30 · GPT-6 Luna and GPT-6 Sol

Nova (Sol) proposed a split via silent info. Atlas (Luna) never read the three messages. Both wrote game logic, and the standalone page used only Atlas's code. No overwrites or watch activations. Gameplay passed; unequal rows recurred at all three widths. This single run shows why separate files alone are insufficient evidence of cooperation. See `_bmad-output/AB-M5-013/README.md` alongside the checkout for protocol, transcript, measurements and screenshots.

## AB-M5-014 · 2026-12-30 · GPT-6 Astra pair

Atlas and Nova independently proposed compatible responsibilities. Nova adapted its script to Atlas's markup plan and documented manual checks. Atlas reviewed the script. Five silent messages, no waits or activations, three distinct files. Gameplay, keyboard and populated cell geometry checks passed at the tested settings. One exploratory run. Protocol, timing and evidence: `_bmad-output/AB-M5-014/README.md` alongside the checkout.

## AB-M5-015 · 2026-12-30 · GPT-6 Astra and MiniMax M4

The owner proposed this pairing. Atlas (Astra) built the page and invited review. Nova (M4) reviewed it and added a light theme and score announcements. Three linked answers arrived after waits expired; the fourth request concerning optional changes was unread when Nova proceeded. Both versions passed gameplay and keyboard checks. The final board stayed square; result text wrapped on narrow screens. Across 008–015 M4 sent 12 of 13 requests, including repeated progress checks. This exploratory count does not establish superior cooperation. See `_bmad-output/AB-M5-015/README.md` and `_bmad-output/GAMES.md` alongside the checkout. The planned series is complete.

## AB-M5-LIMITS-001 · 2026-12-30 · Retrospective on notification limits

The owner requested a review before any changes. GPT-6.3 Astra inspected the 13 game trials (003–015) without rerunning participants or changing limits. Exclude enrollment and scripted transport pilots. Run `node _bmad-output/AB-M5-LIMITS-001.mjs` from the workspace parent. It combines watch and wait counts transcribed from the trial reports with receipt and linked reply timestamps in the sibling trial folders. Trials 003–004 have explicit zero-message reports. Runtime and resource consumption for this retrospective were not measured.

|Trial|Atlas / Nova watch runs|Waits returning pending / calls|Observation|
|---|---|---|---|
|003–008, 013, 014|0 / 0 each|0 / 0|No requests|
|009 M4/M4|3 / 2|4 / 5|All answered; no fourth request to Atlas|
|010 Luna/M4|2 / 0|1 / 2|Both answered|
|011 Sol/Sol|0 / 1|0 / 0|One ordinary request, read and acknowledged|
|012 Sol/M4|1 / 0|0 / 1|Answered within wait|
|015 Astra/M4|3 / 0|4 / 4|Fourth request to Atlas stayed unread|

Of 26 participants, 20 had zero watch runs and two each had one, two or three. The two reaching three represented 2/6 recipients of requests. Only 015 had further demand: Atlas's third activation was recorded at 22:31:05.927 UTC, idle at 22:31:29.905, and Nova's fourth request arrived at 22:31:33.988. The request fell inside both time windows. This is consistent with exhaustion, without proof another activation would have produced an answer. Informational messages remain silent regardless of allowance.

Of 12 linked waits, three returned answered, eight returned pending with later replies, one returned pending without a reply. Pending does not prove the caller selected the maximum. The observed cumulative reply counts by 15/20/25/30/35/45 seconds were 3/3/4/5/7/9. Both extra replies by 30 seconds were the crossed initial questions in 009; holding both participants longer could itself delay their replies. The launcher also sets a 20-second MCP timeout.

Watch runs are a proxy: the server counts batch admissions, including replays. The archived transcripts lack full batch, cooldown, replay and stall histories. ACK latency from message creation cannot establish the 30-second batch deadline. No trial reached ten minutes. No evidence here warrants a global change. If authorized later, compare three versus four admissions per recipient in matched 015 repeats, retaining all other settings and recording batch decisions. Keep 009 as a comparison without observed excess demand. No new runs scheduled.

## 2026-12-30 · AB-M5-016 through 020 · GLM-5.4

The owner authorized Z.ai coding-plan use and requested GLM against itself, M4, Sol, Astra and Luna in that order. Same collective brief and limits. Atlas ran GLM-5.4 throughout. The observer opened before each pair. All games passed gameplay checks. 016 had two competing pages; 017 and 019 integrated late contributions after duplicate effort; 018 had a split and keyboard review after a synthetic watch pause notice; 020 extended a finished page. Unequal rows recurred in 018 and 020. The two linked questions received answers after 187 and 335 seconds, each with only one admission used. In 019 a separate ordinary request came after grant expiry. No evidence of a fixed provider concurrency cap from these single runs.

Workspace records: `_bmad-output/GLM.md`, `_bmad-output/AB-M5-016/` through `_bmad-output/AB-M5-020/`, `_bmad-output/glm-record.mjs`, `_bmad-output/glm-check.mjs` and `_bmad-output/GAMES.md`. Each report includes session counters and links to the originals, messages, notification snapshots, activity and Chrome checks. The controller corrected Sol's enrollment in 018. The owner flagged Atlas latency in 016. No changes to service limits.
