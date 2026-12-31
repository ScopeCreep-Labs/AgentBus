#!/usr/bin/env bash
# Run from AgentBus root. No model prompt or provider credential.
set -eu
umask 077
root=$(mktemp -d /tmp/opencode/agentbus-runtime.XXXXXXXX)
cleanup() {
  for pid in "${oc:-}" "${bus:-}"; do
    [[ -n $pid ]] || continue
    kill "$pid" 2>/dev/null || true
    wait "$pid" || true
  done
  rm -rf -- "$root"
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
export TMPDIR="$root" AGENTBUS_DB="$root/data.sqlite"
project="$root/project"
mkdir "$project" "$root/home"
bin=$(command -v opencode)
password=$(cat /proc/sys/kernel/random/uuid)
node service.ts add demo alice agent > /dev/null
node service.ts name demo alice Atlas > /dev/null
AGENTBUS_PORT=0 node service.ts > "$root/bus.log" &
bus=$!
start() {
  pushd "$project" >/dev/null
  env -i HOME="$root/home" PATH="$PATH" PWD="$project" TMPDIR="$root" \
    AGENTBUS_LINK="$root/link.json" OPENCODE_PASSWORD="$password" \
    "$bin" serve --hostname 127.0.0.1 --port 0 > "$root/oc.log" 2>&1 &
  oc=$!
  popd >/dev/null
  for i in {1..80}; do
    if grep -q '127.0.0.1:' "$root/oc.log"; then break; fi
    sleep .1
  done
  url=$(grep -oE 'http://127.0.0.1:[0-9]+' "$root/oc.log" | head -1)
  [[ -n $url ]]
}
api() {
  curl -q -fsS --noproxy '*' --max-time 8 --config - "$url/api/$1" "${@:2}" \
    <<< "user = \"opencode:$password\""
}
start
api session --json "{\"location\":{\"directory\":\"$project\"},\"agent\":\"build\",\"model\":{\"providerID\":\"openai\",\"id\":\"gpt-6-luna\"}}" > "$root/session.json"
session=$(node -p "require('$root/session.json').data.id")
kill "$oc"
wait "$oc" || true
oc=''
node service.ts observe demo alice "$session" > "$root/key.json"
node --input-type=commonjs - "$root" "$session" <<'JS'
const fs = require('node:fs')
const [, , root, session] = process.argv
const { reporter } = require(`${root}/key.json`)
const port = Number(fs.readFileSync(`${root}/bus.log`, 'utf8').match(/:(\d+)\/mcp/)[1])
fs.writeFileSync(`${root}/link.json`, JSON.stringify({ directory: `${root}/project`, session, reporter, port }))
fs.writeFileSync(`${root}/project/opencode.json`, JSON.stringify({plugins: [`${process.cwd()}/experiments/opencode/runtime`]}))
JS
start
api "plugin?location[directory]=$project" --globoff > /dev/null
check() {
  for i in {1..15}; do
    node service.ts history demo alice > "$root/history.json"
    if node --input-type=commonjs - "$root" "$1" "$2" <<'JS'
const [, , root, agent, model] = process.argv
const row = require(`${root}/history.json`).at(-1)
const runtime = JSON.parse(row.runtime)
if (row.display_name !== 'Atlas' || runtime?.agent !== agent || runtime?.model?.id !== model) process.exit(1)
console.log(row.display_name, runtime.agent, runtime.model.providerID, runtime.model.id)
JS
    then return; fi
    sleep .15
  done
  echo "Missing sample: $1 $2" >&2
  exit 1
}
check build gpt-6-luna
api "session/$session/agent" --json '{"agent":"plan"}' > /dev/null
check plan gpt-6-luna
api "session/$session/model" --json '{"model":{"providerID":"openai","id":"gpt-6.3-astra"}}' > /dev/null
check plan gpt-6.3-astra
