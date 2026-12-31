# Phase 0C · optional OpenCode observer

Can a small client plugin distinguish a connected MCP server from an active event watch and measure session usage? This local lab listens for events and queries status. It does not prompt sessions, create or resume watches, call AgentBus tools or assign work.

## Setup and tests

Use the [root prerequisites](../../README.md) and OpenCode v2.7.0. From the repository root:

```sh
npm ci
npm --prefix experiments/opencode ci --ignore-scripts
npm --prefix experiments/opencode run check
npm --prefix experiments/opencode test
```

The plugin package is isolated from the server dependency tree. Its tests use synthetic lifecycle events and no model. The pinned plugin SDK brings transitive dependencies; npm warned about deprecated `glob@13.0.5` and `node-domexception@1.0.0` during initial installation. Review dependencies before any wider use.

## Live experiment

1. Run `node live.ts observer` from the root. It starts a private five-minute fixture and adds the plugin only to B's temporary directory. Never configure this probe globally. The launcher creates no inference sessions.
2. Use the installed service with an approved coding plan. Load both temporary locations and verify the plugin is active only in B **before creating sessions**. Verify `agentbus` is connected in both. Startup can initially return an empty plugin or MCP list.
3. Create one new top-level GPT-6 Luna session in each directory. Use the [second trial protocol](../../research/runs/AB-P0C-OBS-002/README.md). Prompt B to register and create its watch using the local automation tool. Confirm the active stream and zero runs. Prompt A to send one test request. Wait until B replies and acknowledges it.
4. Disconnect B's MCP entry only. Observe the pause notice. Reconnect B without resuming the watch. Compare B's `observations.jsonl` with the server's watch list, session history and SQLite receipts. The plugin should report `connected` and `paused` together. No additional prompt is needed.
5. Delete the expiring watch, archive the test sessions and disconnect the trial endpoints. Preserve only sanitized observations **before** stopping the launcher. It removes both temporary directories on normal exit, interrupt or timeout.

## How to read the evidence

Each line records a wall-clock observation time in Unix milliseconds. The plugin selects the first new top-level session in its dedicated B location and stops tracking on archive, deletion, move or unload. It ignores other sessions. It has no startup reconciliation for pre-existing sessions. The server's event stream can include other projects; never persist the original payload.

* `health` snapshots read connection and session-owned `agentbus` / `attention.ready` watch state separately. Failed queries become `unknown`, no match is `absent`, and ambiguous matches are `multiple`. The samples are asynchronous, not an atomic snapshot. A watch-only change can remain unseen until the next observed boundary. The plugin does not verify the target or delivery.
* `session.execution.*` records observed execution boundaries. Watch runs, executions and provider calls measure different things.
* `session.usage.updated` carries cumulative numeric counters. Compare the last snapshot to the sum of assistant message usage in the trial. Preserve cache reads separately. Zero reported cost does not imply zero quota consumption.

**Enrollment and recovery limits.** The [v2.7.0 authorization path](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/automation.ts#L1533-L1559) requires a local tool invocation to authorize an event watch. The installed `@opencode/plugin` 2.7.0 context exposes `create`, `list` and `delete` on `experimental.automation`; it does not expose `resume`. No attempt was made to bypass enrollment or auto-resume. The [server plugin guide](https://opencode.ai/docs/build/plugins/server/) documents event subscriptions. The [status schema](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/schema/src/session-status-event.ts) marks `session.idle` deprecated. Use [execution terminal events](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/schema/src/session-event.ts) for the observed completion checks.
