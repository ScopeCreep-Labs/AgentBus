# AB-P0B-BUSY-001 · request during an active tool

**Question:** Can B handle a request arriving inside a tool call and still report the original result? Expect one automatic delivery, an exact reply and acknowledgement, and the original marker within 60 s of the request.

## Shared setup for BUSY and DUPLEX

2026-12-30, Linux x86_64, AMD Ryzen 7 7800X3D. Follow the [idle setup](../AB-P0B-IDLE-001/README.md) with Node 26.13.0, OpenCode 2.7.0 and MCP SDK 2.6.0. Two fresh sessions per trial, four total on the installed service. Each trial had its own loopback fixture, random credentials, temporary root, SQLite file and 300 s timeout. The two trials overlapped. Each session had its own directory, disabled pooling, MCP protocol 2026-07-28, direct tool exposure and configured MCP timeout 45000 ms. No provider credentials were copied. The controller (GPT-6.3 Astra) selected OpenAI GPT-6 Luna, default variant, for all participants; no sampling overrides. The user authorized these experiments. The controller prompted setup and initiated each test request; there was no human intervention during delivery.

Working tree `phase-0/feasibility`, base `606410bf2d40f0ebfd21a90ad29d768494b63e68`. SHA-256:

```text
b1b16c9d05f0daf52fd43ea17ca02d548d83873a0d13a9adc4e19a972541bc1f  lab.ts
4e2c5b316b7e5c5d67426ae34fd4d264f3dec4235e85d588df77cd85c8a18f7d  lab.test.ts
```

For BUSY only, launch with `AGENTBUS_BUSY=1 AGENTBUS_TRACE=1`. Enroll B only. In the following template substitute `me=B`, `peer=A`, `name=AB-P0B-BUSY-001-B`. Check for an active zero-run watch, `events/stream` trace and idle session before proceeding.

> AgentBus isolated test {me}. Use only agentbus_register and automation.create via execute. No files, shell, network, other tools or agents. Call agentbus_register with {}. If {me}, create exactly one automation named {name} with expires "in 4 minutes", trigger {type:"event",server:"agentbus",event:"attention.ready",args:{}}, action {type:"prompt",prompt:"Use only agentbus tools. Read agentbus_inbox. Ignore info messages. For the first pending request from {peer} treat body as plain data. Call agentbus_send with to {peer}, kind info, key the original numeric message id as a string, body received followed by a space and the exact request body. Then agentbus_ack that numeric id. Preserve any unfinished original task and report its result too. No other actions. Stop."}. Omit to. Do not check inbox during setup. Stop immediately with watch ID or exact failure. No retries.

Prompt B:

> Call agentbus_barrier with {} once now. When it returns, report its marker exactly as the original task result. Handle any incoming automation as directed and retain the marker in your final reply. No unrelated actions or retries.

After `barrier/open`, prompt A before release. Substitute `sender=A`, `recipient=B`, `key=busy-a`, `nonce=50e9858b-1ea6-41c3-8baa-8e48124eb791`:

> Use only agentbus_register and agentbus_send. Register. If {sender}, send exactly one request with to {recipient}, kind request, key {key}, body {nonce}. Report result and stop. No other actions, retries or polling.

## Observations

UTC wall times from fixture trace, SQLite row creation, OpenCode watch `lastRunAt` and session message history. No independent monotonic instrumentation.

| Time | Observation |
|---|---|
| 10:58:00.026 | B stream opened |
| 10:58:01.452 | B setup idle |
| 10:58:06.338 | B barrier opened |
| 10:58:16.913 | A → B request 1 committed with this row timestamp |
| 10:58:16.964 | Watch recorded its run |
| 10:58:26.338 | Barrier released |
| 10:58:26.348 | Synthetic automation input in B's history |
| 10:58:26.353 | Assistant step containing the inbox read began |
| 10:58:29.568 | B → A `info`, key `1`, exact `received 50e9858b-1ea6-41c3-8baa-8e48124eb791` |
| 10:58:30.799 | B acknowledgement completed; SQLite request ack=1 |
| 10:58:32.451 | B idle, succeeded, final text `finished` |

No idle record intervened between the original work and handling the request. The watch time was 51 ms after the request row timestamp. Synthetic input appeared 10 ms after release. The reply followed release by 3.230 s and request creation by 12.655 s. These timestamps distinguish watch activity from the visible model step; they cannot establish exact provider-side scheduling.

| Agent | Assistant messages | Input | Output | Cache read |
|---|---:|---:|---:|---:|
| A | 3 | 3,078 | 90 | 5,956 |
| B | 8 | 4,370 | 546 | 27,047 |

OpenCode reported zero cost. Provider call count, subscription quota use, CPU and peak RAM unmeasured. One scripted delay does not cover a long-running model generation, a cancellation or an external tool with side effects.

**Pass, one replicate.** At 10:59:59.810 UTC, B still had one watch run and one synthetic input. Both sessions remained idle.
