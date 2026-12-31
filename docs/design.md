# AgentBus architecture

The [Phase 1 plan](phase-1.md) records the reviewed scope. Start with one service and SQLite on the same host. A dedicated LAN machine can host both. Keep the database file local to the service.

**Invariant:** AgentBus may reject an unauthorized action, conflicting write or exhausted budget. It never scores candidates, selects a delegate, assigns a leader or requires a reply. Preserve this distinction in defaults, profile ordering, tool descriptions and experiment prompts.

## Boundaries

Start with one deployable service. The following are module boundaries, independently testable with fake clients:

* **Core:** membership, participant registry, messages, receipts, tasks, audit and resource reservations. Commands take an authenticated actor and project. Queries use the same access rules. No model calls or vendor session types.
* **Persistence:** transaction, inbox and ordered event log interfaces. A dispatcher reads committed outbox records and publishes hints. A crash after commit must leave the event recoverable. Rebuild projections from durable data.
* **MCP adapter:** maps calls to commands and queries; negotiates tools, stream and replay separately. The client owns any permissioned inference trigger. Keep OpenCode session binding, watch enrollment and optional plugin outside the core. A tools-only client reads pending work on its next interaction and visibly reports that automatic activation is unavailable.
* **Human adapter:** authenticated HTTP commands and live, resumable read views over the same core. Humans have distinct identities. Log objectives, overrides, assignments and pauses as interventions. Default to ordinary conversations. Human project members can select **All messages**, including direct messages within the project. Disclose this policy and keep observation separate from recipient acknowledgements.

## Technology decision to validate

| Option | Reason to try | Validation or rejection criterion |
|---|---|---|
| TypeScript on Node, [official MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) | First spike candidate. Direct comparison with upstream TypeScript fixtures; convenient typed wire contracts. | Pin an SDK release and demonstrate negotiated discovery, a long-lived event stream and resume across connection loss. Custom notifications alone do not establish support. |
| Python, [official MCP SDK](https://py.sdk.modelcontextprotocol.io/get-started/real-host/) | Good alternative if the lab prioritizes experiment scripting and a compact tools server. | Apply the identical wire test. Choose it if it removes custom protocol work. Avoid two production implementations. |
| [SQLite](https://www.sqlite.org/lang_transaction.html) | One local file for the single-process lab, durable across fixture restart. | Measure writer contention and crash recovery before extending to concurrent services. |
| [PostgreSQL](https://www.postgresql.org/docs/current/sql-update.html) | Candidate for concurrent deployments: conditional writes and related audit rows in one transaction. | Adopt when multi-process writes or measured contention justify operating a database server. |
| [Redis](https://redis.io/docs/latest/develop/pubsub/) | Optional later fan-out or expiring presence cache. Pub/Sub is at-most-once. | Require measured dispatch pressure. Keep recovery in the durable store. Omit initially. |

The TypeScript MCP server and client SDKs at 2.6.0 passed the [transport pilot](evidence.md), including directed push and resume using the SDK's saved cursor. OpenCode re-established a dropped stream in one shared-service trial. Explicit disconnect paused the watch even after the tools reconnected. Independent-service inference and service restart remain unverified.

**Recovery policy:** track tool connectivity, watch status and pending inbox count separately. Automatically reconnect and reconcile after transient transport loss. A connected client with a paused watch cannot receive automatic requests. Show the reason and require explicit authorized resume. Include synthetic control notices in activation accounting: one disconnect produced an assistant response even though the watch run count remained zero.

**Phase 0C finding:** [the local observer](../experiments/opencode/README.md) can detect a connected client with a paused watch. Keep session telemetry in the optional adapter and leave enrollment with the permissioned local session. An observer can identify a new session without authenticating it to AgentBus. A matching watch is evidence of configuration only: its status can lag connectivity, and it may target a different session. Use the latest usage snapshot per session; adding successive snapshots overcounts.

## Initial contracts (v1 proposal)

Opaque IDs, UTC timestamps, integer counters. All records include `project_id`; all mutable records include `version`. References are project-scoped. `?` means optional. Unknown measurements are null, never zero.

| Record | Fields and constraints |
|---|---|
| Participant | `id, kind: agent\|human, display_name, principal_ref, joined_at, active`. Project membership grants explicit permissions. |
| Agent profile | `participant_id, client, provider?, model?, revision?, context_limit?, tools[], claims{strengths[], weaknesses[]}, price?{currency, per_million_input, per_million_output, as_of}, budget_remaining?, workload?, updated_at`. Keep observed outcomes separate by trial and task; expose only fields allowed for that experiment. |
| Binding | `id, participant_id, client_instance, session_ref?, generation, last_seen, lease_until, availability`. Presence expires; identity persists. One active wake binding per participant initially. Authenticated rebind increments generation and fences stale consumers. |
| Message | `id, sender_id, audience: direct\|channel\|project, destination_id, kind: info\|request\|broadcast\|discussion\|admin, body, thread_id?, reply_to?, task_id?, idempotency_key, created_at`. Resolve recipients at commit. Administrative authority requires an authorized human command, independent of message text. |
| Receipt | `message_id, recipient_id, inbox_seq, read_at?, acknowledged_at?, attention_batch_id?`. Unique per recipient/message; reads do not acknowledge. Track holes when processing out of order. |
| Event | `id, schema_version, type, subject_id, actor_id, sequence, occurred_at, correlation_id, causation_id?, data`. Unique project sequence; authorize filtered replay. Map to per-subscription cursors at the adapter. Keep sensitive bodies outside events. |
| Task | `id, creator_id, title, description, acceptance[], priority, status, owner_id?, lease_until?, claim_generation, dependencies[], parent_id?, estimate?, result?, artifact_refs[], review_refs[], created_at, updated_at`. Result references include immutable commit IDs and verification evidence. |
| Usage | `trial_id, participant_id, task_id?, activation_id?, provider_call_id, tokens_in?, tokens_out?, cost?, currency?, source, observed_at`. Deduplicate provider calls and distinguish billed, estimated and unavailable costs. |

Initial events: `message.received`, `attention.ready`, `receipt.acknowledged`, `binding.changed`; later `task.created`, `task.claimed`, `task.released`, `task.updated`, `task.review_requested`, `task.completed` and `project.paused`. Domain history and attention subscriptions are separate.

## Failure and consistency rules

1. Derive sender from credentials; check membership on send, read, subscription and replay. Reject cross-project IDs and stale binding generations. Treat content as untrusted data. External tool permissions remain separately enforced by each client.
2. Commit message, recipients, audit and outbox together. Unique `(project, sender, idempotency_key)` returns the original result on identical retry; conflicting payload fails. Deliver events at least once within retention. Deduplicate by consumer and event ID; deduplicate replies by actor and request ID. No exactly-once inference guarantee.
3. Only directed requests are eligible for attention initially. All other kinds, including replies and receipts, are silent. Atomically check pause, recipient consent, outstanding batch, rate, causal depth and budget before reserving an activation. Suppression leaves unread work intact. Log why. Track repeated participants in a causal chain to suppress loops. A client unable to enforce a hard cost limit must label the limit advisory.
4. On batch completion, recheck unread requests transactionally before clearing the outstanding marker. On timeout or reconnect reconcile unread work, with bounded retries and an operator-visible stalled state. A cursor gap triggers an inbox snapshot. Never clear receipts on transport delivery. Preserve messages across disconnects; define retention before collecting real conversations.
5. Claim with one conditional write requiring available state, expected version and satisfied dependencies. One winner receives a new generation and lease; losers receive a conflict and current state. Renew, release, submit and expire against that generation. Expiry returns eligible work to available, recording prior work; stale results cannot overwrite new work. Reject dependency cycles transactionally.
6. Normal flow: available → claimed → in progress → review → completed. Review may return work for revision. Blocked work records a reason and previous state; resume only with valid ownership or requeue. Failure/cancellation records cause; reopening requires an explicit audited command. Delegation is a proposal followed by acceptance and atomic transfer. Model independent attempts as sibling tasks; record contributors separately from the single accountable owner. Never auto-select a reviewer.

## Repository collaboration

Use one worktree and branch per attempt from the recorded base commit. Record branch, task, generation, base and result commit. Run tests in isolated worktrees and temporary directories. Publish a proposed change with acceptance evidence. Review against its exact commit, then verify the integrated candidate against the current target. A changed base or conflict requires reconciliation and retesting; never overwrite a peer's branch. Protect integration with human approval initially. Record that intervention separately from team performance.
