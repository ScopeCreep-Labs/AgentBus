#!/usr/bin/env bash
set -eu
run=$(mktemp -d /tmp/opencode/agentbus.XXXXXXXX)
trap 'rm -rf -- "$run"' EXIT
trap 'exit 130' INT TERM HUP
export TMPDIR="$run"
timeout 30s node --test lab.test.ts service.test.ts attention.test.ts experiments/recovery/usage.test.mjs
