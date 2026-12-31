#!/usr/bin/env bash
# Exercise OpenCode's actual event catalog without a provider or prompt.
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
root=$(mktemp -d /tmp/opencode/discovery.XXXXXXXX)
services=()
cleanup(){
  for pid in "${services[@]}" ${bus:-}; do
    kill "$pid" 2>/dev/null || true
    wait "$pid" || true
  done
  rm -rf -- "$root"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
export TMPDIR="$root" AGENTBUS_DB="$root/db" AGENTBUS_PORT=0 AGENTBUS_EVENTS=1
declare -A tokens
for member in Nova Atlas; do
  tokens[$member]=$(node service.ts add live "$member" agent | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
  node service.ts attention live "$member" enable >/dev/null
done
node service.ts > "$root/log" &
bus=$!
for i in {1..50}; do grep -q http "$root/log" && break; sleep .1; done
url=$(grep -oE 'http://127.0.0.1:[0-9]+/mcp' "$root/log" | head -1)
discover(){
local member=$1 password op api sid path id
local dir="$root/$member"
mkdir -p "$dir/home/.config/opencode" "$dir/project" "$dir/tmp"
cd "$dir/project"
cat >opencode.json <<JSON
{"mcp":{"servers":{"agentbus":{"type":"remote","url":"$url","pool":false,"timeout":20000,"protocol":"2026-07-28","codemode":false,"oauth":false,"headers":{"Authorization":"Bearer {env:LAB_TOKEN}"}}}},"permissions":[{"action":"*","resource":"*","effect":"deny"},{"action":"opencode_list_mcp_events","resource":"*","effect":"allow"},{"action":"automation_create","resource":"*","effect":"allow"},{"action":"execute","resource":"*","effect":"allow"}]}
JSON
password=$(cat /proc/sys/kernel/random/uuid)
env -i HOME="$dir/home" PWD="$PWD" PATH="$PATH" TMPDIR="$dir/tmp" LAB_TOKEN="${tokens[$member]}" OPENCODE_PASSWORD="$password" opencode serve --hostname 127.0.0.1 --port 0 >serve.log 2>&1 &
op=$!
services+=("$op")
for i in {1..50}; do grep -q '127.0.0.1:' serve.log && break; sleep .1; done
api=$(grep -oE 'http://127.0.0.1:[0-9]+' serve.log | head -1)
call(){ curl -q -fsS --noproxy '*' --max-time 10 --config - "$api/api/$1?directory=$PWD" "${@:2}" <<< "user = \"opencode:$password\""; }
sid=$(call session -H 'Content-Type: application/json' -d "{\"location\":{\"directory\":\"$PWD\"}}" | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.id')
for i in {1..30}; do call mcp >list; grep -q connected list && break; sleep .1; done
grep -q '"status":"connected"' list
path=experimental/automation
id=$(call "$path" -H 'Content-Type: application/json' -d "{\"sessionID\":\"$sid\",\"name\":\"check\",\"trigger\":{\"type\":\"at\",\"at\":\"in 10 minutes\"},\"action\":{\"type\":\"code\",\"code\":\"return {state:await tools.opencode.list_mcp_events({server:'agentbus'})}\"}}" | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.id')
call "$path/$id/run" -X POST | node -e '
  const {state, lastOutcome} = JSON.parse(require("fs").readFileSync(0)).data
  const event = state?.events.find(e => e.server === "agentbus" && e.event === "attention.ready")
  if (lastOutcome !== "fired" || !event?.args.required.includes("grant") || !event.data.required.includes("batch"))
    throw Error("OpenCode did not discover attention.ready with grant and batch")
  console.log(process.argv[1], "OpenCode discovered attention.ready with grant and batch")
' "$member"
call "$path/$id" -X DELETE
}
discover Nova
discover Atlas
kill -0 "${services[@]}"
