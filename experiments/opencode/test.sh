#!/usr/bin/env bash
set -eu
run=$(mktemp -d /tmp/opencode/agentbus-observer.XXXXXXXX)
trap 'rm -rf -- "$run"' EXIT
trap 'exit 130' INT TERM HUP
export TMPDIR="$run"
mkdir "$run/B"
timeout 30s node --test observer.test.mjs
