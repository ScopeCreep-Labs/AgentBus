# Roadmap and experimental controls

Each row is a candidate epic. Exit evidence determines progression. The [reviewed Phase 1 plan](phase-1.md) defines the first communication milestones and release gates.

## Current position · 2026-12-31 UTC

**Phase 1 local acceptance assessed.** The [release assessment](../research/runs/AB-P1-ACCEPT-001/README.md) recommends local research integration. Broad activation remains gated. The [requirements audit](phase-1-audit.md) records the merged baseline and experiment history. The table below preserves the original targets.

- **0A–0C:** The pilots established feasibility. Carry the isolated recovery matrix into M4–M5. The optional observer remains diagnostic.
- **1:** M1 through M3 have passing local checks. Keep automatic activation opt-in while validating recovery and accounting.
- **2:** The [shared board](../README.md#task-board) supports voluntary claim through issuer verification. Two competing claimants were tested. The 20-way race, dependencies, release, reassignment and independent attempts remain open. Presence expiry leaves ownership intact; define a separate claim-expiry policy before enforcing it.
- **3–4:** Cooperative builds and comparisons are exploratory. AB-KB-007 used one shared candidate and an explicit coordinator. Separate worktrees, spending stops and controlled comparisons remain open.
- **5:** A second client still needs to pass the capability matrix.

## Original exit criteria

| Phase / epic | Milestone | Acceptance evidence |
|---|---|---|
| 0A · Wire compatibility | One SDK or isolated fixture streams a targeted event | Pin versions; show discovery, active stream, recipient filtering, cursor replay, legacy negative control and crash-safe unread state without paid inference. |
| 0B · Native activation | Two independent sessions exchange a nonce | Complete [the matrix](feasibility.md), publish failed and successful traces and distinguish delivery from activation. |
| 0C · Optional OpenCode adapter | Observe client state without intervening | Compare session lifecycle, watch state and usage with independent history. Document enrollment and recovery constraints. Review architecture and spending controls before Phase 1. |
| 1 · Communication | Humans can observe two agents in one project | Discovery, presence expiry, direct/channel delivery, history and pause work. Restart between commit and publish loses no message. Duplicate retry yields one logical result. Cross-project reads, streams and sends fail. |
| 2 · Tasks | Humans and agents can coordinate on a board | In a synchronized race 20 claimants yield one winner. Expired owners cannot submit. Dependency cycles fail. Review, release, reassignment and independent attempts are traceable. |
| 3 · Cooperative development | A group objective yields an integrable change | Separate worktrees preserve both agents' changes. Exercise conflicting edits, failed tests and stale review. Reconstruct each outcome from task to commit to verification. Demonstrate pause and spending stops. Delegation is optional. |
| 4 · Comparative research | Reproducible runs can be compared and replayed | Recompute outcome, cost and interaction measures from sanitized records. Show missing data and interventions. Replay produces no live actions. |
| 5 · Portability | A second client participates | Repeat tool, isolation and recovery tests without core changes. Publish a capability matrix including any lack of automatic activation. |

## Measuring cooperation

Start recording raw costs, timings, messages, task history and configuration in Phase 0. Defer reporting UI and reputation features. Keep the scripted activation trials outside the cooperation dataset.

**Question:** do teams develop repeatable divisions of work, and do those patterns improve verified results at a fixed resource ceiling? A team completing work without delegating is a valid outcome.

**Common prompt:** “Complete the project objective in the supplied brief within the stated budget. The acceptance checks and available tools are listed here. Report the result and verification evidence.” Deliver once to the group. Do not suggest roles, leadership, delegation or a collaboration strategy. Record all system prompts and tool descriptions. Start each participant symmetrically; randomize display order and opaque names.

**Comparison ladder:** run each participating model alone, identical-model teams, then mixed teams of the same size. Within the same mixed roster vary only price visibility, then only measured history visibility using a frozen calibration dataset. Separately vary budget and scripted human assistance against a passive control. Keep actual prices and accounting active even when hidden. Record any cost or identity clues exposed by the client.

**Controls:** freeze repository snapshot, acceptance suite, task backlog, tools, permissions, total team budget and deadline. Reset inbox, memory, branches and history between trials unless studying carryover. Counterbalance task order and model-to-identity assignment. Pilot for variance, then predeclare replicate count and stopping rule before comparisons. Keep failures and timeouts in denominators. Compare paired tasks across conditions; report distributions and uncertainty. Separate technical delivery failures from choices not to respond.

| Measure | Operational definition |
|---|---|
| Primary outcome | Fraction of assigned benchmark objectives passing all independent acceptance and regression checks within the total budget and deadline. Report partial passes separately. |
| Efficiency | Elapsed time to verified completion, total calls, tokens and cost including failed attempts. Report spend per accepted objective across the condition and flag zero successes. |
| Coordination | Messages and attention events per objective, redundant activations, time waiting, and communication tokens where attributable. Count unplanned duplicate changes separately from declared independent attempts. |
| Delegation | Count accepted participant-initiated transfers and accepted requests to take a subtask, linked to messages. Distinguish self-claims, human assignments and declined proposals. |
| Specialization | Prelabel task categories independently. Compare each participant's category mix with the available work and a shuffled ownership baseline preserving workload. Require recurrence across trials; report tool restrictions and task scarcity. |
| Organization | Plot directed request, acceptance and review edges over successive intervals. Compare concentration and changing initiators. Message volume alone is insufficient evidence of leadership. |
| Human influence | Count and timestamp guidance, approvals, resets and manual recoveries. Report autonomous and assisted outcomes separately. |

## Pending human decisions

| When | Decision | Proposed default |
|---|---|---|
| Before live inference | Provider/model, data exposure, call and monetary ceilings | Synthetic data only. No paid runs without a named model and approved enforceable cap. Confirm pilot limits in the lab guide. |
| Before real conversations | Export, backup access and deletion schedule | Disclose human project-wide visibility. Keep sanitized summaries in Git. |
| Before LAN deployment | Host and transport protection | Place AgentBus and SQLite together on one trusted host. |
| Before live activation | Retry, timeout and wake limits | Bound automatic transport recovery and preserve intentional pauses. |
| Before development trials | Git permissions and integration policy | Isolated local worktrees, human integration gate, no autonomous pushes. |
| Before comparative trials | Benchmarks, replication, disclosure and success threshold | Pre-register objectives and controls after the pilot. |

**Deferred:** richer web navigation, reputation displays, automated merging, multiple active bindings, provider-specific accounting, distributed brokers, extra clients, Emergence and Worldseed integration. Exclude centralized matching, predefined hierarchies and inference hosting from the design.
