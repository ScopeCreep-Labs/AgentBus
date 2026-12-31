import test from 'node:test'
import assert from 'node:assert/strict'
import { counters, delta, summarize } from './usage.mjs'

const values = (input, output, reasoning, read) =>
  counters({ tokens: { input, output, reasoning, cache: { read, write: 0 } }, cost: 0 })
const zero = values(0, 0, 0, 0)
const session = (...rows) => [{ phase: 'baseline', values: zero },
  ...rows.map((values, i) => ({ phase: i === rows.length - 1 ? 'final' : 'sample', values }))]

test('ISO-001: repeated cumulative samples count automatic work once', () => {
  const setup = values(9463, 391, 557, 9332)
  const final = values(10468, 774, 776, 33464)
  const participants = { Nova: session(setup, final, final), Atlas: session(values(3135, 185, 36, 0)) }
  const result = summarize([{ trial: 'ISO-001', outcome: 'pass', participants }])
  assert.deepEqual(result.agents, values(13603, 959, 812, 33464))
  assert.deepEqual(delta(setup, final), values(1005, 383, 219, 24132))
  assert.equal(result.combined.input, null)
})

test('OFFLINE: retain failed enrollment and separate the pause notice', () => {
  const setup = values(7876, 338, 0, 23918)
  const paused = values(7973, 352, 0, 31206)
  assert.deepEqual(delta(setup, paused), values(97, 14, 0, 7288))
  const failed = { trial: '001', outcome: 'failed', participants: { Nova: session(values(3932, 253, 0, 10797)) } }
  const passed = { trial: '002', outcome: 'pass', participants: {
    Nova: session(setup, paused, paused, values(8600, 525, 0, 64103)), Atlas: session(values(2654, 129, 0, 4956))
  } }
  assert.deepEqual(summarize([failed, passed]).agents, values(15186, 907, 0, 79856))
  assert.throws(() => summarize([failed, failed]))
})

test('coordinator contributes only the bounded interval', () => {
  const coordinator = { before: values(100, 50, 1, 900), after: values(120, 55, 2, 960) }
  const run = { trial: 'one', outcome: 'pass', participants: { A: session(values(2, 3, 4, 5)) }, coordinator }
  assert.deepEqual(summarize([run]).combined, values(22, 8, 5, 65))
})

test('missing, reset, unsafe and interrupted counters stay unknown', () => {
  const bad = counters({ tokens: { input: -1, output: 1e20, reasoning: 0 }, secret: 'never serialize' })
  assert.deepEqual(bad, { input: null, output: null, reasoning: 0, cacheRead: null, cacheWrite: null, reportedCost: null })
  const run = { trial: 'test', outcome: 'interrupted', participants: { A: session(values(9, 1, 0, 0), zero, values(10, 2, 0, 0)) } }
  assert.equal(summarize([run]).agents.input, null)
  run.participants.A.pop()
  assert.equal(summarize([run]).agents.output, null)
})
