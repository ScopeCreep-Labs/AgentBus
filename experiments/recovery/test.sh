#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
run=$(mktemp -d /tmp/opencode/agentbus-recovery.XXXXXXXX)
trap 'rm -rf -- "$run"' EXIT
trap 'exit 130' INT TERM HUP
export TMPDIR="$run"
timeout 45s node --test experiments/recovery/scenarios.mjs
