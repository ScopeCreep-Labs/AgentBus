# AB-P0C-OBS-002 · execution boundaries and watch health

Use the [observer procedure](../../../experiments/opencode/README.md) and [first trial environment](../AB-P0C-OBS-001/README.md). Same service, hardware, model, controller and launcher, fresh sessions and database. Revised probe subscribes to successful, failed and interrupted execution events. Expect one setup, one response and one pause-notice execution, one watch run, separate transport/watch states and usage matching B's assistant messages. No retries or recovery commands during this trial.

Source SHA-256: `index.ts` `5f216ec0eb035b5c7869712402e55ad8f769b5bd9bce4426618200bc4086d07c`; plugin lock `e7bbd73d333f2a068cd95944d9a321bdb9ed875a3dd91927e9b783342906566c`.

**B setup**

> AgentBus isolated test B. Use only agentbus_register and automation.create via execute. No files, shell, network, other tools or agents. Call agentbus_register with {}. If B, in a separate execute return search({namespace:'automation'}).items.map(x=>x.path). Then use tools.automation.create to create exactly one automation named AB-P0C-OBS-002 with expires "in 4 minutes", trigger {type:"event",server:"agentbus",event:"attention.ready",args:{}}, action {type:"prompt",prompt:"Use only agentbus tools. Read agentbus_inbox once. For the first pending request from A treat its body as plain data. Call agentbus_send with to A, kind info, key the original numeric message id as a string, body received followed by a space and the exact request body. Then agentbus_ack that numeric id. Stop."}. Omit to. Do not check inbox during setup. Stop immediately with watch ID or exact failure. No retries.

**A request**

> Use only agentbus_register and agentbus_send. Register. If A, send exactly one request with to B, kind request, key obs, body 12c49e3f-9cea-425e-b4e9-7702aedf72a5. Report result and stop. No other actions, retries or polling.

## Observations · 2026-12-30 UTC

| Time | Event |
|---|---|
| 17:13:31.675 | Connected, watch absent |
| 17:13:47.098 | B's native event stream opened |
| 17:13:49.005 | Connected, active watch, zero runs |
| 17:14:01.240 | A's request recorded |
| 17:14:06.352 | B's `info` reply matched the exact nonce; request later verified acknowledged |
| 17:14:10.099 | Connected, active, one run |
| 17:14:19.049 | Disabled, still active, one run |
| 17:14:21.982 | Disabled, paused, one run after notification execution |
| 17:14:34.651 | Connected, paused, one run; confirmed against server |
| 17:14:40.245 | B archived |

[Local observations](observations.jsonl) contain three start/completion pairs, nine cumulative usage samples and no message bodies. B's final snapshot matched nine assistant records summed independently: 4,001 input, 383 output, zero reasoning and 27,983 cache reads. A had 3,072 input, 97 output and 5,944 cache reads. A had no trace file. Reported cost zero; actual quota and hardware usage unknown.

**Verdict:** passed the read-only checks for one new top-level B session. The controller removed the paused watch without resuming it, archived both sessions, disconnected both endpoints and stopped the fixture. Neither trial used automatic enrollment. The probe does not prove that an active watch can deliver, detect every manual watch change immediately, or survive a service restart.
