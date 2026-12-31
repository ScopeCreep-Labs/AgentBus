# AB-P0B-OFFLINE-001 · explicit MCP disconnect

**Question:** Does re-enabling the recipient's MCP entry restore automatic activation? Expected one exact reply within 60 seconds of reconnect without intervention. Use [the shared setup, software versions and prompts](../AB-P0B-LINK-001/README.md) with `node live.ts offline`, `NAME=AB-P0B-OFFLINE-001`. After enrollment, disconnect only B's `agentbus` entry with the OpenCode MCP disconnect operation scoped to its directory. Confirm disabled status. Prompt A with `KEY=offline`, `NONCE=591373cb-8c44-47b7-9bd2-d097e7489bc8`. Check pending state. Connect the same entry. Inspect both server and watch status. Only after the window closes, try resuming that watch as a separate recovery test.

| UTC, 2026-12-30 | Observation |
|---|---|
| 11:03:44.813 | B stream opened |
| 11:03:57.026 | Disconnect completed |
| 11:03:57.969 | Synthetic pause notice; B responded and returned idle at 11:03:59.655 |
| 11:04:14.639 | A's request saved unread |
| 11:04:28.495 | Reconnect completed, tools listed |
| 11:05:32.253 | Watch still paused, zero runs, “The MCP server was removed or disabled.” |
| 11:05:32.254 | Controller explicitly resumed watch |
| 11:05:32.260 / 11:05:32.271 | Stream reopened; automation input |
| 11:05:35.360 | Exact reply recorded, 3.106 s after resume |
| 11:05:38.426 | B idle; request acknowledged |

**Automatic recovery failed; assisted recovery passed.** No new B prompt was supplied. B's pause notification caused assistant activity despite no request then pending. At 11:06:42.952 B had been idle for over 64 s. One actual watch run. Respect intentional pause; report the need for explicit resume rather than unconditionally restarting disabled watches.

| Participant | Assistant messages | Input | Output | Cache reads |
|---|---:|---:|---:|---:|
| A | 3 | 3,070 | 94 | 5,944 |
| B | 9 | 6,113 | 491 | 40,477 |
