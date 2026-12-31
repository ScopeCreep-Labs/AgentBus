# Phase 1 acceptance · AB-P1-ACCEPT-001

**Decision, 2026-12-31 UTC: recommend integration into `dev` for local research.** M1–M3 meet the local tools-only gates. Keep automatic activation off by default. The full M4–M5 release gate remains open. This assessment does not authorize public deployment, unattended paid inference, a stable `main` release or a Phase 2 trial.

The [plan](../../../docs/phase-1.md#rollout-and-risks) separates the local service from activation. The [matrix](../../../docs/feasibility.md#trial-matrix) requires every positive replicate to pass. Later runs changed prompts or code; they cannot replace failed runs. This assessment checks the existing record and reruns local acceptance without participant inference. Tested source `ea6c7b8066a2bd5d58cfa7c4b0b2e6de6c450e70`, following `dev` baseline `0c7ec9be8878aea826f3de616fcee994385c1dcb`.

## What the evidence supports

|Gate|Decision and evidence|
|---|---|
|M1 and M1.1|Local pass. Project isolation, persistent identities, credential rotation, expiring presence and reported model selection. Attribution records a selection, not proof of execution. See [audit](../../../docs/phase-1-audit.md).|
|M2|Local pass. Transactional receipts and outbox, independent ACKs, idempotent sends, linked replies and process-crash tests. An ACK cannot certify correct work or exactly-once external effects.|
|M3|Local pass with synthetic data. Channels, silent broadcasts, explicit receipt-neutral human observation, revocation and publication control. Do not use real conversations before retention and access policy review.|
|M4|Conditional research use. Connection recovery, intentional pause protection and supervised recovery worked under tested conditions. Native receiver restart failed twice. Some negative controls have scripted coverage only.|
|M5|Evidence published for 45 isolated attempts. Full acceptance remains open: protocol changes across series, missing live subcases and incomplete cost attribution.|

## Isolated-service record

One host, separate private OpenCode services and plan profiles, GLM-5.4 initiating and MiniMax M4 receiving, with reverse traffic in DUPLEX. Human observer opened first; no observer plugin required. The series used Linux x86-64, Ryzen 7 7800X3D, Node 26.13.0, OpenCode 2.7.0, MCP SDK 2.6.0 and protocol 2026-07-28. The linked reports retain prompts, limits, interventions, run IDs, revisions and trace locations. Fresh live inference requires separate authorization.

|Case|Observed results|Interpretation|
|---|---|---|
|LINK|[Pilot](../AB-M5-ISO-001/README.md) passed; [REP-001](../AB-M5-REP-001/README.md) 3/3|Unexpected receiver-only loss recovered without a new prompt.|
|OFFLINE|[REP-001](../AB-M5-REP-001/README.md) 3/3|Deliberate pauses persisted. Delivery followed explicit resume. Pause notices consumed tokens.|
|Server restart|[008](../AB-M5-ISO-008/README.md) and [REP-002](../AB-M5-REP-002/README.md) 3/3|Controller relaunched the server after admission before delivery.|
|Native receiver restart|[009](../AB-M5-ISO-009/README.md), [010](../AB-M5-ISO-010/README.md) 0/2|A saved checkpoint survived but work stalled. In 010 the stream rebound after the batch deadline.|
|Supervised receiver restart|[011](../AB-M5-ISO-011/README.md) and [REP-002](../AB-M5-REP-002/README.md) 3/3|Explicit relaunch plus automated startup reconciliation consumed the single replay. No automatic process manager was tested.|
|Pause, invalid checkpoint, answered before crash|[REP-002](../AB-M5-REP-002/README.md) 3/3 suppression controls|No recovery dispatch; receipts remained unresolved. The invalid cursor was on the supervisor connection.|
|IDLE / SILENT / BUSY / DUPLEX / BURST|[COMM-001](../AB-M5-COMM-001/README.md) 1/3, 3/3, 3/3, 1/3, 2/3|024 exact comparison failed; 027 stopped after inbox with unknown cause; 029 and 033 wrong reply text; 032 wrong outbound value.|
|Strict IDLE / DUPLEX / BURST|[COMM-002](../AB-M5-COMM-002/README.md) 3/3, 3/3, 2/3|18 exact replies. In 042 staggered ACKs caused a second activation.|
|BURST after ACK grace|[COMM-003](../AB-M5-COMM-003/README.md) 3/3|All nine replies exact. All initial batches held three requests. Controlled MCP tests forced the split. ACKs beyond 500 ms can still trigger another admission.|

Across these different conditions, **37 attempts met their own criteria and eight failed**. This count includes expected suppression. It is unsuitable as a reliability estimate. Separate shared-service work includes [LINK](../AB-M5-LINK-001/README.md), [failed enrollment](../AB-M5-OFFLINE-001/README.md) and [explicit resume](../AB-M5-OFFLINE-002/README.md). The [game and Kanban pilots](../../../docs/evidence.md) are exploratory and outside the isolated totals.

## Accounting

|Measured scope|Input|Output|Reasoning|Cache reads|
|---|---:|---:|---:|---:|
|ISO-001 participant report only|13,603|959|812|33,464|
|ISO-002–045 participant traces|647,610|51,350|53,340|1,624,112|
|Participant sessions across all 45 attempts|661,213|52,309|54,152|1,657,576|
|Coordinator windows for ISO-002–045|235,148|12,821|245|11,566,943|

The [rollup](verify.mjs) recomputes participant deltas from 44 traces, including failures, and sums coordinator windows transcribed from the eight verifiers. ISO-001 lacks a coordinator baseline. ISO-011 includes unusually large coordinator activity and COMM-001 spans a context checkpoint. The windows exclude some preparation and analysis. Keep them separate from participant usage. Cache writes and reported costs were zero; provider charges, quotas, auxiliary calls and interrupted inference remain unknown. No total project cost or savings claim follows.

For ISO-002–045, summed GNU time was 4,781.61 s elapsed, 520.95 s user and 83.93 s system. Highest reported RSS was 514,532 KiB. These are launch measurements, not aggregate host utilization.

## Recheck without inference

Use the [root prerequisites](../../../README.md#reproduce-without-inference) and [observer setup](../../../experiments/opencode/README.md#setup-and-tests). From the repository root run:

```sh
set -e
npm run check
npm test
node --test experiments/recovery/*.test.mjs
bash experiments/recovery/test.sh
bash experiments/recovery/restart.sh
npm --prefix experiments/opencode run check
npm --prefix experiments/opencode test
npm run test:web
bash smoke.sh
bash experiments/opencode/discovery.sh
for file in research/runs/AB-M5-*/verify.mjs; do node "$file"; done
node research/runs/AB-P1-ACCEPT-001/verify.mjs
```

Observed: both type checks passed; 44 core, six scorer/accounting, ten recovery and three observer tests passed. Browser workflows, two-client smoke, independent event discovery and eight historical verifiers passed. Verifier success includes confirming expected failures. The repository has no lint script. No participant credentials were imported for this acceptance run.

## Before broader activation

1. Freeze a single revision and prompt protocol. Repeat the complete matrix including a forced live split, UI-closed restart, native checkpoint corruption or truncation, and a separate failed prompt after admission. Investigate any recurrence of 027.
2. [Scripted restart controls](../AB-M4-003/README.md) and core tests cover credential fencing, rebind and tools-only survival. Record independent live SCOPE and CONTROL results before claiming full live coverage. Keep unassisted and supervised outcomes separate.
3. Keep [operator recovery](../../../README.md#recovering-a-checkpointed-request-on-startup) explicit for ambiguous work. Admission limits cannot bound provider spend. Require an enforceable budget before unattended paid use. Retain the [audit caveats](../../../docs/phase-1-audit.md#differences-to-resolve-or-document) on diagnostics, cursor scope and archival access.
