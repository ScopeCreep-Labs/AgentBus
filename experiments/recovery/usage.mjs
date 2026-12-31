// Counters are cumulative per session. Only adjacent differences are additive.
import { readFileSync } from 'node:fs'

const keys = ['input', 'output', 'reasoning', 'cacheRead', 'cacheWrite', 'reportedCost']
const fields = fn => Object.fromEntries(keys.map(k => [k, fn(k)]))
const valid = (k, n) => n >= 0 && (k === 'reportedCost' ? Number.isFinite(n) : Number.isSafeInteger(n))

export function counters({ tokens, cost }) {
  const values = {
    input: tokens?.input, output: tokens?.output, reasoning: tokens?.reasoning,
    cacheRead: tokens?.cache?.read, cacheWrite: tokens?.cache?.write, reportedCost: cost
  }
  return fields(k => valid(k, values[k]) ? values[k] : null)
}

export function delta(before, after) {
  return fields(k => valid(k, before?.[k]) && valid(k, after?.[k]) && after[k] >= before[k]
    ? after[k] - before[k] : null)
}

function sum(rows) {
  return fields(k => {
    if (!rows.length || rows.some(row => !valid(k, row?.[k]))) return null
    const total = rows.reduce((n, row) => n + row[k], 0)
    return valid(k, total) ? total : null
  })
}

export function summarize(runs) {
  if (!runs.length || new Set(runs.map(r => r.trial)).size !== runs.length) throw Error('Missing or duplicate run')
  const attempts = runs.map(({ trial, outcome, participants, coordinator }) => {
    if (!trial || !['pass', 'failed', 'interrupted', 'preflight'].includes(outcome)) throw Error('Invalid run')
    const usage = Object.values(participants).map(samples => {
      if (!Array.isArray(samples) || samples.length < 2 || samples[0].phase !== 'baseline' ||
          samples.at(-1).phase !== 'final') return null
      const phases = samples.slice(1).map((s, i) => delta(samples[i].values, s.values))
      return sum(phases)
    })
    const agents = sum(usage)
    const controller = delta(coordinator?.before, coordinator?.after)
    return { trial, outcome, agents, controller, combined: sum([agents, controller]) }
  })
  return { attempts, agents: sum(attempts.map(a => a.agents)), controller: sum(attempts.map(a => a.controller)),
    combined: sum(attempts.map(a => a.combined)) }
}

if (import.meta.main) {
  const runs = readFileSync(0, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  console.log(JSON.stringify(summarize(runs), null, 2))
}
