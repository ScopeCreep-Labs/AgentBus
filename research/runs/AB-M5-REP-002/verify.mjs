import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summarize } from '../../../experiments/recovery/usage.mjs'

// Consecutive UTC boundaries, 2026-12-31. No participant or session identifiers.
const boundaries = [
  ['04:32:17.917', 2836294, 476153, 19105, 214885991],
  ['04:33:55.444', 2836901, 476326, 19126, 215282134],
  ['04:37:01.294', 2837222, 476502, 19126, 215679216],
  ['04:38:40.007', 2837635, 476721, 19136, 216077020],
  ['04:41:40.629', 2838014, 476897, 19136, 216475604],
  ['04:43:52.356', 2838427, 477134, 19145, 216874968],
  ['04:45:54.085', 2838934, 477315, 19145, 217275240],
  ['04:47:59.482', 2839352, 477497, 19145, 217676425]
].map(([utc, input, output, reasoning, cacheRead]) =>
  ({ utc, input, output, reasoning, cacheRead, cacheWrite: 0, reportedCost: 0 }))

const scenarios = ['restart', 'recover', 'restart', 'recover', 'paused-crash', 'invalid-crash', 'answered-crash']
const runs = scenarios.map((scenario, i) => {
  const trial = `AB-M5-ISO-0${12 + i}`
  const rows = readFileSync(new URL(`${trial}.jsonl`, import.meta.url), 'utf8').trim().split('\n').map(JSON.parse)
  const events = name => rows.filter(row => row.event === name)
  function one(name) {
    const matches = events(name)
    assert.equal(matches.length, 1, `${trial}: ${name}`)
    return matches[0]
  }
  const run = one('accounting')
  const pass = one('pass')
  assert.equal(run.trial, trial)
  assert.equal(run.scenario, scenario)
  assert.equal(run.outcome, 'pass')
  assert.equal(events('failed').length, 0)
  assert.equal(new Set(events('ready').map(r => r.pid)).size, 2)
  assert.ok(events('ready').every(r => r.utc > one('observer ready').utc && r.imported))
  const last = name => events('usage').filter(r => r.name === name).at(-1)
  const nova = last('Nova')
  assert.equal(last('Atlas').synthetic.length, 0)
  assert.equal(nova.synthetic.length, 1)
  assert.equal(events('startup dispatch').length, scenario === 'recover' ? 1 : 0)
  const answered = scenario === 'answered-crash'
  const positive = scenario === 'restart' || scenario === 'recover'
  assert.equal(nova.tools.filter(([name]) => name === 'agentbus_send').length, positive || answered ? 1 : 0)
  let start
  if (scenario === 'restart') {
    const listeners = events('service listening')
    assert.equal(listeners.length, 2)
    assert.equal(listeners[0].port, listeners[1].port)
    assert.notEqual(listeners[0].pid, listeners[1].pid)
    assert.ok(one('delivery withheld').utc < one('crashed').utc)
    assert.equal(one('crashed').mail[0].read_at, null)
    assert.equal(one('restarted').batches[0].opened, one('ack').batches[0].opened)
    start = one('release').start
  } else {
    const killed = one('client killed')
    const receipt = one('post-crash receipt')
    const end = one('client observation ended')
    start = Date.parse(one('client listening').utc)
    assert.notEqual(killed.old, one('client listening').pid)
    assert.equal(one('checkpoint').matched, 1)
    assert.equal(receipt.durable.matched, 1)
    assert.equal(receipt.acknowledged_at, null)
    assert.equal(Boolean(receipt.read_at), answered)
    assert.ok(Date.parse(end.utc) - start >= 95000)
    assert.ok(end.rebound && end.saved.matched && end.saved.runs === 1)
    if (scenario === 'recover') {
      assert.equal(one('startup result').status, 'dispatched')
      assert.equal(one('startup dispatch').count, 1)
      assert.equal(end.state, 'complete')
    } else {
      assert.ok(pass.suppressed)
      assert.equal(end.state, 'stalled')
      assert.equal(end.messages, answered ? 2 : 1)
      assert.equal(end.read, receipt.read_at)
      assert.equal(end.ack, null)
      assert.equal(end.replayed, null)
      assert.equal(end.remaining, 2)
      assert.equal(events('ack').length, 0)
      if (scenario === 'invalid-crash') {
        const denied = one('checkpoint rejected')
        assert.ok(denied.stream && denied.recovery)
      } else assert.equal(one('startup result').status, 'skip')
      if (answered) assert.ok(one('reply before crash').committed < Date.parse(killed.utc))
      if (scenario === 'paused-crash') assert.ok(Date.parse(one('project paused').utc) < start)
    }
  }
  if (positive) {
    const ack = one('ack')
    const [batch] = ack.batches
    const replyMs = ack.mail[1].created_at - start
    const ackMs = ack.mail[0].acknowledged_at - start
    assert.ok(ack.exact && ack.mail.length === 2 && ack.batches.length === 1)
    assert.ok(batch.replayed >= start && batch.replayed - batch.opened >= 5000)
    assert.ok(batch.state === 'complete' && ack.grant.remaining === 1)
    assert.ok(replyMs > 0 && ackMs >= replyMs && ackMs <= 60000 && ack.mail[0].acknowledged_at < batch.deadline)
    assert.ok(Date.parse(pass.utc) - Math.max(...nova.idle) >= 60000)
    console.log({ trial, replyMs, ackMs })
  }
  run.coordinator = { before: boundaries[i], after: boundaries[i + 1] }
  assert.deepEqual(summarize([run]).agents, run.participantTotals)
  return run
})
const { agents, controller, combined } = summarize(runs)
console.log({ agents, controller, combined })
