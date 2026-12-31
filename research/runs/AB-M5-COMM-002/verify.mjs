import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { delta, summarize } from '../../../experiments/recovery/usage.mjs'

const runs = []
let replies = 0
for (let i = 34; i <= 42; i++) {
  const trial = `AB-M5-ISO-0${i}`
  const scenario = ['idle', 'duplex', 'burst'][(i - 34) % 3]
  const duplex = scenario === 'duplex', burst = scenario === 'burst', split = i === 42
  const rows = readFileSync(new URL(`${trial}.jsonl`, import.meta.url), 'utf8').trim().split('\n').map(JSON.parse)
  const events = event => rows.filter(r => r.event === event)
  function one(event) {
    const matches = events(event)
    assert.equal(matches.length, 1, `${trial}: ${event}`)
    return matches[0]
  }
  const run = one('accounting')
  assert.equal(run.trial, trial)
  assert.equal(run.scenario, scenario)
  assert.equal(run.outcome, split ? 'failed' : 'pass')
  one(run.outcome)
  assert.deepEqual(summarize([run]).agents, run.participantTotals)
  runs.push(run)
  const ready = events('ready')
  assert.deepEqual(ready.map(r => r.model.id), ['MiniMax-M4', 'glm-5.4'])
  assert.notEqual(ready[0].pid, ready[1].pid)
  assert.ok(ready.every(r => r.imported && r.utc > one('observer ready').utc))
  assert.ok(one('inputs').strict && one('armed').novaVerbatim && (!duplex || one('armed').atlasVerbatim))
  const quiet = one('quiet start').utc
  function session(name, count) {
    const samples = events('usage').filter(r => r.name === name)
    const final = samples.at(-1)
    assert.ok(Date.parse(final.utc) - Date.parse(quiet) >= 60000)
    assert.deepEqual(final.tokens, samples.findLast(r => r.utc <= quiet).tokens)
    assert.equal(final.synthetic.length, count)
    return final
  }
  const nova = session('Nova', split ? 2 : 1)
  const atlas = session('Atlas', Number(duplex))
  const { batches, mail, matches } = one('matrix evidence')
  const requests = mail.filter(m => m.kind === 'request')
  const count = burst ? 3 : duplex ? 2 : 1
  assert.equal(requests.length, count)
  assert.equal(mail.filter(m => m.kind === 'info').length, count)
  assert.deepEqual(matches.map(m => m.nonceIndex).sort(), Array.from({ length: count }, (_, n) => n))
  assert.deepEqual(batches.map(b => b.size), split ? [1, 2] : burst ? [3] : duplex ? [1, 1] : [1])
  assert.ok(batches.every((b, n) => b.state === 'complete' && Boolean(b.replayed) === (burst && !n)))
  for (const [n, m] of matches.entries()) {
    const r = requests[n]
    assert.ok(m.requestKey && m.keyed && m.echo && m.exact && m.containsBody && m.normalizedEcho)
    assert.equal(r.recipient, duplex && n === 1 ? 'Atlas' : 'Nova')
    assert.ok(r.created_at <= r.read_at && r.read_at <= m.replyAt && m.replyAt <= r.acknowledged_at)
    assert.ok(r.acknowledged_at - r.created_at <= 60000)
    replies++
  }
  if (burst) {
    one('burst delivery withheld')
    one('marker confirmed')
    assert.ok(batches[0].replayed - batches[0].opened >= 5000)
    assert.ok(requests.every(r => r.created_at >= one('barrier opened').opened &&
      r.created_at <= one('barrier released').released))
    const calls = (s, name) => s.tools.filter(([tool, status]) => tool === name && status === 'completed').length
    assert.equal(calls(atlas, 'agentbus_send'), 4)
    assert.equal(calls(nova, 'agentbus_send'), 3)
    assert.equal(calls(nova, 'agentbus_ack'), 3)
    if (split) {
      assert.ok(batches[0].opened < requests[1].created_at)
      assert.ok(requests[0].acknowledged_at < batches[1].opened && batches[1].opened < requests[1].acknowledged_at)
      assert.ok(Math.max(...nova.synthetic) > requests[2].acknowledged_at)
      assert.equal(calls(nova, 'agentbus_inbox'), 2)
    } else one('retry confirmed')
  }
}
const snapshot = (input, output, reasoning, cacheRead) =>
  ({ input, output, reasoning, cacheRead, cacheWrite: 0, reportedCost: 0 })
const controller = delta(snapshot(2945581,500223,20474,228828251), snapshot(2946891,500816,20474,229184510))
console.log({ passed: runs.filter(r => r.outcome === 'pass').length, replies, agents: summarize(runs).agents, controller })
