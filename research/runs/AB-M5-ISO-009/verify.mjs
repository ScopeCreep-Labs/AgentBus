// Verify the recorded negative result, without rerunning inference.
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
const ready = events('ready')
assert.equal(new Set(ready.map(r => r.pid)).size, 2)
assert.ok(ready.every(r => r.utc > one('observer ready').utc))
const checkpoint = one('checkpoint')
const killed = one('client killed')
const receipt = one('post-crash receipt')
const replacement = one('client listening')
assert.equal(ready.find(r => r.name === 'Nova').pid, killed.old)
assert.notEqual(replacement.pid, killed.old)
assert.ok(checkpoint.utc < killed.utc && killed.utc < receipt.utc && receipt.utc < replacement.utc)
assert.equal(checkpoint.matched, 1)
assert.deepEqual(receipt.durable, { runs: 1, status: 'active', matched: 1 })
assert.equal(receipt.read_at, null)
assert.equal(receipt.acknowledged_at, null)
const end = one('client observation ended')
assert.ok(Date.parse(end.utc) - Date.parse(replacement.utc) >= 60000)
assert.ok(end.deadline < Date.parse(end.utc))
assert.deepEqual(end.saved, receipt.durable)
assert.equal(end.rebound, false)
assert.equal(end.remaining, 2)
assert.equal(end.messages, 1)
assert.equal(end.read, null)
assert.equal(end.ack, null)
assert.equal(end.replayed, null)
const nova = events('usage').filter(r => r.name === 'Nova')
assert.equal(nova.at(-1).synthetic.length, 1)
assert.ok(nova.at(-1).synthetic[0] <= Date.parse(checkpoint.utc))
assert.deepEqual(nova.at(-1).tokens, nova[0].tokens)
assert.equal(one('failed').reason, 'no automatic ACK')
const run = one('accounting')
assert.equal(run.outcome, 'failed')
run.coordinator = {
  before: { input: 2608290, output: 449945, reasoning: 16846, cacheRead: 204160675, cacheWrite: 0, reportedCost: 0 },
  after: { input: 2608781, output: 450125, reasoning: 16853, cacheRead: 204410154, cacheWrite: 0, reportedCost: 0 }
}
const totals = summarize([run])
assert.deepEqual(totals.agents, run.participantTotals)
console.log('Verified failed automatic recovery', totals)
