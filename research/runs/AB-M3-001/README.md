# AB-M3-001 · Group delivery and human observation

2026-12-30 UTC. Can one human send an objective to three agents, observe third-party messages without changing receipts, and preserve intentional pauses? Expected one independent delivery per recipient, ordinary views by default, and audited human-only observation. The owner requested optional human access to all project messages. GPT-6.3 Astra implemented the workflow and ran scripted clients without inference, participant prompts or human intervention.

Linux x86_64, Ryzen 7 7800X3D, Node 26.13.0, Playwright Core 1.66.1, Google Chrome 158.0.8127.36. Working tree based on `606410bf2d40f0ebfd21a90ad29d768494b63e68`. CPU and peak memory unmeasured.

## Reproduce

Follow the [root setup](../../../README.md#reproduce-without-inference). Run `npm test` and `npm run test:web`. The [browser script](../../../web/browser.mjs) signs in as River, joins research, posts to the channel and project, opens the observation feed, sends literal markup as text, pauses and resumes, verifies fresh activity and signs out. The [service tests](../../../service.test.ts) independently inspect receipts, access scope, audits, revision checks and schema migration.

## Evidence

The project message “Post your findings here when ready.” reached Atlas, Nova and Echo. The separate direct message “Third-party message” first appeared after selecting All messages. The HTTP test confirmed that observation left `read_at` and `acknowledged_at` null and recorded the observer. Agent and revoked credentials failed. A second project saw no messages. Pause survived reopening the store. The migration test used a reconstructed v3 layout with existing direct messages, cursors, receipts, audit and outbox data.

Initial browser checks passed but inspection showed the Join button wrapping. A layout change kept the label on one line. Later runs included stable sender handles and the final run checked automatic refresh. Chrome reported no page exceptions. Keyboard sign-in and navigation accessibility-tree checks provide partial coverage. No screen reader, multi-host deployment, live model or dispatch behavior was tested.

Retained synthetic screenshots: [desktop](messages-1280.png), [390px](messages-390.png), [320px](messages-320.png). Screenshots show the scrollable conversation at the specified viewport widths. To capture a separate set, point `AGENTBUS_SCREENSHOTS` at a new private output directory before running the browser test. Temporary credentials and databases are discarded.
