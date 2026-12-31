# AB-P0B-DUPLEX-001 · two active watches

**Question:** Can either session initiate work while both are subscribed, without informational replies causing an activation loop? Expect one synthetic input per recipient, one correct reply and one acknowledgement per request, and no further activation for 60 s after the last return to idle.

Use the [shared configuration, revision hashes and prompts](../AB-P0B-BUSY-001/README.md) without `AGENTBUS_BUSY` or a barrier prompt. Enroll both participants, substituting each letter for `me`, the opposite for `peer`, and `AB-P0B-DUPLEX-001-A` or `AB-P0B-DUPLEX-001-B` respectively for `name`. Wait for both to be idle with active watches. Prompt the sender in each row using the shared send template. Start the reverse leg after the first reply and both idle records. These were two deliberate test requests, not spontaneous delegation.

| Sender | Recipient | Key | Nonce |
|---|---|---|---|
| A | B | `duplex-a` | `08d13bb5-3d7a-47d0-aa9c-dc6801b82a43` |
| B | A | `duplex-b` | `8e75cd92-cfbf-4605-bdbe-2c68dc63540d` |

## Observations

2026-12-30 UTC. B's stream opened at 10:57:55.796 and A's at 10:57:57.775. Both were idle by 10:57:59.366.

| Request | SQLite created | Watch run | Synthetic input | Reply created | Reply latency |
|---|---|---|---|---|---:|
| A → B, ID 1 | 10:58:17.170 | 10:58:17.226 | 10:58:17.234 | 10:58:21.165 | 3.995 s |
| B → A, ID 3 | 10:58:40.071 | 10:58:40.077 | 10:58:40.085 | 10:58:48.019 | 7.948 s |

SQLite contained exactly four rows. Both requests were acknowledged. Both replies were `info` with attention disabled, keys `1` and `3`, and exact body `received ` followed by the corresponding nonce. Neither info row was acknowledged. A read its inbox twice on the reverse leg, including a read in a grouped tool call. This produced one reply. B returned idle at 10:58:24.152 after the first exchange; A returned idle at 10:58:50.232 after the second.

| Agent | Assistant messages | Input | Output | Cache read |
|---|---:|---:|---:|---:|
| A | 8 | 6,399 | 808 | 37,052 |
| B | 8 | 4,221 | 521 | 26,012 |

OpenCode reported zero cost. Quota depletion, actual provider calls, CPU and peak memory were not measured. Sequential requests do not test crossed simultaneous sends, repeated negotiation or long-term stability.

**Pass, one replicate.** At 10:59:59.810 UTC, 69.578 s after the last return to idle, both watches remained active with one run each. Each participant had exactly one synthetic input and remained idle.
