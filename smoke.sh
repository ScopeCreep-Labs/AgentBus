#!/usr/bin/env bash
# Run two private OpenCode CLI connections with disposable local settings.
set -eu
root=$(mktemp -d /tmp/opencode/agentbus-smoke.XXXXXXXX)
cleanup() {
  for pid in "${services[@]}"; do
    kill "$pid" 2>/dev/null || true
    wait "$pid" || true
  done
  if [[ -n ${lab:-} ]]; then
    kill "$lab" 2>/dev/null || true
    wait "$lab" || true
  fi
  rm -rf -- "$root"
}
services=()
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
bin=$(command -v opencode)
export TMPDIR="$root" AGENTBUS_DB="$root/db.sqlite"
export AGENTBUS_A=$(cat /proc/sys/kernel/random/uuid)
export AGENTBUS_B=$(cat /proc/sys/kernel/random/uuid)
AGENTBUS_TRACE=1 AGENTBUS_PORT=0 node lab.ts > "$root/start.log" &
lab=$!
for i in {1..50}; do
  if grep -q 'AgentBus lab:' "$root/start.log"; then break; fi
  sleep .1
done
endpoint=$(awk '/AgentBus lab:/{print $3}' "$root/start.log")
[[ -n $endpoint ]]
for agent in A B; do
  dir="$root/$agent"
  mkdir "$dir"
  cd "$dir"
  mkdir -p home/.config/opencode tmp project
  cd project
  key="AGENTBUS_$agent"
  cat > opencode.json <<JSON
{"mcp":{"servers":{"agentbus":{"type":"remote","url":"$endpoint","protocol":"2026-07-28","oauth":false,"headers":{"Authorization":"Bearer {env:LAB_TOKEN}"}}}}}
JSON
  password=$(cat /proc/sys/kernel/random/uuid)
  env -i HOME="$dir/home" PWD="$PWD" PATH="$PATH" TMPDIR="$dir/tmp" LAB_TOKEN="${!key}" OPENCODE_PASSWORD="$password" \
    "$bin" serve --hostname 127.0.0.1 --port 0 > serve.log 2>&1 &
  services+=("$!")
  for i in {1..50}; do
    if grep -q '127.0.0.1:' serve.log; then break; fi
    sleep .1
  done
  url=$(grep -oE 'http://127.0.0.1:[0-9]+' serve.log | head -1)
  if [[ -z $url ]]; then echo "Service failed to start"; exit 1; fi
  for i in {1..20}; do
    curl -q -fsS --noproxy '*' --max-time 3 --config - "$url/api/mcp?directory=$PWD" \
      > list.json <<< "user = \"opencode:$password\""
    if grep -q '"status":"connected"' list.json; then break; fi
    sleep .1
  done
  node --input-type=commonjs -e '
    const servers = require("./list.json").data
    if (!servers.some(s => s.name === "agentbus" && s.status.status === "connected"))
      throw Error("AgentBus did not connect")
  '
  echo "OpenCode $agent: connected"
done
cat "$root/start.log"
for agent in A B; do
  grep -q " $agent server/discover 2026-07-28$" "$root/start.log"
  grep -q " $agent tools/list 2026-07-28$" "$root/start.log"
done
