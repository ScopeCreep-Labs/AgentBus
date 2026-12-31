import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summarize } from '../../../experiments/recovery/usage.mjs'

// Consecutive UTC boundaries on 2026-12-31, one ongoing coordinator session.
const readings = [
  ['03:25:06.462', 2568156, 434373, 16176, 199270847],
  ['03:27:10.577', 2568597, 434548, 16196, 199440289],
  ['03:30:05.661', 2568961, 434723, 16196, 199610546],
  ['03:32:03.261', 2569473, 434952, 16196, 199781667],
  ['03:34:46.246', 2569893, 435127, 16196, 199953708],
  ['03:36:41.188', 2570405, 435302, 16203, 200126669],
  ['03:39:32.634', 2570778, 435529, 16203, 200300503]
].map(([utc, input, output, reasoning, cacheRead]) =>
  ({ utc, input, output, reasoning, cacheRead, cacheWrite: 0, reportedCost: 0 }))

const runs = []
for (let i = 0; i < 6; i++) {
  const trial = `AB-M5-ISO-00${i + 2}`
  const rows = readFileSync(new URL(`${trial}.jsonl`, import.meta.url), 'utf8').trim().split('\n').map(JSON.parse)
  const events = name => rows.filter(r => r.event === name)
  const run = rows.at(-1)
  assert.equal(run.trial, trial)
  assert.equal(run.outcome, 'pass')
  assert.equal(rows[0].event, 'observer ready')
  assert.equal(new Set(events('ready').map(r => r.pid)).size, 2)
  const offline = i % 2 === 1
  assert.equal(run.scenario, offline ? 'offline' : 'link')
  assert.equal(events('receiver transport rejected').length, offline ? 0 : 8)
  const connected = events('control').filter(r => r.transport === 'connected')
  if (offline) {
    assert.equal(connected.length, 2)
    assert.ok(connected.every(r => r.status === 'paused' && r.runs === 0))
    assert.ok(Date.parse(connected[1].utc) - Date.parse(connected[0].utc) >= 60000)
  }
  const [ack] = events('ack')
  const [release] = events('release')
  const [pass] = events('pass')
  assert.ok(ack.exact && ack.mail.length === 2 && ack.batches.length === 1)
  assert.equal(ack.batches[0].replayed, null)
  assert.equal(ack.mail[1].created_at - release.start, pass.replyMs)
  assert.equal(ack.mail[0].acknowledged_at - release.start, pass.ackMs)
  assert.ok(pass.replyMs > 0 && pass.ackMs >= pass.replyMs && pass.ackMs <= 60000)
  const nova = events('usage').filter(r => r.name === 'Nova').at(-1)
  assert.equal(nova.synthetic.length, offline ? 2 : 1)
  assert.ok(Date.parse(pass.utc) - Math.max(...nova.idle) >= 60000)
  for (const samples of Object.values(run.participants)) {
    for (const sample of samples.filter(s => ['paused control', 'quiet control', 'final'].includes(s.phase))) {
      assert.ok(Object.values(sample.change).every(n => n === 0))
    }
  }
  run.coordinator = { before: readings[i], after: readings[i + 1] }
  assert.deepEqual(summarize([run]).agents, run.participantTotals)
  runs.push(run)
}
const { agents, controller, combined } = summarize(runs)
console.log({ agents, controller, combined })
