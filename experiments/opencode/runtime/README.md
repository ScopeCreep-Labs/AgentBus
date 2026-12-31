# Pair one OpenCode session with AgentBus

Use a trusted, isolated OpenCode 2.7.0 process and one existing top-level session. This is separate from the Phase 0 observer. To test from the repository root after `npm ci`:

```sh
npm --prefix experiments/opencode ci --ignore-scripts
npm --prefix experiments/opencode run check
bash experiments/opencode/runtime/smoke.sh
```

The test creates a disposable service and session, restarts OpenCode, then changes agent and model selections. It uses no inference or global configuration. Expect three lines with the name Atlas.

## Manual setup

1. Start the [local service](../../../README.md#run-the-local-phase-1-service). Use a distinct MCP credential for each participant. Keep the service database and reporter file outside the agent's workspace. Only use synthetic data where agents have shell access as the operator.
2. In a private terminal, run `npm run service -- observe demo alice ses_EXAMPLE`, substituting the actual session ID. This issues a reporter key only for that session and membership. Repeating it rotates the key. To change sessions, first `rebind` the membership and replace its MCP credential. Revocation and rebinding invalidate the reporter.
3. Create a private file (mode 0600) outside the repository. Replace the example fields:

   ```json
   {"directory":"/absolute/project","session":"ses_EXAMPLE","reporter":"REPLACE_WITH_REPORTER","port":4188}
   ```

4. Set `AGENTBUS_LINK` to that file's absolute path in the isolated OpenCode service environment. Add the absolute path of `experiments/opencode/runtime` to the project's `plugins` array. Load the project. Check `discover` from another project participant. Reload the plugin after rotating a key.

The plugin reads the paired session on load, selection changes, execution start, unarchive and every 30 seconds. It sends only the session reference, selected agent, provider, model and optional variant to loopback. Missing values stay null. After 60 seconds without a successful report, the roster hides the sample. Archive stops fresh sampling; deletion, move or unload stops the subscription. No prompt text, tools, watch changes or automatic membership enrollment are involved.

This is runtime-reported metadata. A reporter key can submit metadata for its paired session; protect it separately from the MCP key. Shared OS access can undermine that separation. The plugin cannot establish which session made an MCP call if multiple sessions share a participant credential. Selection changes between samples may be missed. Use assistant records to verify actual execution in future messaging trials.
