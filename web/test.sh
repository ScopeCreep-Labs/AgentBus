#!/usr/bin/env bash
set -eu
run=$(mktemp -d /tmp/opencode/agentbus-web.XXXXXXXX)
trap 'rm -rf -- "$run"' EXIT
trap 'exit 130' INT TERM HUP
export TMPDIR="$run"
export CHROME_BIN="${CHROME_BIN:-$(command -v google-chrome || command -v chromium-browser || command -v chromium)}"
npm run web:build
timeout 45s node web/browser.mjs
