import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summarize } from '../../../experiments/recovery/usage.mjs'

const rows = readFileSync(new URL('trace.jsonl', import.meta.url), 'utf8').trim().split('\n').map(JSON.parse)
const events = name => rows.filter(row => row.event === name)
function one(name) {
  const matches = events(name)
  assert.equal(matches.length, 1)
  return matches[0]
}
const [first, second] = events('service listening')
assert.equal(events('service listening').length, 2)
assert.notEqual(first.pid, second.pid)
assert.equal(first.port, second.port)
assert.equal(new Set(events('ready').map(r => r.pid)).size, 2)
assert.ok(events('ready').every(r => r.utc > one('observer ready').utc))
const held = one('delivery withheld')
const crash = one('crashed')
const release = one('release')
const restart = one('restarted')
const ack = one('ack')
const pass = one('pass')
assert.ok(held.utc < crash.utc && crash.utc < release.utc && release.utc < restart.utc)
for (const r of [held, crash, restart]) {
  assert.equal(r.mail.length, 1)
  assert.equal(r.mail[0].read_at, null)
  assert.equal(r.mail[0].acknowledged_at, null)
  assert.equal(r.grant.remaining, 2)
  assert.equal(r.batches.length, 1)
  assert.equal(r.batches[0].state, 'active')
  assert.equal(r.batches[0].replayed, null)
  assert.equal(r.batches[0].opened, crash.batches[0].opened)
}
assert.equal(ack.batches.length, 1)
const [batch] = ack.batches
assert.equal(batch.opened, crash.batches[0].opened)
assert.equal(batch.state, 'complete')
assert.equal(ack.grant.remaining, 1)
assert.ok(ack.exact && ack.mail.length === 2)
assert.equal(ack.mail[1].created_at - release.start, pass.replyMs)
assert.equal(ack.mail[0].acknowledged_at - release.start, pass.ackMs)
assert.ok(pass.replyMs < pass.ackMs && pass.ackMs <= 60000)
assert.ok(ack.mail[0].acknowledged_at < batch.deadline)
const last = name => events('usage').filter(r => r.name === name).at(-1)
const nova = last('Nova')
assert.equal(last('Atlas').synthetic.length, 0)
assert.equal(nova.synthetic.length, 1)
assert.ok(Date.parse(restart.utc) <= batch.replayed && batch.replayed <= nova.synthetic[0])
assert.ok(nova.synthetic[0] <= ack.mail[0].read_at)
assert.ok(Date.parse(pass.utc) - Math.max(...nova.idle) >= 60000)
const run = one('accounting')
assert.equal(run.outcome, 'pass')
run.coordinator = {
  before: { input: 2591509, output: 442924, reasoning: 16510, cacheRead: 202210961, cacheWrite: 0, reportedCost: 0 },
  after: { input: 2592089, output: 443169, reasoning: 16516, cacheRead: 202427003, cacheWrite: 0, reportedCost: 0 }
}
const totals = summarize([run])
assert.deepEqual(totals.agents, run.participantTotals)
console.log({ replyMs: pass.replyMs, ackMs: pass.ackMs, ...totals })
