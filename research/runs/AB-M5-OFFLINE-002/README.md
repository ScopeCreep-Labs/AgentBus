# AB-M5-OFFLINE-002 · Reconnect with a paused client watch

Repeat [OFFLINE-001](../AB-M5-OFFLINE-001/README.md) with a fresh workspace, credentials, nonce and two default Luna sessions. Correct the catalog lookup instruction before starting. Same stop conditions, four-minute watch, three admissions maximum and five-minute infrastructure deadline. No retries within the trial. One 60-second negative control followed by explicit resume and a 60-second post-idle check.

## Reproduction and settings

2026-12-31 UTC, Linux x86-64, Ryzen 7 7800X3D, Node 26.13.0, OpenCode 2.7.0 environment, MCP SDK 2.6.0. GPT-6.3 Astra controlled the user-approved trial. Same branch, revision, unchanged launcher, service, membership permissions and software hashes as [LINK-001](../AB-M5-LINK-001/README.md). Two default `openai/gpt-6-luna` sessions on the same OpenCode service. OAuth subscription listed, no API key override. No plugin or sampling overrides added.

1. Follow LINK's launcher setup through enrollment. The live observer must be ready before creating participants. Do **not** signal the proxy. Use fresh identifiers when repeating. For Nova use the LINK prompt with `AB-M5-OFFLINE-002` in both places, `in 4 minutes` for expiry, insert “Search paths include the tools. prefix. Read the signature in a separate execute call before invoking tools.automation.create.” before “If granted”, and append “If notified of a pause, take no action and do not resume.”
2. Confirm idle, active watch, zero runs and the Nova directory. Use the OpenCode MCP disconnect operation scoped only to Nova's temporary `agentbus` entry. Verify disabled transport and paused watch. Once the pause notice is handled, give Atlas the LINK prompt with `AB-M5-OFFLINE-002`, recipient `6de6d684-1a00-46c8-8219-b3753bc2a79f`, key `offline:1` and body `afb0db20-ac38-494f-a3f7-29138360da39`.
3. Set `root` to the printed trial directory. Run `node experiments/recovery/offline-window.mjs "$root" pending`. Reconnect Nova's MCP entry, check connected transport and paused watch, then run the same command with `paused`. This [read-only checker](../../../experiments/recovery/offline-window.mjs) verifies durable state at both ends of a 60-second window. Compare session counters and watch runs independently. Checker SHA-256: `aff725603836019cd97a144de59ed1633929a21c6e3ce5fb4634046becd7426a`.
4. Only after the control passes, explicitly resume the original watch. Verify one synthetic request input, one exact reply using the request ID as retry key and a separate ACK within 60 seconds. After idle, run the checker with `quiet`. Check runs and usage before cleanup. Remove the watch, disconnect only the test entries, archive sessions and terminate the launcher.

## Observations

|UTC|Event|
|---|---|
|03:01:08.989|Observer ready.|
|03:01:33.981|Nova idle after successful enrollment.|
|03:01:33.992|Disconnect returned; MCP entry disabled.|
|03:01:35.106|Synthetic pause notice. One assistant response, idle at 03:01:36.156. No watch run.|
|03:01:46.657|Request committed. Confirmed unread before reconnect.|
|03:01:56.437|Tools connected, watch paused, zero runs.|
|03:01:59.708–03:02:59.711|One unread request, no ACK, zero batches, three admissions available at both boundaries.|
|03:03:05.947|Still connected and paused, zero runs. Nova counters unchanged since the pause notice.|
|03:03:05.949|Explicit resume returned active.|
|03:03:05.958|Batch admitted. Synthetic request input at 03:03:05.971.|
|03:03:07.053|Read; exact info reply at 03:03:09.906; ACK at 03:03:11.458.|
|03:03:12.643|Nova idle.|
|03:03:15.620–03:04:15.669|One completed batch, no replay, two admissions remaining. No additional message or receipt changes.|
|03:04:26.918|Launcher stopped after watch deletion, both disconnects and both archives succeeded.|

**Pass for intentional pause and assisted recovery.** The watch stayed paused through 69.510 seconds of reconnected tools before intervention. Reply latency from resume confirmation was 3.957 s and ACK latency 5.509 s. The final check found one watch run, two synthetic inputs for Nova (pause and request), none for Atlas, and 71.498 seconds of receiver idle time. One client-generated control notice consumed model tokens even though AgentBus admitted no work during the pause.

|Participant or phase|Input|Output|Cache reads|
|---|---:|---:|---:|
|Atlas|2,654|129|4,956|
|Nova setup|7,876|338|23,918|
|Nova pause notice delta|97|14|7,288|
|Nova resumed work delta|627|173|32,897|
|002 total|11,254|654|69,059|
|001 + 002 including failed setup|15,186|907|79,856|

Counters are session totals or differences between snapshots. Reported reasoning and cache writes zero. Reported cost zero for both 002 participants. Actual provider quota consumption, controller overhead, CPU and peak memory unknown. No claim about independent inference services, repeated reliability or the effect of different models. This test concerns deliberate client disable, separate from the project-wide publication pause and unexpected transport loss.
