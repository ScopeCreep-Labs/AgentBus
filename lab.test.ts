import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events'
import { start } from './lab.ts'

const tokens = { A: randomUUID(), B: randomUUID() }
const name = 'attention.ready'
const request = { to: 'B', key: 'trial:1', body: randomUUID(), kind: 'request' }

async function connect(url: URL, who: 'A' | 'B', legacy = false) {
  const events = new EventsClientExtension()
  const client = new Client({ name: who, version: '1' }, {
    versionNegotiation: { mode: legacy ? 'legacy' : 'auto' }, extensions: [events]
  })
  const call = async (name: string, args = {}) => {
    const res = await client.callTool({ name, arguments: args })
    assert.ok(Array.isArray(res.content))
    assert.equal(res.content[0].type, 'text')
    assert.ok(!res.isError, res.content[0].text)
    return JSON.parse(res.content[0].text)
  }
  try {
    await client.connect(new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { authorization: `Bearer ${tokens[who]}` } }
    }))
    assert.deepEqual(await call('register'), { agent: who })
  } catch (err) {
    await client.close()
    throw err
  }
  return { client, events, call }
}

async function fixture(t: TestContext, path = ':memory:', barrierMs = 0) {
  const lab = await start(path, tokens, 0, barrierMs)
  const clients: Client[] = []
  let closed = false
  async function close() {
    if (closed) return
    closed = true
    try {
      await Promise.all(clients.map(client => client.close()))
    } finally {
      await lab.close()
    }
  }
  t.after(close)
  const a = await connect(lab.url, 'A')
  clients.push(a.client)
  const b = await connect(lab.url, 'B')
  clients.push(b.client)
  return { a, b, close, url: lab.url, setBOffline: lab.setBOffline }
}

test('push reaches only B; receiver reads nonce and sends one silent reply', async t => {
  const { a, b } = await fixture(t)
  assert.ok(!(await b.client.listTools()).tools.some(tool => tool.name === 'barrier'))
  assert.equal(b.events.supported, true)
  assert.deepEqual((await b.events.list()).events.map(e => e.name), [name])
  const stream = await b.events.subscribe({ name, delivery: 'push', arguments: {} })
  assert.equal(stream.deliveryMode, 'push')
  const quiet = await a.events.subscribe({ name, delivery: 'push', arguments: {} })
  const unexpected = quiet[Symbol.asyncIterator]().next()
  const next = stream[Symbol.asyncIterator]().next()
  const sent = await a.call('send', request)
  assert.deepEqual(await a.call('send', request), sent)
  const event = (await next).value
  assert.deepEqual(event.data, { batch: String(sent.id) })
  const [msg] = await b.call('inbox')
  assert.equal(msg.body, request.body)
  const reply = { to: 'A', body: `received ${msg.body}`, key: String(msg.id), kind: 'info' }
  await b.call('send', reply)
  await b.call('send', reply)
  await b.call('ack', { id: msg.id })
  await b.call('ack', { id: msg.id })
  assert.deepEqual(await b.call('inbox'), [])
  const replies = await a.call('inbox')
  assert.equal(replies.length, 1)
  assert.equal(replies[0].body, `received ${request.body}`)
  await new Promise(resolve => setTimeout(resolve, 350))
  await quiet.cancel()
  assert.equal((await unexpected).done, true)
  await stream.cancel()
})

test('busy trial exposes a bounded barrier only to B and keeps messaging live', async t => {
  const { a, b } = await fixture(t, ':memory:', 600)
  assert.ok(!(await a.client.listTools()).tools.some(tool => tool.name === 'barrier'))
  const stream = await b.events.subscribe({ name, delivery: 'push', arguments: {} })
  const next = stream[Symbol.asyncIterator]().next()
  const held = b.call('barrier')
  await new Promise(resolve => setTimeout(resolve, 100))
  const sent = await a.call('send', request)
  const event = (await next).value
  const received = Date.now()
  const { started, released, marker } = await held
  assert.equal(marker, 'finished')
  assert.equal(event.eventId, String(sent.id))
  assert.ok(Date.parse(started) <= Date.parse(event.timestamp))
  assert.ok(received < Date.parse(released))
  await stream.cancel()
})

test('offline requests replay after reopening SQLite; ack suppresses replay', async t => {
  const path = `${tmpdir()}/${randomUUID()}.sqlite`
  const first = await fixture(t, path)
  const sent = await first.a.call('send', request)
  await first.close()
  const { a, b } = await fixture(t, path)
  assert.deepEqual(await a.call('send', request), sent)
  const subscribe = () => b.events.subscribe({ name, delivery: 'push', arguments: {}, cursor: '0' })
  for (let pass = 0; pass < 2; pass++) {
    const stream = await subscribe()
    assert.equal((await stream[Symbol.asyncIterator]().next()).value.eventId, String(sent.id))
    await stream.cancel()
  }
  await b.call('ack', { id: sent.id })
  const stream = await subscribe()
  const next = stream[Symbol.asyncIterator]().next()
  await a.call('send', { ...request, key: 'broadcast', kind: 'broadcast' })
  const later = await a.call('send', { ...request, key: 'later' })
  assert.equal((await next).value.eventId, String(later.id))
  await stream.cancel()
})

test('authentication, scope, invalid inputs, conflicting retries and cap', async t => {
  const { a, b, url } = await fixture(t)
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await fetch(url, { headers: { origin: 'https://example.org' } })).status, 403)
  const { id } = await a.call('send', request)
  await assert.rejects(a.call('ack', { id }), /Unknown message/)
  await assert.rejects(b.call('ack', { id: String(id) }))
  await assert.rejects(a.call('send', { ...request, body: 'different' }), /Conflicting retry/)
  await assert.rejects(a.call('send', { ...request, to: 'A' }), /Self delivery/)
  assert.deepEqual(await a.call('inbox'), [])
  for (let i = 2; i <= 4; i++) {
    const sent = await a.call('send', { ...request, key: `trial:${i}` })
    assert.equal(sent.eligible, i <= 3)
  }
  assert.equal((await b.call('inbox')).length, 4)
})

test('resume at the SDK checkpoint skips a delivered but unread request', async t => {
  const { a, b } = await fixture(t)
  const first = await b.events.subscribe({ name, delivery: 'push', arguments: {} })
  const iterator = first[Symbol.asyncIterator]()
  const sent = await a.call('send', request)
  assert.equal((await iterator.next()).value.eventId, String(sent.id))
  // Advancing the iterator marks the previous event consumed in the SDK.
  const waiting = iterator.next()
  await first.cancel()
  await waiting
  const cursor = first.cursor
  assert.equal(cursor, String(sent.id))
  const resumed = await b.events.subscribe({ name, delivery: 'push', arguments: {}, cursor })
  const next = resumed[Symbol.asyncIterator]().next()
  await new Promise(resolve => setTimeout(resolve, 350))
  assert.equal((await b.call('inbox'))[0].id, sent.id)
  await b.call('ack', { id: sent.id })
  const later = await a.call('send', { ...request, key: 'next' })
  assert.equal((await next).value.eventId, String(later.id))
  await resumed.cancel()
})

test('legacy tools still work without events', async t => {
  const { url } = await fixture(t)
  const legacy = await connect(url, 'A', true)
  t.after(() => legacy.client.close())
  assert.equal(legacy.events.supported, false)
})

test('link failure blocks only B; its unread message survives reconnection', async t => {
  const { a, b, setBOffline, url } = await fixture(t)
  setBOffline(true)
  await assert.rejects(b.call('inbox'))
  const sent = await a.call('send', request)
  setBOffline(false)
  const restored = await connect(url, 'B')
  t.after(() => restored.client.close())
  assert.deepEqual(await restored.call('inbox'), [
    { id: sent.id, sender: 'A', body: request.body, kind: 'request' }
  ])
})

test('a committed request survives SIGKILL and signals a newly enrolled receiver', async t => {
  const path = `${tmpdir()}/${randomUUID()}.sqlite`
  const proc = spawn(process.execPath, ['lab.ts'], {
    env: { AGENTBUS_A: tokens.A, AGENTBUS_B: tokens.B, AGENTBUS_DB: path, AGENTBUS_PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  t.after(() => { if (proc.exitCode === null && !proc.signalCode) proc.kill() })
  const [line] = await once(proc.stdout, 'data')
  const a = await connect(new URL(String(line).trim().split(' ').at(-1)!), 'A')
  const sent = await a.call('send', request)
  const exited = once(proc, 'exit')
  proc.kill('SIGKILL')
  assert.equal((await exited)[1], 'SIGKILL')
  await a.client.close()
  const { b } = await fixture(t, path)
  const stream = await b.events.subscribe({ name, delivery: 'push', arguments: {} })
  assert.equal((await stream[Symbol.asyncIterator]().next()).value.eventId, String(sent.id))
  assert.equal((await b.call('inbox'))[0].body, request.body)
  await stream.cancel()
})

test('a burst has one outstanding signal; a later request arrives after drain', async t => {
  const { a, b } = await fixture(t)
  const stream = await b.events.subscribe({ name, delivery: 'push', arguments: {} })
  const iterator = stream[Symbol.asyncIterator]()
  const first = await a.call('send', request)
  const second = await a.call('send', { ...request, key: 'two' })
  assert.equal((await iterator.next()).value.eventId, String(first.id))
  const next = iterator.next()
  await new Promise(resolve => setTimeout(resolve, 350))
  assert.equal((await b.call('inbox')).length, 2)
  await b.call('ack', { id: second.id })
  await b.call('ack', { id: first.id })
  const last = await a.call('send', { ...request, key: 'three' })
  assert.equal((await next).value.eventId, String(last.id))
  await stream.cancel()
})
