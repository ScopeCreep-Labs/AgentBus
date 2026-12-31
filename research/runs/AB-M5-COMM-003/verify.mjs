import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { delta, summarize } from '../../../experiments/recovery/usage.mjs'

const runs = [43, 44, 45].map(n => {
  const trial = `AB-M5-ISO-0${n}`
  const rows = readFileSync(new URL(`${trial}.jsonl`, import.meta.url), 'utf8').trim().split('\n').map(JSON.parse)
  const events = name => rows.filter(r => r.event === name)
  function one(name) {
    const matches = events(name)
    assert.equal(matches.length, 1, `${trial}: ${name}`)
    return matches[0]
  }
  const run = one('accounting')
  assert.equal(run.trial, trial)
  assert.equal(run.scenario, 'burst')
  assert.equal(run.outcome, 'pass')
  assert.deepEqual(summarize([run]).agents, run.participantTotals)
  const ready = events('ready')
  assert.deepEqual(ready.map(r => r.model.id), ['MiniMax-M4', 'glm-5.4'])
  assert.notEqual(ready[0].pid, ready[1].pid)
  assert.ok(ready.every(r => r.imported && r.utc > one('observer ready').utc))
  assert.ok(one('inputs').strict && one('armed').novaVerbatim)
  const quiet = one('quiet start').utc
  assert.ok(Date.parse(one('pass').utc) - Date.parse(quiet) >= 60000)
  for (const name of ['Atlas', 'Nova']) {
    const samples = events('usage').filter(r => r.name === name)
    const final = samples.at(-1)
    assert.deepEqual(final.tokens, samples.findLast(r => r.utc <= quiet).tokens)
    assert.equal(final.synthetic.length, Number(name === 'Nova'))
    const calls = tool => final.tools.filter(([id, state]) => id === tool && state === 'completed').length
    assert.equal(calls('agentbus_send'), name === 'Atlas' ? 4 : 3)
    assert.equal(calls('agentbus_ack'), name === 'Atlas' ? 0 : 3)
  }
  one('marker confirmed')
  one('retry confirmed')
  one('burst delivery withheld')
  const { batches, matches, mail } = one('matrix evidence')
  assert.deepEqual(batches.map(b => b.size), [3])
  assert.ok(batches[0].state === 'complete' && batches[0].replayed - batches[0].opened >= 5000)
  assert.deepEqual(matches.map(m => m.nonceIndex).sort(), [0, 1, 2])
  const requests = mail.filter(r => r.kind === 'request')
  assert.equal(requests.length, 3)
  assert.equal(mail.length, 6)
  for (const [i, r] of requests.entries()) {
    const m = matches[i]
    assert.ok(m.requestKey && m.keyed && m.echo && m.exact)
    assert.ok(one('barrier opened').opened <= r.created_at && r.created_at <= one('barrier released').released)
    assert.ok(r.created_at <= r.read_at && r.read_at <= m.replyAt && m.replyAt <= r.acknowledged_at)
    assert.ok(r.acknowledged_at - r.created_at <= 60000)
  }
  return run
})
const snapshot = (input, output, reasoning, cacheRead) =>
  ({ input, output, reasoning, cacheRead, cacheWrite: 0, reportedCost: 0 })
const controller = delta(snapshot(2968311,508112,20651,231279378), snapshot(2969351,508312,20651,231502805))
console.log({ passed: runs.length, agents: summarize(runs).agents, controller })
