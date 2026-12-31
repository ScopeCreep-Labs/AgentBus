import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import observer from './index.ts'

test('ignores non-lab locations', () => {
  assert.equal(observer.setup({ location: { directory: '/unrelated' } }), undefined)
})

test('observes one session; keeps transport and watch independent and excludes content', async () => {
  const location = { directory: `${tmpdir()}/B` }
  const sessionID = 'local'
  const local = { sessionID, location }
  const tokens = { input: 19, output: 7, reasoning: 1, cache: { read: 2, write: 0 } }
  let signal, queries = 0
  const cleanup = observer.setup({
    location,
    event: { subscribe(options) {
      signal = options.signal
      return [
        { type: 'session.created', data: { sessionID: 'other', location: { directory: '/elsewhere' } } },
        { type: 'session.created', data: { ...local, sessionID: 'child', parentID: 'other' } },
        { type: 'session.created', data: local },
        { type: 'session.execution.failed', data: { sessionID: 'other', text: 'private' } },
        { type: 'session.execution.started', data: local },
        { type: 'session.usage.updated', data: { sessionID, tokens, cost: 0 } },
        { type: 'session.execution.succeeded', data: { sessionID, text: 'private' } },
        { type: 'mcp.status.changed', location, data: { server: 'agentbus' } },
        { type: 'session.archived', data: local },
        { type: 'session.execution.started', data: local }
      ]
    } },
    mcp: { list: async () => ({ location, data: [{ name: 'agentbus', status: { status: 'connected' } }] }) },
    experimental: { automation: { list: async ({ sessionID: id }) => {
      assert.equal(id, sessionID)
      if (++queries === 3) throw Error('private')
      return queries === 1 ? [] : [{
        ...location, sessionID, status: 'paused', runCount: 0,
        trigger: { type: 'event', server: 'agentbus', event: 'attention.ready' }
      }]
    } } }
  })
  await once(signal, 'abort')
  cleanup()
  const raw = readFileSync(`${location.directory}/observations.jsonl`, 'utf8')
  assert.doesNotMatch(raw, /private|local|other|child/)
  const rows = raw.trim().split('\n').map(line => JSON.parse(line))
  assert.deepEqual(rows.map(r => r.type), ['loaded', 'session.created', 'health',
    'session.execution.started', 'session.usage.updated', 'session.execution.succeeded',
    'health', 'health', 'session.archived'])
  assert.deepEqual(rows.filter(r => r.type === 'health').map(r => [r.connection, r.watch]),
    [['connected', 'absent'], ['connected', 'paused'], ['connected', 'unknown']])
  assert.equal(rows[4].input, 19)
  assert.equal(rows[4].cost, 0)
})

test('unload cancels an active subscription', () => {
  let signal
  const cleanup = observer.setup({
    location: { directory: `${tmpdir()}/B` },
    event: { subscribe(options) {
      signal = options.signal
      return (async function* () { await once(signal, 'abort') })()
    } }
  })
  assert.equal(signal.aborted, false)
  cleanup()
  assert.equal(signal.aborted, true)
})
