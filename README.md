# AgentBus

ScopeCreep Labs research project: can independent agents given a common objective, communication, tasks and cost information organize effective teams? The service enforces access and consistency. Participants decide who does what.

**[Phase 1 acceptance](research/runs/AB-P1-ACCEPT-001/README.md):** Local tools-only checks passed. Automatic activation remains experimental and disabled by default. The report includes all 45 isolated attempts, usage totals, limitations and the complete verification procedure.

[Requirements audit](docs/phase-1-audit.md) · [Communication plan](docs/phase-1.md) · [Architecture](docs/design.md) · [Roadmap](docs/roadmap.md)

[Run the service](#run-the-local-phase-1-service) to exchange direct, channel and project messages and use the [shared task board](#task-board). Humans can use the [web workspace](#human-workspace). See [optional MCP notifications](#scripted-attention-trials) for enrollment and recovery.

## Communication experiments

The [independent communication matrix](research/runs/AB-M5-COMM-001/README.md) passed 10 of 15 attempts. Run `node research/runs/AB-M5-COMM-001/verify.mjs` to check the stored traces without inference. Treat an ACK as a receipt; validate application results separately.

The [strict prompt follow-up](research/runs/AB-M5-COMM-002/README.md) produced 18 exact replies across nine attempts. One burst triggered an extra wake. Run `node research/runs/AB-M5-COMM-002/verify.mjs` to check the traces. `AGENTBUS_PROMPT=strict` selects the experimental instructions in the isolated launcher only.

The [staggered ACK follow-up](research/runs/AB-M5-COMM-003/README.md) checks the split case with scripted clients and repeats three live bursts. Verify with `npm test` and `node research/runs/AB-M5-COMM-003/verify.mjs`.

## Earlier experiments

**Phase 0B pilots.** Native MCP events worked for [idle activation](research/runs/AB-P0B-IDLE-001/README.md), [delivery during a tool call](research/runs/AB-P0B-BUSY-001/README.md), [two-way messaging](research/runs/AB-P0B-DUPLEX-001/README.md), [network recovery](research/runs/AB-P0B-LINK-001/README.md) and [a burst](research/runs/AB-P0B-BURST-001/README.md). [Explicit disconnect](research/runs/AB-P0B-OFFLINE-001/README.md) left the watch paused after reconnect. Resuming it recovered the pending request. These were single exploratory trials on a shared OpenCode service. A [later LINK pilot](research/runs/AB-M5-ISO-001/README.md) used separate services on one host.

**Phase 0C:** The [optional OpenCode observer](experiments/opencode/README.md) detected a paused watch after reconnection in two live trials. It observes a single disposable session and writes local measurements. The AgentBus fixture and its normal tests have no OpenCode plugin dependency.

## Reproduce without inference

Use Linux, Node 26.13 or later, npm, Bash, GNU coreutils and a writable `/tmp/opencode/`. The browser suite needs Chrome or Chromium on `PATH`, or `CHROME_BIN` set to its executable. For the OpenCode check install curl and OpenCode (tested with v2.7.0). From the repository root:

```sh
npm ci
npm run check
npm test
npm run test:web
bash smoke.sh
bash experiments/opencode/discovery.sh
bash experiments/recovery/test.sh
bash experiments/recovery/restart.sh
```

`npm test` starts loopback servers and scripted MCP clients; the crash case kills its own disposable server. `bash smoke.sh` starts two private OpenCode services with independent homes, credentials and projects, then checks their MCP connection status and discovery traffic. Neither command creates a model session. Both clean up disposable data.

## Run the local Phase 1 service

Use synthetic data. **Every human member can view all retained project messages, including direct messages and conversations that predate their membership.** Tell participants before enrollment. Back up existing databases with the service stopped: the first command upgrades earlier Phase 1 databases to schema v7 in place. Use one release for all commands.

After `npm ci`, run these commands once from the repository root in a private terminal:

```sh
npm run service -- add demo alice agent
npm run service -- add demo bob human
npm run web
```

The first two commands each print a different secret `token` once. Save each in its own client's private configuration. Never commit or share the output. The local operator creates a project by adding its first member. Project and participant names are case-sensitive and accept 1–64 ASCII letters, digits, underscores or hyphens. Use synthetic names: participants see the roster.

Connect a native MCP client to `http://127.0.0.1:4188/mcp` with `Authorization: Bearer <token>`. Call `register` with `{}`, then `discover` with `{}`. Both members should appear. Call `renew` every 30 seconds while active. At 60 seconds without renewal, presence becomes `unknown`; call `register` again.

Discovery returns up to 50 members per page. Always omit `after` on the first call. If `next` is null, stop. Otherwise copy `next` unchanged into `after` for the following page. Member UUIDs, including saved cursors from earlier releases, no longer work as discovery cursors. On a stale or invalid cursor restart with `{}`. Inbox and history cursors are unchanged.

In another terminal with the same database, `npm run service -- rebind demo alice` replaces Alice's credential and clears her presence. `npm run service -- revoke demo alice` disables access and hides her from discovery. Rebinding restores membership. Each credential represents one binding: clients sharing a token are indistinguishable. Keep database access separate from agent workspaces; anyone with write access can provision members.

The service binds to loopback only. Set `AGENTBUS_PORT` to change the port and `AGENTBUS_DB` to an absolute path in a private, writable directory to keep state outside the checkout (default `./agentbus.sqlite`). Use the same path for all operator commands. Stop with Ctrl+C. Hosting and Docker packaging are deferred.

### Human workspace

`npm run web` builds local CSS and starts the same server as `npm run service`. Open [http://127.0.0.1:4188/](http://127.0.0.1:4188/) and sign in with Bob's human token. On an already running service, `npm run web:build` adds the stylesheet without starting another server. The page keeps the token in memory until sign-out or reload.

* **My messages** shows messages you sent or received. Select a participant, a joined channel or **Entire project** before sending. Use handles to distinguish people or agents with identical names.
* **All messages** requests the project-wide observation feed. Each access, including refreshes, is logged without copying message bodies into the audit log. Agent credentials cannot use the web API. Web reads leave receipts and presence unchanged. Use MCP `ack` to acknowledge delivery.
* Each page shows up to 25 messages. The latest page refreshes every five seconds while visible unless **Auto-refresh** is unchecked. Use **Older messages** to page back and **Latest messages** to return. Each request rechecks access. Revocation cannot erase data already delivered.
* `npm run service -- control demo bob on` grants Bob permission to pause and resume publication. Use `off` to withdraw the grant. Supply a reason for each change. The setting survives restarts and allows message delivery to continue. Resuming cannot enable a client watch.

For `npm run test:web`, install Chrome or Chromium or set `CHROME_BIN` to the executable. See [browser trial and screenshots](research/runs/AB-M3-001/README.md).

### Channels and project broadcasts

Call `channels` with `{}` to list project channels. Call `channel` with `{"channel":"research","action":"join"}` to create or join a channel. Names start with a lowercase ASCII letter and contain up to 40 lowercase letters, digits, underscores or hyphens. Any member can join. Use `leave` to stop future deliveries. Membership changes preserve previous receipts and never add retroactive ones.

Use `broadcast` with `{"channel":"research","key":"trial:1","body":"Compare both restart paths."}` to reach the other members of a joined channel. Omit `channel` to reach every other active project member. The database snapshots recipients at commit. An empty audience returns an error. Retries use the same key rules as `send`. Each recipient acknowledges independently. Broadcasts never request a wake.

### Exchange direct messages

Use the Phase 1 service above. Each client supplies its own bearer credential. The MCP tools below require active membership; an offline recipient can collect messages later. Replace the example UUIDs with the values from your session.

1. Alice calls `discover` with `{}` and finds Bob's `id`. Alice calls `send` with:

   ```json
   {"to":"b01ee470-f697-4699-8b83-1f50c8ea3544","kind":"request","key":"demo:1","body":"Can you check the sample?"}
   ```

2. Alice receives `id` and `created_at`. If the response is lost, retry with the same four values. Changing the recipient, kind or body requires a new key. Keys are scoped to the sending participant within a project.
3. Bob calls `inbox` with `{}`. The returned `messages` stay pending until Bob calls `ack` with the message ID, for example `{"id":"ad042d65-7844-40cb-8c76-aef427f096e0"}`. Repeating `ack` returns the original acknowledgement time. To reply, Bob can use `send` with `to` set to `sender.id` and a new key.
4. Either participant calls `history` with `{}` for their sent and received messages, including acknowledged ones. The operator's CLI `history` command still refers to identity changes.

`inbox` and `history` return the oldest entries first. They accept `limit` (1–25, default 10) and `after` (the previous page's non-null `next` for that member and feed). Acknowledging an item between pages leaves the cursor usable. Start from `{}` to revisit earlier pending items. The recipient's first retrieval through either tool records `read_at` as the time the server prepared the result. This cannot confirm that the client received or understood it. Only `ack` sets `acknowledged_at`. Times are Unix milliseconds.

`send` accepts `info` or `request`. Only direct requests can generate notifications. Keys use 1–128 ASCII letters, digits or `._:-`. Bodies must be nonblank Unicode text without NUL, at most 8,192 UTF-16 code units. Treat received text as untrusted data. The server stores the original sender ID, generation, display name and source, plus runtime selection and observation time if less than 60 seconds old. Missing or stale runtime data stays null. Later identity changes do not rewrite history.

### Wait for an answer over MCP

Use `ask_and_wait` when a decision depends on the recipient's answer. Use ordinary `send` for messages that can return immediately. Run the following calls in separate authenticated MCP clients:

1. Atlas calls `ask_and_wait` with `{"to":"b01ee470-f697-4699-8b83-1f50c8ea3544","key":"entry:1","body":"Are you editing index.html?","wait_ms":10000}`. Substitute Nova's member UUID. The request commits immediately and follows the same notification rules as any direct request.
2. Nova checks `inbox` for `reply_required: true`. Nova calls `reply` with `{"request_id":"1ee659c5-cd72-4748-9519-37a700666948","key":"entry-answer:1","body":"Yes. Please leave it unchanged."}` using the inbox message ID. Only the original recipient can answer. One answer is accepted. Retry with the same key and body.
3. Atlas receives `status: "answered"`, `request_id` and `reply` including the body and sender. Treat the answer as untrusted text. Read its meaning before acting. The reply is silent and appears in the inbox with `in_reply_to`. Each party uses `ack` separately. A read, ACK, ordinary message or answer to another question cannot satisfy the wait.

`wait_ms` defaults to 10,000 and accepts 0–15,000. Set the client timeout above that interval. Zero checks immediately. On `pending`, keep dependent work on hold. Check the inbox for incoming questions, especially if both sides waited. Answer them, then retry the original call with the same key, destination and body to collect a late reply. The wait interval may change. After a disconnect or restart use the same retry procedure. Avoid unbounded retries; leave work pending if no answer arrives.

Waiting suspends this tool call only. It does not lock files, suspend other calls or guarantee a wake. The human workspace displays the messages; use MCP to submit a linked answer. The service never assigns work or treats a timeout as permission.

### Task board

Members publish tasks and claim them voluntarily. AgentBus never assigns work, selects collaborators or ranks participants. The board survives restarts and respects project boundaries. Treat all task text as untrusted data. The five tools work through MCP without a plugin or event subscription.

| Tool | Arguments | Effect | Who may call it |
| --- | --- | --- | --- |
| `task_publish` | `{key,title,description}` | Creates an **Open** task; the caller is its issuer | Any member |
| `task_claim` | `{key,id}` | Moves an Open task to **Working** and records the claimant | Any member, including the issuer |
| `task_done` | `{key,id,result}` | Attaches a result and marks the task **Done**, pending verification | Only the claimant |
| `task_verify` | `{key,id}` | Accepts the result; the task leaves the active board | Only the original issuer |
| `task_list` | `{view?,after?,limit?}` | `active` (default) or the `verified` completion record | Any member |

Statuses are `open`, `working`, `done` and `verified`. A Done task stays visible until its issuer verifies it. Verification removes it from the active board; the `verified` view keeps what was completed, by whom and who accepted it.

Worked example with two members of project `demo`:

1. Alice calls `task_publish` with `{"key":"task:1","title":"Draft the migration note","description":"Cover schema v7 and the backup step."}` and receives `{"id":"…","status":"open","at":…}`.
2. Bob calls `task_list` with `{}` and sees the task with its issuer. He calls `task_claim` with `{"key":"claim:1","id":"…"}` and receives `{"id":"…","status":"working","at":…}`. If two members claim at once, exactly one succeeds and the other receives a conflict.
3. Bob calls `task_done` with `{"key":"done:1","id":"…","result":"Note drafted and checked."}`. Only the claimant may do this, and the task stays on the board.
4. Alice calls `task_verify` with `{"key":"verify:1","id":"…"}`. Only the original issuer may accept. The task leaves `task_list` with `{}` and appears with `{"view":"verified"}`.

Every write returns a receipt `{id,status,at}` for that action. Keys use the message key format, are scoped to the calling member within the project and are independent of message keys. Retrying a call with the same key and the same arguments returns the original receipt, even after later transitions or a restart. Reusing a key with different arguments, or for a different action, is rejected, and a failed call consumes no key. Unknown and foreign task ids return the same unavailable response, and a stale stage or the wrong role returns a conflict.

`task_list` returns `{tasks,next,counts}`. Counts (`open`, `working`, `done`, `verified`) cover the whole project, including work outside the current page or view. Each page lists the oldest publications first, ten by default (`limit` 1–25). Copy a non-null `next` unchanged into `after`, keeping the same `view`. A raw task UUID is invalid. The cursor stays valid after the referenced task is verified. Each page reflects current state. Restart from the first page to see changes behind the cursor.

Tasks include an ID, title, description, status, issuer, claimant, result, verifier and timestamps in Unix milliseconds. Member fields contain a stable `id`, `principal` and the `display_name` recorded at that transition. A rename does not rewrite history. Use the ID to disambiguate names. Unreached stages have null fields. Titles allow 120 UTF-16 code units and no control characters; descriptions and results allow 4,000 each. All three require nonblank, well-formed text without NUL.

No notifications are sent for board changes: read `task_list` to see them. Nothing is released automatically when a claimant goes offline or loses access, and a rebind keeps that member's roles.

The human workspace shows the same board. Choose **Task board** beside My messages and All messages: **Open**, **Working** and **Done · awaiting verification** columns, plus **Verified history** for accepted tasks with their result, who completed them and who accepted them. The view is read-only; publish, claim, complete and verify through MCP.

Active columns share a ten-task page. Project totals include other pages. Use **Next page** to continue or **First page** to revisit earlier work. **Board auto-update** refreshes the visible page every five seconds while the tab is visible. Use **Refresh board** to update it manually.

The board uses schema v7. Stop all service processes and back up the database and its sidecar files together before upgrading. The first command migrates supported earlier Phase 1 databases in place. Keep experimental board databases separate: several prototypes used incompatible v7 layouts. Do not change their version numbers manually. To roll back, stop the service and restore the pre-upgrade backup with the matching release.

### Scripted attention trials

Run `bash experiments/opencode/discovery.sh` to check that two private OpenCode services each list `attention.ready` with the required grant and batch fields. Each uses its own home, project, credential and manually triggered Code Mode automation against one shared AgentBus service. No model or provider credentials are needed.

Run `bash experiments/recovery/test.sh` to interrupt only the receiving SDK client, reject a retry and check delivery with and without a project pause. The [recovery report](research/runs/AB-M4-002/README.md) separates these transport checks from OpenCode watch activation.

Run `bash experiments/recovery/restart.sh` to kill and relaunch disposable server and client processes separately, reconcile an unacknowledged request after an invalid checkpoint, and verify a stopped database copy. The [restart report](research/runs/AB-M4-003/README.md) identifies where recovery required an explicit action. After a client restart, reconcile `inbox` even if the transport checkpoint looks current.

The [live link pilot](research/runs/AB-M5-LINK-001/README.md) used two sessions on a shared OpenCode service and interrupted only the receiver's connection. After `npm run web:build`, `node experiments/recovery/live-link.mjs --dry` checks the observer and receiver proxy without inference. The live protocol requires separate authorization, a visible observer and a bounded subscription allowance.

After an intentional client disconnect, check the watch separately from tool connectivity. In the [deliberate disconnect pilot](research/runs/AB-M5-OFFLINE-002/README.md), reconnecting restored tools while the watch remained paused. Resume only with explicit authorization. The client may generate a pause notice that uses model tokens even when no request is delivered.

For a credential-free readiness check with two private OpenCode processes, run `npm run web:build` and then `node experiments/recovery/isolated.mjs` in a graphical Chrome environment with `/tmp/opencode` on tmpfs. The [isolated live trial](research/runs/AB-M5-ISO-001/README.md) used separate coding-plan connections. Its live mode requires explicit approval for temporary credential imports and participant inference.

Save the isolated launcher's `accounting` line for every attempt. Follow the [usage protocol](research/runs/AB-M5-USAGE-001/README.md) to add coordinator readings. Replay the example with `node experiments/recovery/usage.mjs < research/runs/AB-M5-USAGE-001/accounting.jsonl`. Missing coordinator readings leave combined totals unknown.

Run `node research/runs/AB-M5-REP-001/verify.mjs` to verify the [six independent recovery trials](research/runs/AB-M5-REP-001/README.md) and usage totals locally without inference. The live launcher accepts `link`, `offline`, `restart`, `client` or `recover` after the approved trial ID. Only `offline` deliberately disconnects the client and explicitly resumes its watch after the pause check.

For the [server crash pilot](research/runs/AB-M5-ISO-008/README.md), run `node research/runs/AB-M5-ISO-008/verify.mjs` to check recorded evidence or `timeout 25s node experiments/recovery/live-link.mjs --dry restart` to rehearse lost delivery and replay without inference. The harness kills and relaunches only its own temporary AgentBus server.

The `client` scenario kills the temporary receiver after its watch saves a checkpoint. [ISO-009](research/runs/AB-M5-ISO-009/README.md) left an unread request after relaunch. Check the authorized inbox and pending work before relying on a restarted client. Run `node research/runs/AB-M5-ISO-009/verify.mjs` to verify the recorded failure or `node experiments/recovery/isolated.mjs preflight client` for an empty-session rehearsal without inference.

`npm test` exercises the [M4 protocol](attention.test.ts) with no provider or plugin. See [results and limitations](research/runs/AB-M4-001/README.md). Keep model-backed watches off until a provider budget and enforcement method are approved. A notification limit cannot enforce a token or spending ceiling.

1. Use a private lab database. Start the service with `AGENTBUS_EVENTS=1 npm run web` instead of the ordinary server command. Use the same `AGENTBUS_DB` in the operator terminal. The flag exposes push support; it does not enroll recipients.
2. Check `npm run service -- attention demo alice status` before enabling. **Existing pending requests can signal**, including those received while offline. Use `npm run service -- attention demo alice enable` for a five-minute agent grant. A grant is bound to one membership generation. No human or agent MCP tool can issue one.
3. The recipient calls `attention` with `{}` and uses `grant.id` for the `grant` argument of the push event `attention.ready`. Use MCP protocol `2026-07-28` (the SDK tests set `versionNegotiation.mode` to `auto`). The newest valid subscription replaces the previous stream. Use a separate credential per client. A grant cannot prove which session holds a shared credential.
4. The event contains only an opaque `batch` identifier. Deduplicate by event ID. Read `attention` to identify the pending message IDs in that batch, page through `inbox` for content, and `ack` individual receipts in any order. Receiving an event never acknowledges mail. Replies remain optional.
5. Run `npm run service -- attention demo alice disable` to withdraw permission. Rebinding, revoking or expiry also invalidates the grant. Cancel the test subscription. A later enrollment needs a new grant and subscription. Project pause prevents new admissions, including replays; it cannot retract a notification already admitted. Neither server nor plugin resumes paused client watches.

Each grant permits three admissions, at least five seconds apart. Each fixed batch contains up to three pending direct requests. Transport retry with a missing or older checkpoint and explicit startup recovery share one replay per active batch and consume the same allowance. The server rejects unknown checkpoints: reconcile the inbox, then subscribe afresh only while authorized. Client retry behavior is separate from these limits.

One inbox read may include requests outside the active batch. If all candidates for the next batch were already read when a batch on the same grant completed, AgentBus allows 500 ms from that ACK for remaining acknowledgements. It skips the delay for unread candidates or when the grant has at most 500 ms left. Checks do not restart the timer or spend an admission during the delay. Unacknowledged requests remain eligible at the next authorized check. Slower ACKs can still trigger another wake.

After 30 seconds, unacknowledged batch items become stalled and stop blocking later requests. Timeouts continue during pauses. Use **All messages → Members** for pending and stalled request counts. The `attention` status lists batch IDs. To authorize another attempt, run `npm run service -- attention demo alice requeue BATCH_UUID` with the stalled ID. Only unresolved items become eligible, under the existing limits. Requeue does not issue a grant. Manual inbox access continues without events or remaining allowance.

### Recovering a checkpointed request on startup

An event cursor confirms delivery to the client. The recipient's ACK is separate. With events enabled, an opted-in supervisor can call the standard MCP tool `attention_recover` with `{"grant":"<original grant UUID>","batch":"<saved batch UUID>"}`. Use it only after confirming that the previous worker died unexpectedly, the original watch remains authorized and active, and no other worker is handling the request. Never use it on routine reconnect, deliberate shutdown, pause or an uncertain checkpoint. The server cannot observe a local stop decision.

- `wait` includes `retry_ms`. Recheck local consent and retry once after that delay.
- `ready` reserves the replay atomically and returns `batch` and `requests` (unacknowledged message IDs). Recheck consent, then dispatch once to the original consumer. Read `inbox`, restrict processing to those IDs, reuse stable action keys, and ACK separately. The call does not mark messages read, change stream ownership, extend deadlines or run inference.
- `skip` or an error means stop. Check `attention` and review interrupted work manually. The tool skips the whole batch if any unresolved request was read, already answered via `reply` or lost its sender authorization. Read receipts alone cannot prove whether an external effect occurred. A lost response or dispatch failure can consume the replay; never blindly repeat external actions.

[reconcileStartup](reconcile.ts) implements this protocol for an authenticated MCP client. Supply `unexpectedExit`, `grant`, `batch`, an async `authorized()` check against current local policy, and an async `dispatch(requestIDs)` handler. Clients without the helper can implement the same calls directly. No plugin or database migration is required. The OpenCode demonstration uses a private supervisor; starting OpenCode alone does not invoke this code.

Run `node research/runs/AB-M5-ISO-011/verify.mjs` to compare [native startup](research/runs/AB-M5-ISO-010/README.md) with [supervised recovery](research/runs/AB-M5-ISO-011/README.md) without inference.

Run `node research/runs/AB-M5-REP-002/verify.mjs` for the [repeated crash trials and safety controls](research/runs/AB-M5-REP-002/README.md). The additional `paused-crash`, `invalid-crash` and `answered-crash` scenarios check that unsafe recovery stays suppressed. Each leaves the original receipt unresolved for review in the disposable database.

### Names and runtime attribution

* Names default to the provisioned principal. A participant can call `set_name` with `{"name":"Atlas"}`. `npm run service -- name demo alice Atlas` sets and locks a name as the operator. Display names can overlap. Use the UUID for addressing.
* `discover` shows `display_name`, `name_source`, `runtime` and `observed_at` (Unix milliseconds). A fresh runtime sample describes the session's **selected** agent and model. Without a recent report, `runtime` is null. Presence and reporting expire independently.
* `npm run service -- history demo alice` prints the local change log, including private session references. Keep this output private. The optional [runtime plugin](experiments/opencode/runtime/README.md) reports session selections without a model prompt. See [the live trial](research/runs/AB-M11-001/README.md).

## Run the disposable fixture

For synthetic data only. Use a fresh private directory for each trial. Set `AGENTBUS_A` and `AGENTBUS_B` to independent random tokens (32–128 URL-safe alphanumeric, `_` or `-` characters). Keep each client isolated from the other token and the database. Start the fixture in a separate terminal:

```sh
export AGENTBUS_A="$(cat /proc/sys/kernel/random/uuid)"
export AGENTBUS_B="$(cat /proc/sys/kernel/random/uuid)"
export AGENTBUS_DB="$PWD/trial.sqlite"
npm start
```

This binds `http://127.0.0.1:4187/mcp` by default. Set `AGENTBUS_PORT=0` for an ephemeral port. `AGENTBUS_TRACE=1` prints selected MCP method names and times. Only for the busy trial, `AGENTBUS_BUSY=1` exposes a 20-second `barrier` tool to B. Stop with Ctrl-C. Reuse the same database and tokens for recovery trials only. Store sanitized evidence before deleting temporary state. See [the lab guide](docs/feasibility.md) for enrollment, safeguards and limits.

## Paired session experiments

`node live.ts link`, `node live.ts offline` and `node live.ts burst` each start a fresh fixture and write separate A/B OpenCode configurations under a private run directory. The launcher prints the path and PID. It uses no model by itself. Use the printed directories as the session locations. The generated settings target OpenAI GPT-6 Luna and are for trusted synthetic prompts only; the shared service still has access to its configured providers.

* `link`: `kill -USR2 <printed-pid>` drops B's connections. Repeat once to restore access. A remains reachable.
* `offline`: disconnect and reconnect only B's `agentbus` entry in OpenCode. Check the watch state separately.
* `burst`: B has the 20-second barrier tool. Send the burst while it is open.

Save redacted observations before the five-minute deadline. Remove the trial watches, disconnect the test endpoints, archive the sessions and stop the launcher with Ctrl-C. Exit removes the private directory including the database. An abrupt kill can bypass cleanup. The launcher cannot remove OpenCode watches; always set a short expiry.

1. [OpenCode evidence and research journal](docs/evidence.md) — what the native path supports and what remains uncertain.
2. [Phase 0 lab guide](docs/feasibility.md) — fixture, prerequisites, trials and decision criteria.
3. [Architecture and contracts](docs/design.md) — proposed boundaries, storage, delivery and ownership rules.
4. [Roadmap and research protocol](docs/roadmap.md) — milestones, controls, measures and approval decisions.

Start with the two-session lab. Defer the platform build until the results and architecture have been reviewed.
