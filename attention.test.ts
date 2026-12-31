import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events'
import { registry } from './registry.ts'
import { serve } from './service.ts'
import { reconcileStartup } from './reconcile.ts'

function fixture(path = ':memory:') {
  let clock = Date.now()
  const now = () => clock
  const store = registry(path, now)
  const add = (principal: string, kind = 'agent') =>
    store.provision(['add', 'demo', principal, kind]).token!
  const a = add('a')
  const b = add('b')
  const human = add('h', 'human')
  store.administer(['control', 'demo', 'h', 'on'])
  const to = String(store.renew(b, true)!.id)
  const send = (kind: 'request' | 'info' = 'request') => String(store.mailbox(a).send({
    to, kind, key: randomUUID(), body: 'private request text'
  }).id)
  const action = (...args: string[]) => store.administer(['attention', 'demo', 'b', ...args])
  const status = () => store.mailbox(b).attention()
  const enable = () => {
    action('enable')
    return String(status().grant!.id)
  }
  return { store, a, b, human, send, status, action, enable, now, tick: (ms: number) => { clock += ms } }
}

test('fixed batches drain oldest first; overlap, lost ACK, cooldown and exhaustion preserve receipts', t => {
  const f = fixture()
  t.after(() => f.store.close())
  const grant = f.enable()
  const mail = f.store.mailbox(f.b)
  const check = (cursor: string | null) => mail.check(grant, 'one', cursor === null, cursor)
  assert.equal(check(null).cursor, grant)
  f.send('info')
  f.store.mailbox(f.a).send({ key: 'group', body: 'silent' })
  assert.equal(check(grant).events.length, 0)
  const first = [f.send(), f.send(), f.send()]
  const fourth = f.send()
  const batch = check(grant)
  assert.equal(batch.events.length, 1)
  assert.deepEqual(f.status().batches.map(row => row.message_id), first)
  const fifth = f.send()
  const ack = mail.ack(first[0])
  assert.deepEqual(mail.ack(first[0]), ack)
  mail.ack(first[1])
  f.tick(5000)
  assert.equal(check(batch.cursor).events.length, 0)
  mail.ack(first[2])
  const next = check(batch.cursor)
  assert.notEqual(next.cursor, batch.cursor)
  assert.deepEqual(f.status().batches.map(row => row.message_id), [fourth, fifth])
  mail.ack(fifth)
  mail.ack(fourth)
  const sixth = f.send()
  assert.equal(check(next.cursor).events.length, 0)
  f.tick(5000)
  const last = check(next.cursor)
  assert.equal(last.events.length, 1)
  mail.ack(sixth)
  const overflow = f.send()
  f.tick(5000)
  assert.equal(check(last.cursor).events.length, 0)
  assert.equal(f.status().grant?.remaining, 0)
  assert.equal(mail.list('inbox', {}).messages.at(-1)?.id, overflow)
  assert.throws(() => f.enable(), /existing/)
  f.tick(300_000)
  assert.throws(() => check(last.cursor), /Inactive/)
  assert.equal(f.status().grant, null)
})

test('ISO-042: staggered ACKs from one inbox read cost no extra admission', t => {
  for (const firstAckEarly of [true, false]) {
    const f = fixture()
    t.after(() => f.store.close())
    const grant = f.enable()
    const mail = f.store.mailbox(f.b)
    const first = f.send()
    f.tick(1)
    const batch = mail.check(grant, 'lost', true, grant)
    f.tick(2)
    const second = f.send()
    f.tick(2)
    const third = f.send()
    f.tick(5241)
    assert.equal(mail.check(grant, 'restored', true, grant).events[0].eventId, batch.cursor)
    assert.equal(mail.list('inbox', {}).messages.length, 3)
    f.tick(7000)
    mail.ack(firstAckEarly ? first : third)
    f.tick(149)
    const next = mail.check(grant, 'restored', false, batch.cursor)
    assert.equal(next.events.length, 0)
    assert.equal(next.cursor, batch.cursor)
    f.tick(13)
    mail.ack(second)
    f.tick(173)
    mail.ack(firstAckEarly ? third : first)
    f.tick(5000)
    assert.equal(mail.check(grant, 'restored', false, next.cursor).events.length, 0)
    assert.equal(f.status().pending, 0)
    assert.equal(f.status().grant?.remaining, 1)
  }
})

test('a missing follow-up ACK delays admission at most 500 ms; unread work bypasses the delay', t => {
  for (const unread of [false, true]) {
    const f = fixture()
    t.after(() => f.store.close())
    const grant = f.enable()
    const mail = f.store.mailbox(f.b)
    const first = f.send()
    const batch = mail.check(grant, 'one', true, grant)
    const second = f.send()
    mail.list('inbox', {})
    f.tick(6000)
    mail.ack(first)
    const check = () => mail.check(grant, 'two', true, grant)
    assert.equal(check().events.length, 0)
    f.tick(499)
    assert.equal(check().events.length, 0)
    assert.equal(f.status().grant?.remaining, 2)
    const expected = [second]
    if (unread) expected.push(f.send())
    else f.tick(1)
    const next = check()
    assert.equal(next.events.length, 1)
    assert.notEqual(next.cursor, batch.cursor)
    assert.deepEqual(f.status().batches.map(r => r.message_id), expected)
    assert.equal(f.status().grant?.remaining, 1)
  }
})

test('stalled work needs explicit requeue; later arrivals progress and replay is bounded', t => {
  const f = fixture()
  t.after(() => f.store.close())
  const grant = f.enable()
  const mail = f.store.mailbox(f.b)
  const first = f.send()
  const batch = mail.check(grant, 'one', true, grant)
  f.tick(5000)
  const replay = mail.check(grant, 'two', true, grant)
  assert.equal(replay.events[0].eventId, batch.cursor)
  assert.throws(() => mail.check(grant, 'one', false, batch.cursor), /replaced/)
  f.tick(5000)
  assert.equal(mail.check(grant, 'three', true, grant).events.length, 0)
  const later = f.send()
  f.tick(20_000)
  const human = f.store.mailbox(f.human)
  assert.ok(human.activity(false).members.every(m => m.attention === undefined))
  assert.deepEqual(human.activity(true).members.find(m => m.attention?.pending)?.attention,
    { remaining: 1, pending: 2, stalled: 1 })
  const next = mail.check(grant, 'three', false, batch.cursor)
  assert.equal(next.events.length, 1)
  assert.deepEqual(f.status().batches.map(r => [r.state, r.message_id]), [['stalled', first], ['active', later]])
  mail.ack(later)
  assert.throws(() => f.action('requeue', next.cursor))
  f.action('disable')
  const renewed = f.enable()
  assert.equal(mail.check(renewed, 'four', true, renewed).events.length, 0)
  f.action('requeue', batch.cursor)
  const retry = mail.check(renewed, 'four', false, renewed)
  assert.notEqual(retry.cursor, batch.cursor)
  assert.equal(retry.events.length, 1)
  mail.ack(first)
  assert.deepEqual(f.status().batches, [])
})

test('failed admission is atomic, stale bindings are fenced and manual inbox remains usable', t => {
  const path = `${tmpdir()}/attention.sqlite`
  const f = fixture(path)
  const db = new DatabaseSync(path)
  t.after(() => { db.close(); f.store.close() })
  const mail = f.store.mailbox(f.b)
  const id = f.send()
  const grant = f.enable()
  assert.throws(() => f.store.mailbox(f.a).check(grant, 'other', true, null))
  assert.throws(() => mail.check(grant, 'gap', true, randomUUID()), /Reconcile/)
  assert.equal(mail.list('inbox', {}).messages[0].id, id)
  db.exec("CREATE TRIGGER reject BEFORE UPDATE OF remaining ON grants BEGIN SELECT raise(ABORT,'injected'); END")
  assert.throws(() => mail.check(grant, 'old', true, grant), /injected/)
  assert.equal(f.status().grant?.remaining, 3)
  assert.deepEqual(f.status().batches, [])
  assert.equal(db.prepare('SELECT published_at FROM outbox').get()?.published_at, null)
  db.exec('DROP TRIGGER reject')
  const sent = mail.check(grant, 'old', true, grant)
  assert.equal(sent.events.length, 1)
  const replacement = f.store.provision(['rebind', 'demo', 'b'])
  assert.throws(() => mail.check(grant, 'old', false, sent.cursor))
  const fresh = f.store.mailbox(replacement.token!)
  assert.throws(() => fresh.check(grant, 'new', true, null))
  assert.equal(fresh.attention().grant, null)
  assert.equal(fresh.attention().batches[0].state, 'stalled')
  assert.equal(fresh.list('inbox', {}).messages[0].id, id)
})

test('revoking a sender blocks new notifications and replay without removing committed mail', t => {
  const f = fixture()
  t.after(() => f.store.close())
  const grant = f.enable()
  const mail = f.store.mailbox(f.b)
  f.send()
  mail.check(grant, 'one', true, grant)
  f.send()
  f.store.administer(['revoke', 'demo', 'a'])
  f.tick(5000)
  assert.equal(mail.check(grant, 'two', true, grant).events.length, 0)
  f.tick(30_000)
  assert.equal(mail.check(grant, 'two', false, grant).events.length, 0)
  assert.equal(mail.list('inbox', {}).messages.length, 2)
  assert.equal(f.status().grant?.remaining, 2)
})

test('MCP startup reconciles the saved cursor once, under the original replay budget', async t => {
  const f = fixture()
  const server = await serve(f.store, 0, true)
  const receiver = await connect(server.url, f.b)
  const stranger = await connect(server.url, f.a)
  t.after(async () => {
    await Promise.all([receiver.client.close(), stranger.client.close()])
    await server.close()
    f.store.close()
  })
  const grant = f.enable()
  const mail = f.store.mailbox(f.b)
  const id = f.send()
  const batch = mail.check(grant, 'lost', true, grant).cursor
  const args = { grant, batch }
  const recover = (client = receiver.client, input: Record<string, unknown> = args) =>
    client.callTool({ name: 'attention_recover', arguments: input })
  const parse = (result: Awaited<ReturnType<typeof recover>>) => {
    assert.ok(!result.isError && result.content[0].type === 'text')
    return JSON.parse(result.content[0].text)
  }
  assert.deepEqual(parse(await recover()), { status: 'wait', retry_ms: 5000 })
  f.tick(5000)
  assert.equal(mail.check(grant, 'replacement', true, batch).events.length, 0)
  assert.ok((await recover(stranger.client)).isError)
  assert.ok((await recover(receiver.client, { ...args, batch: [batch] })).isError)
  assert.ok((await recover(receiver.client, { ...args, force: true })).isError)
  assert.ok((await recover(receiver.client, { ...args, batch: randomUUID() })).isError)
  const results = (await Promise.all([recover(), recover()])).map(parse)
  assert.deepEqual(results.map(r => r.status).sort(), ['ready', 'skip'])
  assert.deepEqual(results.find(r => r.status === 'ready'), { status: 'ready', batch, requests: [id] })
  assert.equal(f.status().grant?.remaining, 1)
  f.tick(5000)
  assert.equal(mail.check(grant, 'replacement', false, grant).events.length, 0)
  assert.equal(f.status().pending, 1)
  mail.ack(id)
  assert.deepEqual(parse(await recover()), { status: 'skip' })
})

test('startup supervisor requires a crash and continuing local consent', async t => {
  const f = fixture()
  const server = await serve(f.store, 0, true)
  const { client } = await connect(server.url, f.b)
  t.after(async () => { await client.close(); await server.close(); f.store.close() })
  const grant = f.enable()
  const mail = f.store.mailbox(f.b)
  const first = f.send()
  const second = f.send()
  const batch = mail.check(grant, 'lost', true, grant).cursor
  mail.ack(first)
  f.tick(5000)
  const received: string[][] = []
  const options = { grant, batch, unexpectedExit: true, authorized: async () => true,
    dispatch: async (requests: string[]) => { received.push(requests) } }
  assert.equal(await reconcileStartup(client, { ...options, unexpectedExit: false }), 'skip')
  assert.equal(await reconcileStartup(client, { ...options, authorized: async () => false }), 'skip')
  assert.equal(f.status().grant?.remaining, 2)
  assert.equal(await reconcileStartup(client, options), 'dispatched')
  assert.equal(await reconcileStartup(client, options), 'skip')
  assert.deepEqual(received, [[second]])
  assert.equal(mail.list('inbox', {}).messages[0].id, second)
})

test('startup excludes read, answered, paused, stale and unauthorized work', t => {
  for (const reason of ['read', 'answered', 'pause', 'stalled', 'sender', 'expired', 'disable', 'rotate', 'replayed', 'exhausted']) {
    const f = fixture()
    t.after(() => f.store.close())
    const grant = f.enable()
    const mail = f.store.mailbox(f.b)
    if (reason === 'exhausted') {
      for (let n = 0; n < 2; n++) {
        const prior = f.send()
        mail.check(grant, 'lost', true, grant)
        mail.ack(prior)
        f.tick(5000)
      }
    }
    const id = reason === 'answered' ? String(f.store.mailbox(f.a).send({
      to: String(f.store.renew(f.b, true)!.id), body: 'question', key: 'q', wait_ms: 0
    }).id) : f.send()
    const batch = mail.check(grant, 'lost', true, grant).cursor
    f.tick(5000)
    if (reason === 'read') mail.list('inbox', {})
    if (reason === 'answered') mail.send({ request_id: id, key: 'answer', body: 'done' })
    if (reason === 'pause') f.store.mailbox(f.human).pause(true, 0, 'stop')
    if (reason === 'stalled') f.tick(25000)
    if (reason === 'sender') f.store.administer(['revoke', 'demo', 'a'])
    if (reason === 'expired') f.tick(300000)
    if (reason === 'disable') f.action('disable')
    if (reason === 'rotate') f.store.provision(['rebind', 'demo', 'b'])
    if (reason === 'replayed') mail.check(grant, 'new', true, grant)
    const before = f.action('status')
    assert.notEqual(mail.recover(grant, batch)?.status, 'ready', reason)
    assert.deepEqual(f.action('status'), before)
  }
})

test('local pause during startup admission suppresses dispatch and never restores the replay', async t => {
  const f = fixture()
  const server = await serve(f.store, 0, true)
  const { client } = await connect(server.url, f.b)
  t.after(async () => { await client.close(); await server.close(); f.store.close() })
  const grant = f.enable()
  const mail = f.store.mailbox(f.b)
  f.send()
  const batch = mail.check(grant, 'lost', true, grant).cursor
  f.tick(5000)
  let checks = 0
  const recovery = await reconcileStartup(client, {
    unexpectedExit: true, grant, batch,
    authorized: async () => ++checks === 1,
    dispatch: async () => assert.fail('paused')
  })
  assert.equal(recovery, 'skip')
  assert.equal(checks, 2)
  assert.equal(f.status().grant?.remaining, 1)
  assert.equal(f.status().pending, 1)
  assert.deepEqual(mail.recover(grant, batch), { status: 'skip' })
})

async function connect(url: URL, token: string) {
  const events = new EventsClientExtension()
  const client = new Client({ name: 'scripted-receiver', version: '1' }, {
    versionNegotiation: { mode: 'auto' }, extensions: [events]
  })
  await client.connect(new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { authorization: `Bearer ${token}` } }
  }))
  const watch = (grant: string, cursor?: string) => events.subscribe({
    name: 'attention.ready', arguments: { grant }, delivery: 'push', cursor
  })
  return { events, watch, client }
}

test('MCP split burst: reconnect between ACKs preserves the last admission for unfinished work', { timeout: 7000 }, async t => {
  const f = fixture()
  const server = await serve(f.store, 0, true)
  const b = await connect(server.url, f.b)
  t.after(async () => { await b.client.close(); await server.close(); f.store.close() })
  const grant = f.enable()
  const stream = await b.watch(grant)
  const first = f.send()
  const batch = (await stream[Symbol.asyncIterator]().next()).value.eventId
  await stream.cancel()
  const second = f.send()
  const third = f.send()
  f.tick(5246)
  const replay = await b.watch(grant, grant)
  assert.equal((await replay[Symbol.asyncIterator]().next()).value.eventId, batch)
  await replay.cancel()
  const call = async (name: string, args: Record<string, string>) => {
    const result = await b.client.callTool({ name, arguments: args })
    assert.ok(!result.isError)
  }
  await call('inbox', {})
  f.tick(7000)
  await call('ack', { id: first })
  f.tick(149)
  const resumed = await b.watch(grant, batch)
  assert.equal(f.status().grant?.remaining, 1)
  await call('ack', { id: second })
  f.tick(351)
  const next = await resumed[Symbol.asyncIterator]().next()
  assert.notEqual(next.value.eventId, batch)
  assert.deepEqual(f.status().batches.map(r => r.message_id), [third])
  assert.equal(f.status().grant?.remaining, 0)
  await call('ack', { id: third })
  assert.equal(f.status().pending, 0)
  await resumed.cancel()
})

test('ask wakes a subscribed receiver and the linked reply releases the open MCP call', { timeout: 7000 }, async t => {
  const f = fixture()
  const server = await serve(f.store, 0, true)
  const a = await connect(server.url, f.a)
  const b = await connect(server.url, f.b)
  t.after(async () => {
    await Promise.all([a.client.close(), b.client.close()])
    await server.close()
    f.store.close()
  })
  const stream = await b.watch(f.enable())
  const event = stream[Symbol.asyncIterator]().next()
  const to = f.store.renew(f.b, true)!.id
  const waiting = a.client.callTool({ name: 'ask_and_wait', arguments: {
    to, key: 'question', body: 'Is the entry file free?', wait_ms: 4000
  } })
  assert.equal((await event).value.eventId, f.status().batches[0].id)
  const id = f.status().batches[0].message_id
  const response = await b.client.callTool({ name: 'reply', arguments: {
    request_id: id, key: 'decline', body: 'No, I am editing it.'
  } })
  assert.ok(!response.isError)
  const result = await waiting
  assert.ok(Array.isArray(result.content))
  assert.equal(result.content[0].type, 'text')
  const answer = JSON.parse(result.content[0].text)
  assert.equal(answer.status, 'answered')
  assert.equal(answer.request_id, id)
  assert.equal(answer.reply.body, 'No, I am editing it.')
  assert.equal(f.status().pending, 1)
  await b.client.callTool({ name: 'ack', arguments: { id } })
  assert.equal(f.status().pending, 0)
  assert.equal(f.status().grant?.remaining, 2)
  await stream.cancel()
})

test('native stream requires server opt-in, correct grant and explicit resume after pause', { timeout: 8000 }, async t => {
  const f = fixture()
  let server = await serve(f.store)
  const clients: Client[] = []
  t.after(async () => {
    await Promise.all(clients.map(c => c.close()))
    await server.close()
    f.store.close()
  })
  const off = await connect(server.url, f.b)
  clients.push(off.client)
  assert.equal(off.events.supported, false)
  assert.ok(!(await off.client.listTools()).tools.some(t => t.name === 'attention_recover'))
  await server.close()
  server = await serve(f.store, 0, true)
  const b = await connect(server.url, f.b)
  clients.push(b.client)
  assert.equal(b.events.supported, true)
  await assert.rejects(b.watch('invalid'), /invalid arguments|uuid/i)
  await assert.rejects(b.watch(randomUUID()), /Inactive/)
  const grant = f.enable()
  const a = await connect(server.url, f.a)
  clients.push(a.client)
  await assert.rejects(a.watch(grant), /Inactive/)
  const human = f.store.mailbox(f.human)
  const pause = human.pause(true, 0, 'trial')
  const stream = await b.watch(grant)
  const iterator = stream[Symbol.asyncIterator]()
  const waiting = iterator.next()
  f.send()
  await new Promise(resolve => setTimeout(resolve, 550))
  assert.equal(f.status().grant?.remaining, 3)
  assert.deepEqual(f.status().batches, [])
  human.pause(false, Number(pause.revision), 'authorized resume')
  const event = (await waiting).value
  assert.deepEqual(event.data, { batch: event.eventId })
  assert.ok(!JSON.stringify(event).includes('private'))
  const ended = assert.rejects(iterator.next(), /Inactive|replaced/)
  f.action('disable')
  await ended
  await assert.rejects(b.watch(grant), /Inactive/)
  assert.equal(f.status().pending, 1)
})

test('real checkpoints suppress repeat delivery and an older stream loses ownership', { timeout: 8000 }, async t => {
  const f = fixture()
  const server = await serve(f.store, 0, true)
  const b = await connect(server.url, f.b)
  t.after(async () => {
    await b.client.close()
    await server.close()
    f.store.close()
  })
  const grant = f.enable()
  const first = await b.watch(grant)
  const initial = first[Symbol.asyncIterator]()
  const id = f.send()
  const delivered = (await initial.next()).value
  const replaced = assert.rejects(initial.next(), /replaced/)
  assert.equal(first.cursor, delivered.eventId)
  await assert.rejects(b.watch(grant, randomUUID()), /Reconcile/)
  const resume = await b.watch(grant, delivered.eventId)
  await replaced
  const waiting = resume[Symbol.asyncIterator]().next()
  f.tick(5000)
  await new Promise(resolve => setTimeout(resolve, 450))
  assert.equal(f.status().grant?.remaining, 2)
  const result = await b.client.callTool({ name: 'attention', arguments: {} })
  assert.ok(Array.isArray(result.content))
  assert.equal(result.content[0].type, 'text')
  assert.equal(JSON.parse(result.content[0].text).batches[0].message_id, id)
  await b.client.callTool({ name: 'ack', arguments: { id } })
  f.send()
  assert.notEqual((await waiting).value.eventId, delivered.eventId)
  await resume.cancel()
})

test('unmodified SDK subscription reconnects after transport loss and database reopen', { timeout: 12000 }, async t => {
  const path = `${tmpdir()}/transport.sqlite`
  const f = fixture(path)
  let store = f.store
  let server = await serve(store, 0, true)
  const port = Number(server.url.port)
  const b = await connect(server.url, f.b)
  t.after(async () => {
    await b.client.close()
    await server.close()
    store.close()
  })
  const grant = f.enable()
  const sub = await b.watch(grant)
  const iterator = sub[Symbol.asyncIterator]()
  const waiting = iterator.next()
  await server.close()
  const id = f.send()
  store.close()
  store = registry(path, f.now)
  server = await serve(store, port, true)
  const event = (await waiting).value
  const mail = store.mailbox(f.b)
  assert.equal(event.eventId, mail.attention().batches[0].id)
  assert.equal(mail.attention().batches[0].message_id, id)
  assert.equal(mail.attention().grant?.remaining, 2)
  mail.ack(id)
  await sub.cancel()
})
