# AB-P0A-001 · transport pilot manifest

[Journal, environment and limitations](../../../docs/evidence.md) · [Reproduction](../../../README.md)

Recorded 2026-12-30. Test cases use a newly generated UUID in each run. No raw participant data retained. Initial six-case working tree, SHA-256:

```text
8e49db2d141ced9189f8f18dddb067a4f549b6fb83cd39659d74b5625d82967a  lab.ts
d2c908b19c6b1b065a716a8de63ade8da74768d073337500744cd4a595b3f076  lab.test.ts
07b5b576dbebbbf886e94f272ab837940c1baba5f58cd6f70993494314c4a7d8  smoke.sh
7eb4b86a38723447b6be19e22ce9eb99a83a4d72f9c24a925f96c0e7c3c9df80  package-lock.json
```

| SDK test | Result | Elapsed ms |
|---|---|---:|
| Directed push, nonce and silent reply | pass | 530.90 |
| Reopen, explicit cursor replay and ack | pass | 134.24 |
| Access, input validation, retries, cap | pass | 25.53 |
| Legacy control | pass | 23.95 |
| Process kill, new subscription and read | pass | 279.60 |
| Outstanding request and burst | pass | 517.56 |

OpenCode HTTP trace excerpt (UTC; both services reported connected):

```text
10:44:53.574 server/discover
10:44:53.601 tools/list
10:44:54.238 server/discover
10:44:54.249 tools/list
```

No `events/stream` was requested by OpenCode in this check. No retained files outside this repository.
