# AB-M4-003 · Process restart and receipt recovery

2026-12-31 UTC. Can committed mail survive separate service and recipient crashes without losing the operator's pause or treating event delivery as acknowledgement? Expect one logical request, no publication while paused, and an independently recoverable receipt even when the event checkpoint has advanced.

## Setup

The owner requested continuation of scripted Phase 1 checks. GPT-6.3 Astra ran the [scenarios](../../../experiments/recovery/restarts.mjs) on `phase-1/completion` based on `0c7ec9be8878aea826f3de616fcee994385c1dcb`, with the [previous receiver](../../../experiments/recovery/client.mjs) and a [restart peer](../../../experiments/recovery/restart-peer.mjs). Linux x86-64, Ryzen 7 7800X3D, Node 26.13.0, MCP client 2.6.0. No prompts, participant models, provider credentials or plugins. CPU and peak memory unmeasured.

Follow [root setup](../../../README.md#reproduce-without-inference), then run `bash experiments/recovery/restart.sh` twice. Each run uses a new private temporary directory and separate stores per case. The parent acts as local sender and operator through the registry. It can write to SQLite even with the listener down. Remote senders cannot do this. The service child runs the real `serve` function with events enabled on loopback. No product code or limits changed.

|Case|Action and acceptance check|
|---|---|
|RESTART|Kill the service after subscription. Commit `Check sample` with key `once` while down. Relaunch on the original port. Retry the send and require an identical receipt. The surviving receiver must consume and acknowledge that same ID with one grant admission.|
|RESTART paused|Pause publication and commit before SIGKILL. After relaunch, observe 1.5 seconds without completion, verify the persisted pause, one pending request and all three admissions. Explicitly resume using the stored revision. Require one admission and confirmed acknowledgement.|
|GAP|Receive an event and save the advanced cursor in the parent. Kill the client before inbox read or ACK. Relaunch with the same credential, verify an unknown checkpoint is rejected, recover the original ID from the inbox and match its batch. Subscribe using the saved checkpoint. Repeated ACK must return the same result. No second admission.|
|RESTORE|Close the test store and copy the database to another file. Verify the pause and pending ID. Acknowledge in the copy, reopen it and verify that the source still has the pending receipt.|
|Access controls (04–05)|After committing the request and before SIGKILL, separately disable the grant, revoke the recipient or rotate its credential. Reject retired credentials with an empty 401 and reject the old grant even for the authorized member. Explicitly rebind after revocation. Check one pending ID, no batches and no active grant.|
|Tools-only (04–05)|Restart with events disabled. Verify the client sees no event support, reads the original message and leaves all three admissions unused.|

## Results

Times run from just before killing the server until the parent receives the receiver's confirmation after ACK and client shutdown. Paused durations include the deliberate observation window.

|Run suffix|RESTART|Paused|GAP|RESTORE|Suite|
|---|---:|---:|---|---|---:|
|01|884 ms|1,867 ms|Harness failure|Pass|4.192 s|
|02|362 ms|1,920 ms|Pass|Pass|4.008 s|
|03|609 ms|1,897 ms|Pass|Pass|4.227 s|
|04|967 ms|1,865 ms|Pass|Pass|5.982 s|
|05|470 ms|1,681 ms|Pass|Pass|5.285 s|

Runs 04 and 05 ran concurrently after adding the four control cases above. Each passed 8/8. The original child always enabled events; the revised child takes an explicit flag to allow tools-only operation. These controls test server permissions independently of any client watch settings.

Run 01 failed at `restart-peer.mjs:42`: `stream.cursor` differed from `value.eventId` immediately after the first iterator result. The installed SDK holds cursor updates during event handling. To reproduce the original assertion, omit the second `iterator.next()` and the bounded wait before checking equality. The revised test advances the iterator, waits up to two seconds for the checkpoint, and still requires equality before SIGKILL. It does not acknowledge mail during this step. Runs 02 and 03 ran concurrently with independent stores. No case retries. The 33 root tests, root type check and both prior link scenarios also passed. Temporary workspaces removed.

**Interpretation:** the surviving subscription reconnected automatically. The harness restarted the dead processes, retained the checkpoint externally and explicitly resumed the paused project. The replacement client executed scripted reconciliation. This cannot establish automatic client relaunch, live model execution, OS-level isolation, recovery during power loss, or the safety of copying a running database.

Harness SHA-256:

```text
1735f3e6d6e188cf405da29f6b3763210d78d1da4af40d6b28a71fccf97ce8b0  restart-peer.mjs (01)
b669bd7e8c928e879f25959ec4a946fae27f032ebe35944a4d9e4f55d14c500a  restart-peer.mjs (02–03)
2b9e5e8f990934f8acc27b4ff0c74961fc9dd12f0e435ef048143ebe27ebbc9e  restart.sh
5a7436bc4f8a452fc00a90a9e9587251835b6a8cca44b58e6b5502d8d0c14d82  restarts.mjs (01–03)
652f69ed89ae59dae9996d0ba384927d0194bacad570677c844154c2ff5a5004  restart-peer.mjs (04–05)
7fee363d50ef8c13787911be44c8098253bf65c3cc1d0b57e8981dc71d497e8a  restarts.mjs (04–05)
```
