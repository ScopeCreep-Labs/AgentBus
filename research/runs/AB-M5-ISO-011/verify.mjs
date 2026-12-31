import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summarize } from '../../../experiments/recovery/usage.mjs'

function reading(input, output, reasoning, cacheRead) {
  return { input, output, reasoning, cacheRead, cacheWrite: 0, reportedCost: 0 }
}

function check(trial, before, after) {
  const recovered = trial === 'AB-M5-ISO-011'
  const file = new URL(`../${trial}/trace.jsonl`, import.meta.url)
  const rows = readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse)
  const events = name => rows.filter(r => r.event === name)
  function one(name) {
    const matches = events(name)
    assert.equal(matches.length, 1, name)
    return matches[0]
  }
  assert.equal(new Set(events('ready').map(r => r.pid)).size, 2)
  assert.ok(events('ready').every(r => r.utc > one('observer ready').utc))
  const cursor = one('checkpoint')
  const killed = one('client killed')
  const receipt = one('post-crash receipt')
  const restart = one('client listening')
  const start = Date.parse(restart.utc)
  assert.equal(killed.old, events('ready').find(r => r.name === 'Nova').pid)
  assert.notEqual(killed.old, restart.pid)
  assert.ok(cursor.utc < killed.utc && killed.utc < receipt.utc && receipt.utc < restart.utc)
  assert.equal(cursor.matched, 1)
  assert.equal(receipt.durable.matched, 1)
  assert.equal(receipt.read_at, null)
  assert.equal(receipt.acknowledged_at, null)
  const samples = events('scheduler sample')
  assert.deepEqual(samples.map(s => s.rebound), [false, false, true, true])
  assert.ok(samples.every(s => s.saved.matched && s.saved.runs === 1))
  const end = one('client observation ended')
  assert.ok(end.deadline < cursor.leaseUntil && cursor.leaseUntil < samples[2].saved.leaseUntil)
  assert.ok(Date.parse(end.utc) - start >= 95000)
  const last = name => events('usage').filter(r => r.name === name).at(-1)
  assert.equal(last('Atlas').synthetic.length, 0)
  assert.equal(last('Nova').synthetic.length, 1)
  assert.ok(last('Nova').synthetic[0] <= Date.parse(cursor.utc))
  const run = one('accounting')
  assert.equal(run.trial, trial)
  assert.equal(run.outcome, recovered ? 'pass' : 'failed')
  if (recovered) {
    assert.equal(one('startup dispatch').count, 1)
    assert.equal(one('startup result').status, 'dispatched')
    assert.equal(one('ack').exact, true)
    assert.equal(end.messages, 2)
    assert.equal(end.state, 'complete')
    assert.equal(end.remaining, 1)
    assert.ok(end.replayed - end.opened >= 5000 && end.replayed < end.read)
    assert.ok(end.read <= end.ack && end.ack < end.deadline && end.ack - start <= 60000)
    assert.ok(Date.parse(one('pass').utc) - Math.max(...last('Nova').idle) >= 60000)
    console.log({ replyMs: one('ack').mail[1].created_at - start, ackMs: end.ack - start })
  } else {
    assert.equal(events('startup dispatch').length, 0)
    assert.equal(one('failed').reason, 'no automatic ACK')
    assert.equal(end.messages, 1)
    assert.equal(end.remaining, 2)
    assert.equal(end.state, 'stalled')
    assert.deepEqual([end.read, end.ack, end.replayed], [null, null, null])
  }
  run.coordinator = { before, after }
  assert.deepEqual(summarize([run]).agents, run.participantTotals)
  return run
}

console.log(summarize([
  check('AB-M5-ISO-010', reading(2639111, 456060, 17452, 207890654), reading(2639598, 456243, 17475, 208201593)),
  check('AB-M5-ISO-011', reading(2657781, 462364, 18234, 210487093), reading(2813001, 466961, 18241, 210848364))
]))
