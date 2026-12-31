# AB-M5-USAGE-001 · Session accounting

2026-12-31 UTC, `phase-1/completion` on `0c7ec9be8878aea826f3de616fcee994385c1dcb` with local accounting changes. Same host and software as [ISO-001](../AB-M5-ISO-001/README.md). Question: can we separate coordinator activity, participant setup, automatic work and failed attempts without summing cumulative snapshots twice?

## How to record a run

Run `npm test` and `node experiments/recovery/isolated.mjs` from the repository root using the [preflight prerequisites](../../../README.md). Expect zero participant usage. No provider import, live prompts or new permissions are required. Live runs still require separate authorization.

1. Before starting work, record a unique trial ID, window scope and coordinator model. In the coordinating OpenCode session, use this read-only Code Mode snippet before and after the window. Save only the returned fields. Keep other work out of the interval. Check the session and model are unchanged; discard attribution if the boundaries are uncertain.

   ```js
   const { data: s } = await (await fetch(`opencode:///api/session/${sessionID}`)).json()
   const t = s.tokens
   return { input: t?.input, output: t?.output, reasoning: t?.reasoning,
     cacheRead: t?.cache?.read, cacheWrite: t?.cache?.write, reportedCost: s.cost }
   ```

2. Preserve the launcher's `accounting` JSON line in the run directory, including failed attempts. Give repeated preflights unique trial IDs. Replace `coordinator: null` with `{"before": …, "after": …}` using the two readings. The isolated processes have no access to the coordinator session. Keep missing boundaries null. Never include credentials, session IDs or transcripts.
3. Feed one record per line to `node experiments/recovery/usage.mjs < research/runs/AB-M5-USAGE-001/accounting.jsonl`. Compare the expected roster to the recorded participants. Include all attempts with nonoverlapping windows. The summary rejects duplicate trial IDs and returns null for missing, invalid or decreasing counters and incomplete sessions. Inspect `change` on individual samples for phase deltas. The automatic response interval begins at enrollment completion and includes idle time. For a pause control, sample immediately before and after the pause notice. The isolated LINK harness does not induce a deliberate pause.

## Observations

Two credential-free preflights succeeded. The first opened the observer at 03:21:59.833, selected M4 and GLM on separate services and recorded all zero participant counters through 03:22:01.938 (2.876 s controller elapsed). [Normalized record](accounting.jsonl) pairs these readings with manually collected GPT-6.3 Astra session boundaries. The broader 03:21:28.281–03:22:05.509 window included implementation, preflight and type checking: **3,635 input, 1,381 output, 55 reasoning, 213,710 cache reads**. A separate 03:22:37.188–03:22:47.100 window including the second preflight, tests and whitespace check used 1,491 input, 154 output, 14 reasoning and 150,168 cache reads. Both reported zero cache writes and zero cost. Neither interval isolates launch overhead or covers this entire conversation.

The second preflight passed through the CLI with coordinator data omitted: participant totals zero, combined totals unknown. All 37 root tests passed. Four accounting tests include reconstructions from ISO-001 and [OFFLINE-001/002](../AB-M5-OFFLINE-002/README.md). Those fixtures use zero baselines for fresh sessions. Historical coordinator usage remains unknown.

Session counters cannot establish billing, plan depletion, hidden retries, unrelated auxiliary calls or CPU and peak memory. A killed process can lose its last sample; retain partial readings but exclude incomplete totals from efficiency claims. Live collection after the harness change is unverified.
