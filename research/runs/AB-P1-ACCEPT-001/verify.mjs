import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summarize } from '../../../experiments/recovery/usage.mjs'

// Coordinator windows are transcribed from the eight linked verifier outputs.
// ISO-011's verifier includes both ISO-010 and ISO-011.
const groups = [
  ['REP-001', 2, 7, 2622, 1156, 27, 1029656],
  ['ISO-008', 8, 8, 580, 245, 6, 216042],
  ['ISO-009', 9, 9, 491, 180, 7, 249479],
  ['ISO-011', 10, 11, 155707, 4780, 30, 672210],
  ['REP-002', 12, 18, 3058, 1344, 40, 2790434],
  ['COMM-001', 19, 33, 70340, 4323, 135, 6029436],
  ['COMM-002', 34, 42, 1310, 593, 0, 356259],
  ['COMM-003', 43, 45, 1040, 200, 0, 223427]
]
const failures = [9, 10, 24, 27, 29, 32, 33, 42]
const runs = []
let elapsed = 0, user = 0, system = 0, rss = 0
for (const [group, first, last] of groups) {
  for (let n = first; n <= last; n++) {
    const trial = `AB-M5-ISO-${String(n).padStart(3, '0')}`
    const prefix = group.startsWith('ISO-') ? `${trial}/trace` : `AB-M5-${group}/${trial}`
    const read = ext => readFileSync(new URL(`../${prefix}.${ext}`, import.meta.url), 'utf8').trim()
    const records = read('jsonl').split('\n').map(JSON.parse).filter(r => r.event === 'accounting')
    assert.equal(records.length, 1, trial)
    const [run] = records
    assert.equal(run.trial, trial)
    assert.equal(run.outcome, failures.includes(n) ? 'failed' : 'pass')
    assert.deepEqual(Object.keys(run.participants).sort(), ['Atlas', 'Nova'])
    assert.deepEqual(summarize([run]).agents, run.participantTotals)
    runs.push(run)
    const times = read('time').split('\n').at(-1).split(/\s+/).map(Number)
    assert.ok(times.length === 4 && times.every(v => Number.isFinite(v) && v >= 0))
    elapsed += times[0]
    user += times[1]
    system += times[2]
    rss = Math.max(rss, times[3])
  }
}
assert.equal(runs.length, 44)
const agents = summarize(runs).agents
const keys = ['input', 'output', 'reasoning', 'cacheRead']
const controller = Object.fromEntries(keys.map((key, i) => [key, groups.reduce((sum, g) => sum + g[i + 3], 0)]))
assert.deepEqual(keys.map(k => agents[k]), [647610, 51350, 53340, 1624112])
assert.deepEqual(Object.values(controller), [235148, 12821, 245, 11566943])
console.log({ attempts: runs.length, failures, agents, controller,
  seconds: [elapsed, user, system].map(v => v.toFixed(2)), peakKiB: rss })
