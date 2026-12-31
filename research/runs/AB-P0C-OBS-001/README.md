# AB-P0C-OBS-001 · initial observer

**Question:** Can B's plugin track its lifecycle, usage and paused watch without recording A's messages or changing enrollment? Expected a health sample at creation, synthetic input, idle and MCP status changes. See [setup and controls](../../../experiments/opencode/README.md).

2026-12-30 UTC. Linux x86_64, AMD Ryzen 7 7800X3D, Node 26.13.0, OpenCode and plugin 2.7.0, MCP SDK 2.6.0, protocol 2026-07-28. Working tree `phase-0/feasibility` on `606410bf2d40f0ebfd21a90ad29d768494b63e68`. GPT-6.3 Astra controlled two `openai/gpt-6-luna` sessions, default variant and sampling, on the installed service. The user authorized continuation; no manual intervention in delivery. CPU and peak memory not measured.

SHA-256: initial `index.ts` `f4ae6f9ad37081e8a5b2d00608082a78cc7c2863edf8ad450d18afdcbd0dd4d0`; `live.ts` `1c232b118aa1b2cd3f6c301c41dca9b5c35495c880b7ced7d6e1688141d90d3d`. To reproduce the initial subscription, use `session.idle` and `session.synthetic` in place of the three execution terminal event types in the second version and sample health on those two events.

Use [the second trial prompts](../AB-P0C-OBS-002/README.md) with trial number `001`, nonce `6dbe4fe0-e604-4d89-b66f-741f0042a04f`, and replace “in a separate execute return search({namespace:'automation'}).items.map(x=>x.path). Then use” with “use search({namespace:'automation'}) then”. B reported `automation.create unavailable` on first enrollment. The controller gave this correction:

> One retry authorized. The search result is an object with items, not an array. Use two separate execute calls. First return search({namespace:'automation'}).items.map(x=>x.path). If available call tools.automation.create with the exact previous parameters in a second execute. You already registered. No other actions.

**Observed:** watch stream opened at 17:11:43.884. Request created 17:11:57.630, exact reply 17:12:01.047, `ack=1`. Disconnect at 17:12:13.724; reconnect at 17:12:19.282. Server reported paused with one run. The [trace](observations.jsonl) shows connected/paused, 10 usage updates and archival. B's final counts matched history: 4,290 input, 516 output, 23 reasoning and 33,560 cache reads. A: 3,070 input, 94 output and 5,942 cache reads. OpenCode reported zero cost; actual quota unmeasured.

**Partial result:** no `session.idle` or `session.synthetic` events reached the observer despite corresponding history records. Thus it missed the active-watch state after setup. Switched to terminal execution events for the next pilot. The watch was removed, both sessions archived and endpoints disconnected; the temporary fixture was stopped.
