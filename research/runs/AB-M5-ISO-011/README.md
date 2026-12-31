# AB-M5-ISO-011 · Opt-in startup reconciliation

2026-12-31 UTC. Repeat [010](../AB-M5-ISO-010/README.md) with `recover`. Immediately after verified receiver death and explicit process relaunch, the supervisor reads the local watch checkpoint and requests one bounded replay through MCP. Only if the original watch remains active and the server admits recovery, queue one automated prompt in the original session to handle the returned request ID using the enrolled instructions. No manual retry, watch replacement or permission change. Require one exact reply and ACK in 60 s, one native watch run and one recovery admission. Check eventual watch rebinding and a further 60 s quiet window. This tests supervised startup, separate from native watch recovery alone.

## Observations

**Passed once.** The [trace](trace.jsonl) records one synthetic delivery before the crash and one supervisor dispatch after it. The original watch remained at one run. The server charged one initial admission and one replay, leaving one admission. No new grant, stream takeover by the helper, operator requeue or manual receiver prompt.

|UTC|Observation|
|---|---|
|04:15:28.195|Batch opened. Synthetic input at .205, matching saved cursor at .221.|
|04:15:28.256|SIGKILL confirmed. Cursor persisted; no read or ACK.|
|04:15:28.378|Replacement process listening on the original private profile.|
|04:15:33.204|Replay charged 5.009 s after admission. Supervisor dispatch at .208.|
|04:15:34.222|Inbox read; exact reply at 04:15:35.744 and ACK at 04:15:36.508.|
|04:15:59.397|Complete before the 30 s deadline; original stream binding still unchanged.|
|04:16:29.380|New stream binding and renewed leadership lease by 61.001 s.|
|04:18:03.425|Passed quiet control. Two messages and one watch run.|

Reply and ACK took **7.366 s** and **8.130 s** from receiver readiness. Compare [010](../AB-M5-ISO-010/README.md): the same checkpoint survived and the stream also rebound, yet the unresolved batch stalled without reconciliation. These are single same-host trials. The work was an idempotent echo. No general exactly-once guarantee follows for arbitrary side effects or for crashes after reading. Plain OpenCode startup still needs a supervisor to invoke the helper.

## Accounting and reproduction

GLM-5.4 and MiniMax-M4 together reported 12,414 input, 984 output, 604 reasoning and 30,940 cache reads. GPT-6.3 Astra coordinator session counter differences from 04:15:04.711–04:18:06.716 UTC were 155,220 input, 4,597 output, 7 reasoning and 361,271 cache reads. The coordinator delta greatly exceeds visible turns and cannot be attributed entirely to the trial. Keep it separate from participant costs. Cache writes and reported cost zero; actual plan and in-flight consumption unknown. [GNU time](trace.time): 173.96 s elapsed, 12.42 s user, 1.97 s system, maximum RSS 502,096 KiB. Both runs cleaned up all temporary profiles.

Base `1ff1fbf33a8c61934d3f238dbc77ccf90b205cd8` plus the recovery changes. Same Linux host, versions, models, eight-step limit, permissions, temporary plan imports, four-minute watch and 295 s controller deadline as [009](../AB-M5-ISO-009/README.md). The user requested the fix. The controller performed both interventions. [Exact prompts and startup adapter](../../../experiments/recovery/isolated.mjs); [portable helper](../../../reconcile.ts). The adapter reads only its own temporary watch and lease records; it never edits OpenCode's database.

From the repository root run `node research/runs/AB-M5-ISO-011/verify.mjs` to compare both traces. For a no-inference rehearsal run `node experiments/recovery/isolated.mjs preflight recover`. This checks restart readiness only. For fresh authorized live runs follow [REP-001](../AB-M5-REP-001/README.md), with new trial IDs and `scenario=client` for native startup or `scenario=recover` for supervised startup. Do not reuse prior authorizations.

```text
0765910e8d0890fad4112f9dc993022aaf752ad42eb7d48ffa2c346db61b4cf9  experiments/recovery/isolated.mjs
e2104e17ece49072741fd595a697475ed08e44ba7138c21a53ac0d99f1669e3f  attention.ts
23d5a5dafb61116b0cd141e3a95df337a513988dd607fb8a1e274d0c5cee27bc  service.ts
dcdb54952ae23b341dd94cc8233342434aca03b94709c99f082b67938cb48afd  reconcile.ts
```
