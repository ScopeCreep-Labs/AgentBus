# AB-M4-001 · Opt-in attention and recovery

**Question.** Can a scripted recipient recover pending direct requests after transport loss without reopening deliberately disabled grants or allowing an unacknowledged request to block later work forever?

**Setup.** 2026-12-30 UTC, Linux x86_64, Ryzen 7 7800X3D, Node 26.13.0, MCP SDK 2.6.0, protocol 2026-07-28. GPT-6.3 Astra implemented and ran the checks on the working tree based on `606410bf2d40f0ebfd21a90ad29d768494b63e68`. The owner authorized continuation. No participant prompts, provider credentials, inference, plugin or manual intervention in the transport loop. CPU and peak memory unmeasured.

**Reproduction.** Follow the [root prerequisites](../../../README.md#reproduce-without-inference), then run `npm test`. The [seven attention tests](../../../attention.test.ts) create private databases and scripted identities. The HTTP cases use the native events client and loopback service. The other cases exercise the store directly. An injected clock controls grant deadlines, replay, expiry and cooldown. HTTP delivery uses real timers. Disposable files were removed.

| Expected | Observed |
|---|---|
| Suppress quiet traffic and bound activation | Info and group sends produced no events. Three admissions exhausted the grant. An additional request stayed in the inbox. |
| Accept independent receipts | Oldest-first drain, reverse acknowledgements, repeated ACK and overlapping arrivals preserved the fixed batch. |
| Handle missing progress | One replay reused the batch ID. Timeout isolated unresolved receipts. Later work progressed and explicit requeue produced a new ID. |
| Preserve work on failed admission | Aborting the allowance update rolled back the batch and outbox timestamp. The request remained readable. |
| Respect access changes | Wrong grant, foreign recipient, obsolete binding and replaced stream failed. Revoked sender could no longer trigger a new signal or replay. |
| Respect pause | No admission during the pause window. Explicit project resume allowed one event. Disabling the recipient terminated the stream and rejected reuse. |
| Recover transport | The test closed the HTTP listener and connections, committed a request, closed and reopened SQLite and restarted on the same port. The original SDK subscription delivered the pending batch without an explicit resubscribe call. |

**Method changes.** Initial run: 22 of 24 root tests passed. Both native tests failed because the new client omitted explicit protocol negotiation. Setting `versionNegotiation.mode` to `auto` corrected both. Added a native checkpoint and replacement test. An additional negative test then observed one replay after sender revocation; membership checks on both paths corrected it. Final run: 26 of 26 root tests passed. Three separate observer tests, the browser test and both OpenCode smoke scripts passed. Those smoke scripts cover connectivity and runtime selection separately.

**Limits.** This exercises listener restart in a single test process. It does not simulate host failure, prove that an OpenCode watch wakes, or measure provider spend. `outbox.published_at` records admission before transport write. The server cannot prove client processing. The recipient must reconcile receipts. The experimental limits are for scripted checks only.

Final SHA-256:

```text
d4d6b92ab6b24e4e6d21ad1483513f5b9b23a36c8e39683b41f6ecbd8fe03b11  attention.ts
a661e78b9353a9b0f27dd5bf891331fe84d47a6ae615c2d6590c5092439df71b  attention.test.ts
c1551a8471fa83f28304d7285a6ec6bb084484147634c91067fe4787549fdef0  service.ts
```
