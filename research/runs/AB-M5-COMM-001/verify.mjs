import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summarize, delta } from '../../../experiments/recovery/usage.mjs'

const scenarios = ['idle', 'silent', 'busy', 'duplex', 'burst']
const failures = [24, 27, 29, 32, 33]
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8').trim()
const runs = []
const latencies = []
let elapsed = 0, user = 0, system = 0, rss = 0
for (let n = 19; n <= 33; n++) {
  const trial = `AB-M5-ISO-0${n}`
  const scenario = scenarios[(n - 19) % 5]
  const rows = read(`${trial}.jsonl`).split('\n').map(JSON.parse)
  const events = name => rows.filter(r => r.event === name)
  function one(name) {
    const list = events(name)
    assert.equal(list.length, 1, `${trial}: ${name}`)
    return list[0]
  }
  const [wall, u, s, peak] = read(`${trial}.time`).split('\n').at(-1).split(' ').map(Number)
  elapsed += wall
  user += u
  system += s
  rss = Math.max(peak, rss)
  const run = one('accounting')
  assert.equal(run.trial, trial)
  assert.equal(run.scenario, scenario)
  assert.equal(run.outcome, failures.includes(n) ? 'failed' : 'pass')
  one(run.outcome)
  assert.deepEqual(summarize([run]).agents, run.participantTotals)
  runs.push(run)
  const ready = events('ready')
  assert.equal(ready.length, 2)
  assert.notEqual(ready[0].pid, ready[1].pid)
  assert.ok(ready.every(r => r.imported && r.utc > one('observer ready').utc))
  assert.deepEqual(ready.map(r => r.model.id), ['MiniMax-M4', 'glm-5.4'])
  const duplex = scenario === 'duplex', silent = scenario === 'silent', burst = scenario === 'burst'
  const usage = name => events('usage').filter(r => r.name === name)
  const nova = usage('Nova').at(-1)
  const atlas = usage('Atlas').at(-1)
  assert.equal(nova.synthetic.length, Number(!silent))
  assert.equal(atlas.synthetic.length, Number(duplex && n !== 27))
  if (n === 27) {
    assert.equal(events('matrix evidence').length, 0)
    assert.ok(nova.tools.some(([tool, state]) => tool === 'agentbus_inbox' && state === 'completed'))
    continue
  }
  const { batches, mail, matches } = one('matrix evidence')
  const quiet = one('quiet start').utc
  for (const name of ['Nova', 'Atlas']) {
    const samples = usage(name)
    const before = samples.findLast(r => r.utc <= quiet)
    assert.ok(Date.parse(samples.at(-1).utc) - Date.parse(quiet) >= 60000)
    assert.deepEqual(samples.at(-1).tokens, before.tokens)
  }
  if (silent) {
    one('duplicate ACK matched')
    assert.deepEqual(batches, [])
    assert.deepEqual(mail.map(m => m.kind).sort(), ['broadcast', 'info'])
    assert.ok(mail.every(m => m.recipient === 'Nova' && !m.read_at))
    assert.ok(mail.find(m => m.kind === 'info').acknowledged_at)
    assert.deepEqual(nova.tokens, usage('Nova')[0].tokens)
    continue
  }
  const requests = mail.filter(r => r.kind === 'request')
  assert.equal(requests.length, burst ? 3 : duplex ? 2 : 1)
  assert.equal(mail.filter(r => r.kind === 'info').length, requests.length)
  assert.deepEqual(batches.map(b => b.size), burst ? [3] : duplex ? [1, 1] : [1])
  assert.ok(batches.every(b => b.state === 'complete' && Boolean(b.replayed) === burst))
  for (const r of requests) {
    assert.ok(r.created_at <= r.read_at && r.read_at <= r.acknowledged_at)
    latencies.push(r.acknowledged_at - r.created_at)
  }
  if (scenario === 'busy' || burst) {
    const { opened } = one('barrier opened')
    const { released } = one('barrier released')
    one('marker confirmed')
    assert.ok(requests.every(r => opened <= r.created_at && r.created_at <= released && r.read_at >= released))
    assert.ok(nova.synthetic[0] >= released)
  }
  if (burst) {
    one('burst delivery withheld')
    assert.ok(batches[0].replayed - batches[0].opened >= 5000)
    assert.equal(atlas.tools.filter(([t]) => t === 'agentbus_send').length, 4)
    if (n !== 33) one('retry confirmed')
  }
  if (n === 24) assert.equal(one('ack').exact, false)
  if (n >= 25) {
    assert.equal(matches.length, requests.length)
    for (const [i, m] of matches.entries()) {
      assert.equal(m.keyed, true)
      assert.equal(m.exact, n !== 29 && n !== 33)
      assert.equal(m.echo, m.exact)
      assert.equal(m.nonceIndex === -1, n === 32 && i === 0)
      assert.ok(m.replyAt - requests[i].created_at <= 60000)
    }
  }
}
assert.equal(latencies.length, 19)
assert.ok(Math.max(...latencies) <= 60000)
const snapshot = (input, output, reasoning, cacheRead) =>
  ({ input, output, reasoning, cacheRead, cacheWrite: 0, reportedCost: 0 })
const controller = delta(snapshot(2862844,487727,20253,221239825), snapshot(2933184,492050,20388,227269261))
console.log({ passed: runs.filter(r => r.outcome === 'pass').length, failures,
  agents: summarize(runs).agents, controller, elapsed, user, system, rss })
