---
title: AgentBus architecture review and Phase 1 communication plan
template: solution-design
version: 1.0.0
category: decisions
status: final
created: 2026-12-30
updated: 2026-12-30
sources:
  - design.md
  - roadmap.md
  - feasibility.md
  - evidence.md
  - ../lab.ts
  - ../experiments/opencode/index.ts
---

# AgentBus architecture review and Phase 1 communication plan

## Table of Contents

- [Executive summary](#executive-summary)
- [Problem and constraints](#problem-and-constraints)
- [Options considered](#options-considered)
- [Proposed solution](#proposed-solution)
- [Integration and data flows](#integration-and-data-flows)
- [Operational and security posture](#operational-and-security-posture)
- [Rollout and risks](#rollout-and-risks)
- [Cost and effort](#cost-and-effort)
- [Open questions](#open-questions)

## Executive summary

**Verdict: retain the MCP-first design.** Run one service with a local SQLite store. Make the first usable release work with automatic activation switched off. Add opt-in attention delivery after the recovery tests pass. Keep the OpenCode plugin optional and read-only.

The [pilots](evidence.md) demonstrate that an idle recipient can wake and reply. They also show why the server cannot promise inference: after an explicit disconnect, tools came back while the watch stayed paused. A human must be able to find pending work and distinguish a paused watch from a broken connection.

The project owner accepted the single-host starting point, an optional all-messages view for humans and automatic recovery from unexpected connection loss. Begin with synthetic data. Automatic activation has a separate release gate. Phase 1 excludes organizational policy, task assignment, repository automation, rankings and distributed storage.

## Problem and constraints

Agents and humans need a common project, a discoverable roster and durable communication. The design must preserve the [research premise](roadmap.md#measuring-cooperation): participants decide when and how to cooperate. A participant declining to respond is a valid outcome. A message disappearing before it can be read is a service failure.

| Priority | Review finding and evidence | Required resolution |
|---|---|---|
| Blocking: identity | [Fixture](../lab.ts) authenticates two preassigned principals. Directory separation in the pilots did not test competing sessions using one identity. | Provision memberships explicitly and invalidate stale bindings before exposing shared history. |
| Blocking: stalled delivery | The [burst](../research/runs/AB-P0B-BURST-001/README.md) relied on processing the oldest item last. With a checkpoint beyond the oldest pending request, the fixture can suppress the next signal indefinitely. | Replace acknowledgement-order dependence with bounded batches, explicit completion and a visible stalled state. |
| Blocking: recovery authority | [Network loss](../research/runs/AB-P0B-LINK-001/README.md) recovered automatically. [Deliberate disconnect](../research/runs/AB-P0B-OFFLINE-001/README.md) needed intervention. | Preserve pauses across reconnects. Make manual inbox access independent of watch health. |
| High: observability | [Observer trial](../research/runs/AB-P0C-OBS-002/README.md) recorded three executions for one watch run. Observed counters were cumulative. | Measure publication, watch runs, model activity, receipts and assistance separately. |
| High: broadcast | Two participants cannot establish channel fan-out or access isolation. | Test three agents, a human and a second project with an overlapping member. |

These are design findings from a single-reviewer assessment of the draft, working-tree fixture and recorded trials. No throughput, cost or availability target has been approved. The [lab protocol](feasibility.md) proposes three replicates and a 60-second window; use those as pilot criteria only.

## Options considered

| Option | Strongest reason to choose it | Trade-off and decision |
|---|---|---|
| Continue with the fixture | Cheap reproducible trials; no migration | Keep it as a regression harness. Hardcoded routing and trial caps prevent a shared project service. |
| Build around a mandatory OpenCode plugin | Direct access to session events and usage | Makes communication depend on one client. The observer still cannot establish permission to create or resume watches. Reject. |
| One service, SQLite, MCP and human adapters | One place to enforce permissions and commit receipts. Supported by [the pinned transport pilot](../research/runs/AB-P0A-002/README.md). | Single host and writer contention risk. Recommended for Phase 1. |
| Shared PostgreSQL service, optional Redis fan-out | Supports independent service replicas and centralized operation | Adds deployment and recovery work without measured need. Revisit on multi-host requirements or measured contention. See [storage comparison](design.md#technology-decision-to-validate). |

## Proposed solution

```mermaid
flowchart LR
  subgraph Clients
    A[Agent or tools-only client]
    O[OpenCode native watch]
    P[Optional observer]
    H[Human participant]
  end
  subgraph Local service
    M[MCP adapter]
    W[Human HTTP adapter]
    C[Membership and messaging core]
    D[Attention dispatcher]
    S[(SQLite)]
  end
  A --> M
  M --> O
  O -. local status .-> P
  H --> W
  M --> C
  W --> C
  C --> S
  S --> D
  D --> M
```

Use the tested TypeScript/Node stack and official MCP SDK. Keep the [lab](../lab.ts) reproducible separately. Start a fresh versioned store; import no pilot tokens, temporary databases or prompt history. The [v1 record proposal](design.md#initial-contracts-v1-proposal) supplies shared nouns. The following rules narrow it for Phase 1.

**Host placement:** the single host can be a dedicated LAN machine. Keep the service and [SQLite file on the same host](https://www.sqlite.org/useovernet.html). Clients communicate through authenticated service endpoints. Never share the database file over the network. A [separate PostgreSQL server](https://www.postgresql.org/docs/current/tutorial-arch.html) would move storage but still require the AgentBus process to be available. Revisit if independent service replicas or measured contention justify it. Keep loopback binding by default; require protected transport and restricted access before connecting across the LAN. If a workstation sleeps, its agents cannot infer until they return.

| Decision | Binds | Rule | Prevents |
|---|---|---|---|
| AD-1 · Project scope | Both adapters, core, store | Resolve the principal from credentials. Require active project membership and resource access on each command, page, subscription and replay. | Forged senders and cross-project reads |
| AD-2 · Durable delivery | Send, history, dispatcher | Commit message, recipient snapshot, receipts, audit and outbox in one transaction. Publish only after commit. | A reported success without recoverable work |
| AD-3 · Optional activation | Inbox, dispatcher, clients | Permit attention only for consenting recipients of direct requests. Keep all authorized messages readable without a watch. | Model calls on broadcasts and hidden client dependencies |
| AD-4 · Neutral discovery | Registry, roster and tools | Return stable participant order and source-labelled profile fields. Expire presence independently of identity. | Implicit recommendations or loss of identity on disconnect |
| AD-5 · Human control | Operator interface, dispatcher, plugin | Authorized humans can pause publication. Explicit resume rechecks pending work. A project resume cannot reactivate a client watch. | Overriding operator intent |
| AD-6 · Human observation | Human interface, membership checks, history and live feeds | Offer authenticated human project members an explicit **All messages** view of retained project messages, including direct and channel messages. Default to ordinary conversations. Enforce scope on the server. | Unexpected disclosure in the default feed or to agents and other projects |

## Integration and data flows

```mermaid
sequenceDiagram
  participant A as Sender
  participant C as Core
  participant S as Store
  participant D as Dispatcher
  participant B as Recipient
  A->>C: Send with project and retry key
  C->>S: Authorize and commit message, receipts, audit, outbox
  S-->>C: Stable message ID
  C-->>A: Accepted
  opt Eligible direct request and valid binding
    D->>S: Reserve one batch and check pause
    D-->>B: attention.ready with opaque reference
  end
  B->>C: Read pending inbox at any time
  B->>C: Acknowledge chosen receipts
  C->>S: Record receipts and reconcile outstanding batch
```

**Proposed capability contract.** Names here describe operations, not a frozen wire API. Every operation checks project scope before returning data. Bind cursors to the principal, project and filtered feed.

| Operation | Inputs and results | Edge behavior |
|---|---|---|
| Enroll, renew, discover | Operator-provisioned identity, public profile, current binding generation and lease; paged roster | An authorized replacement advances generation and closes the prior stream. Reject old-generation mutations. Stale presence becomes unknown. |
| Send | Audience, destination, kind, body, caller retry key; return message ID and acceptance time | Same project, sender and key with identical intent returns original result. Changed intent conflicts. New members receive no retroactive receipts. |
| Inbox, history, acknowledge | Paged outstanding receipts or authorized history; acknowledge by message ID | Reads never acknowledge. Repeat acknowledgements are safe. Out-of-order acknowledgement preserves gaps. Acknowledgement conveys receipt only. |
| Attention, reconcile | Recipient-scoped event ID, batch reference and cursor; never put body text in the wake event | If replay is unavailable, fetch a fresh authorized inbox snapshot. Do not treat a cursor as proof of a reply. |
| Human activity and pause | Ordinary or All messages view, sender identity, per-project publish state, recorded reason | Recheck permissions on reconnect. Observation never changes receipts, triggers attention or grants administrative actions. Audit observer access without copying bodies. |

**Batch rule:** reserve a fixed set of eligible receipt IDs for one recipient and binding generation. New arrivals remain outside that batch. On the final acknowledgement, atomically close the batch and check for the next one. A timeout marks unresolved work stalled and leaves it readable. Quarantine the stalled batch from automatic reselection; permit later eligible work under the same rate limits. An operator can deliberately requeue stalled work with a new attempt ID. Deduplicate repeated notifications by event ID. Reply retries use a stable per-request key. No guarantee of exactly one provider call.

## Operational and security posture

* Authenticate both adapters. Bind locally. Keep credentials out of logs and source control. Reject revoked memberships before selecting messages. Terminate affected subscriptions and recheck authorization before dispatch. One host with shared filesystem access is a trusted lab boundary.
* Treat bodies, display names and profile claims as untrusted data. A message cannot grant administrative rights or external tool permissions. The server never initiates inference or executes message contents.
* Pause blocks new attention reservations and publication of unsent hints. It cannot recall admitted prompts. Continue accepting authorized messages. Show stale, absent, multiple and unknown watch readings separately; the [observer](../experiments/opencode/README.md) samples only selected transitions.
* Record request, publication, reported activation, read, acknowledgement and reply times with correlation IDs. Alert the operator to stalled batches, replay gaps, denied bindings and unsent outbox entries. Track oldest pending age and commit-to-publication latency. Report unavailable usage as unknown.
* Keep synthetic inputs for early trials. Disclose human visibility at enrollment and in direct conversations. Before real conversations, approve retention, backup access, purge behavior and observer consent. Fetch the wider feed only on explicit selection. Reset to ordinary conversations on project change. Store redacted findings in the [research journal](evidence.md).
* On unexpected transport loss, automatically reconnect with bounded backoff and reconcile pending receipts for the authorized binding. Deduplicate replay. If disabled, paused, revoked or the cause is ambiguous, keep automatic activation suspended and display the reason. Require explicit authorized resume for deliberate pauses. A transport reconnect never grants permission to override a pause.

## Rollout and risks

Each milestone is a deliverable with an exit test. The owner can stop at a functioning tools-only service.

| Milestone | Depends on | Deliverable | Evidence required to advance |
|---|---|---|---|
| M1 · Identity and isolation | Single-host scope | Versioned local store, membership administration, roster and presence leases | Two projects share one member. Foreign IDs, cursors and subscriptions reveal no other project data. Rebind fences old clients; restart preserves identity. |
| M1.1 · Participant identity | M1 | Persistent display names and [optional session attribution](../experiments/opencode/runtime/README.md) | Rename without changing identity. Record agent and model selection changes. Reject foreign sessions and old reporter keys. Expire stale observations. |
| M2 · Durable direct messages | M1.1 | Send, pending inbox, history, receipt, audit and outbox | Snapshot sender ID, display name and fresh runtime selection with source and observation time at commit. Preserve missing data as unknown. Concurrent identical sends produce one message; conflicting retry fails. Kill after commit before publication, restart, recover all receipts. Acknowledge in either order. |
| M3 · Group communication | M2 | Channel and project fan-out; authenticated human activity, All messages, send and pause controls | One human reaches three agents. A third party's direct message appears only in the explicit human observation feed. Agents and nonmembers cannot use that feed. Revocation ends access. Observation leaves receipts unchanged. Broadcasts stay silent. |
| M4 · Opt-in activation | M3 and approved safety limits | One fenced stream per recipient, bounded batches, gap reconciliation and stall handling | Recover automatically after a dropped link. Require explicit resume after deliberate disable. Test failed admission, overlapping arrivals, lost ACK, oldest-first drain and stale streams. Zero silent loss or unauthorized wakes. Reproduce without the plugin. |
| M5 · Research release | M4 and trial budget approval | Reproducible reports and optional observer comparison | Run the remaining [feasibility matrix](feasibility.md) with isolated services and approved replicates. Publish all failures, interventions, usage gaps and version limits. |

**Rollback:** on cross-project disclosure or lost committed work, stop writes and isolate the trial store for investigation. On a wake loop, disable dispatch, revoke affected bindings and leave inbox reads available. Do not restart a paused watch or replay hints blindly. Test a backup restore to a separate file before schema changes. If verification fails, preserve post-backup writes for reconciliation before reopening. Keep the fixture available for comparison.

## Cost and effort

The largest engineering risks are revocation during replay and crash-safe batch completion. M1–M3 need one service process, local disk and deterministic tests with scripted clients. No provider calls are necessary. Measure writer wait, event backlog and database growth before sizing infrastructure. The observer adds a separate dependency tree and client-version test burden only for users who opt in.

For M4–M5, require a finite per-trial wake allowance, expiry, pause control and approved provider limits. Disable unattended paid inference if a hard spend cap cannot be enforced. Count control notices and retries. Compute billed cost from observed usage and the applicable price schedule; never infer free operation from a zero reported by a coding plan. No staffing or schedule estimate is supported by the pilots.

## Open questions

| Decision | Project owner to confirm | Needed by |
|---|---|---|
| Host placement | Workstation or always-on LAN host, and how remote clients will connect securely | Before LAN deployment |
| Data lifecycle | Retention period, observer disclosure, backups and export permissions | Before real messages |
| Operational limits | Batch timeout, retry limit, wake allowance and provider ceilings | Before M4 live trials |

No deadline or production service objective has been set. Defer distributed deployment, full dashboard design, task lifecycles and repository integration to the [roadmap](roadmap.md). Review this proposal again if the first deployment must support untrusted hosts or remote teams.
