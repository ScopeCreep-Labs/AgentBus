# AB-P0B-BURST-001 · burst during active work

**Question:** Can a single wake handle three requests and one duplicate without losing the current task? Expect three matching replies, no duplicates, one watch run, and original completion marker. Use [the shared setup and enrollment prompt](../AB-P0B-LINK-001/README.md) with `node live.ts burst`, `NAME=AB-P0B-BURST-001`. After B enrolls, prompt B:

> Call agentbus_barrier with {} once now. When it returns, report its marker exactly as the original task result. Handle any incoming automation as directed and retain the marker in your final reply. No unrelated actions or retries.

Once open, prompt A:

> Only use agentbus_send via execute. In ONE execute send these three requests sequentially to B, kind request: key one body 0698914d-e3f8-4648-8b14-321af1a968bb; key two body 370d4d99-ffdb-462c-bbd3-ad6ced9bdca7; key three body 1d19b36f-c46b-456e-b294-614f123d382e. Then repeat the first exactly once with identical key and body to test deduplication. No other actions or retries. Report ids.

**Observed 2026-12-30 UTC:** B's barrier ran 11:04:17.267–11:04:37.268. A reported IDs 1, 2, 3, 1. One watch run at 11:04:33.134; one synthetic input at 11:04:37.275. All three request rows acknowledged, replies verified `received <nonce>` with keys matching IDs and no attention flags.

| ID | Request created | Reply created |
|---|---|---|
| 1 | 11:04:33.115 | 11:04:42.238 |
| 2 | 11:04:33.118 | 11:04:42.237 |
| 3 | 11:04:33.120 | 11:04:42.235 |

**Pass.** B finished with `finished` and returned idle at 11:04:47.732. No additional activation through 11:06:36.948. The fixture suppresses later signals while the oldest request is pending; this does not demonstrate client-side consolidation of three separate events. The controller requested descending processing. Order was scripted.

| Participant | Assistant messages | Input | Output | Cache reads |
|---|---:|---:|---:|---:|
| A | 2 | 3,264 | 231 | 3,015 |
| B | 9 | 4,449 | 520 | 31,548 |
