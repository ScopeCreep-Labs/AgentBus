# AB-M11-001 · session selection attribution

2026-12-30 UTC. Can the optional plugin recover an existing pairing and record both agent and model changes under one stable name? Expected three distinct snapshots. The owner asked for persistent names and runtime visibility. GPT-6.3 Astra implemented and ran the scripted test. No participant prompts, provider credentials, inference or manual interventions.

Reproduce with the [runtime smoke procedure](../../../experiments/opencode/runtime/README.md). Linux x86_64, Ryzen 7 7800X3D, Node 26.13.0, OpenCode and plugin SDK 2.7.0. Working tree based on `606410bf2d40f0ebfd21a90ad29d768494b63e68`. Two exploratory runs with fresh private homes and databases. The second run removed a failure diagnostic and clarified an unrelated MCP name error. CPU, memory and elapsed time unmeasured.

Both runs created a session, stopped its server, paired its ID, restarted with the plugin and checked the latest persisted history row after each operation. Sanitized output for both runs:

```text
Atlas build openai gpt-6-luna
Atlas plan openai gpt-6-luna
Atlas plan openai gpt-6.3-astra
```

The initial sample and both changes appeared within the script's bounded checks. This establishes selected configuration under one explicit pairing. Actual model execution, attribution of a particular message, shared-process isolation and rapid switching remain unverified. Temporary files including reporter keys were removed. No changes to global OpenCode configuration.

Final SHA-256 values:

```text
9ebf13d91a6d70640c5ae0a1382950861af44d2fc1e230a03cb6199e3137b96a  experiments/opencode/runtime/index.ts
526d1a5647e6cbe0cacf0cc1f9828058b4d892d37831ac243f8b2e9d416a1d05  experiments/opencode/runtime/smoke.sh
7802acdc6d4adbb85821032b9a09b313046965e899d368b82b361f8063389c42  registry.ts
f8f1f411971b4dbdbcb2bd0849f68837f5b02963ee1d0ac2cfe44deb43eaad7c  service.ts
```
