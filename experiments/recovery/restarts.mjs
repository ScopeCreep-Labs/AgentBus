import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events'
import { registry } from '../../registry.ts'

assert.match(tmpdir(), /^\/tmp\/opencode\/agentbus-recovery\.[a-zA-Z0-9]+$/, 'Run bash experiments/recovery/restart.sh')

function launch(t, env, script = 'restart-peer.mjs') {
  const home = mkdtempSync(`${tmpdir()}/peer-`)
  const child = fork(new URL(script, import.meta.url), [], {
    cwd: home, execArgv: [], env: { HOME: home, TMPDIR: home, ...env }
  })
  const exit = once(child, 'exit')
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL')
    await exit
  })
  const next = () => Promise.race([
    once(child, 'message').then(([data]) => data),
    exit.then(([code, signal]) => { throw Error(`Peer exited early: ${code ?? signal}`) })
  ])
  return {
    ready: next(), next, exit,
    async crash() {
      assert.ok(child.kill('SIGKILL'))
      assert.deepEqual(await exit, [null, 'SIGKILL'])
    },
    async stop() {
      child.send('stop')
      assert.deepEqual(await exit, [0, null])
    }
  }
}

function using(path, fn) {
  const db = registry(path)
  try { return fn(db) } finally { db.close() }
}

function fixture(t) {
  const path = `${mkdtempSync(`${tmpdir()}/store-`)}/bus.sqlite`
  const { a, b, human } = using(path, db => {
    const add = (name, kind = 'agent') => db.provision(['add', 'demo', name, kind])
    const members = { a: add('a'), b: add('b'), human: add('operator', 'human') }
    db.administer(['control', 'demo', 'operator', 'on'])
    db.administer(['attention', 'demo', 'b', 'enable'])
    return members
  })
  return {
    path, b,
    async start(port = '0', events = true) {
      const server = launch(t, { DATABASE: path, PORT: port, EVENTS: events ? '1' : '0' })
      const { url } = await server.ready
      return { ...server, url }
    },
    send: () => using(path, db => db.mailbox(a.token).send({
      to: b.id, key: 'once', kind: 'request', body: 'Check sample'
    })),
    pause: (paused, revision = 0) => using(path, db =>
      db.mailbox(human.token).pause(paused, revision, 'restart test')),
    status: () => using(path, db => db.mailbox(b.token).attention())
  }
}

for (const paused of [false, true]) {
  test(paused ? 'RESTART: committed request stays paused across SIGKILL' :
    'RESTART: surviving subscriber receives work committed during server outage',
  { timeout: 15000 }, async t => {
    const f = fixture(t)
    const server = await f.start()
    const receiver = launch(t, { ENDPOINT: server.url, MEMBER: f.b.token }, 'client.mjs')
    assert.deepEqual(await receiver.ready, { ready: 'b' })
    const pause = paused && f.pause(true)
    const before = paused && f.send()
    const start = performance.now()
    await server.crash()
    const sent = before || f.send()
    assert.equal(f.status().pending, 1)
    assert.deepEqual(f.status().batches, [])
    const received = receiver.next()
    const replacement = await f.start(new URL(server.url).port)
    assert.equal(replacement.url, server.url)
    assert.deepEqual(f.send(), sent)
    if (paused) {
      assert.equal(await Promise.race([received, delay(1500, 'quiet')]), 'quiet')
      const status = f.status()
      assert.equal(status.paused, true)
      assert.equal(status.grant.remaining, 3)
      assert.equal(status.pending, 1)
      f.pause(false, Number(pause.revision))
    }
    assert.deepEqual(await received, { received: sent.id })
    t.diagnostic(`SIGKILL to confirmed ACK: ${Math.round(performance.now() - start)} ms`)
    assert.deepEqual(await receiver.exit, [0, null])
    assert.equal(f.status().grant.remaining, 2)
    assert.equal(f.status().pending, 0)
    await replacement.stop()
  })
}

test('GAP: replacement client reconciles after event delivery without ACK', { timeout: 15000 }, async t => {
  const f = fixture(t)
  const server = await f.start()
  const env = { ENDPOINT: server.url, MEMBER: f.b.token }
  const receiver = launch(t, env)
  assert.deepEqual(await receiver.ready, { ready: f.b.id })
  const delivered = receiver.next()
  const sent = f.send()
  const { checkpoint } = await delivered
  await receiver.crash()
  const status = f.status()
  assert.equal(status.pending, 1)
  assert.equal(status.batches[0].id, checkpoint)
  const replacement = launch(t, { ...env, CHECKPOINT: checkpoint })
  assert.deepEqual(await replacement.ready, { member: f.b.id, received: sent.id })
  assert.deepEqual(await replacement.exit, [0, null])
  assert.equal(f.status().pending, 0)
  assert.equal(f.status().grant.remaining, 2)
  await server.stop()
})

test('RESTORE: stopped database copy preserves pending work independently', t => {
  const f = fixture(t)
  f.pause(true)
  const sent = f.send()
  const copy = `${f.path}.restored`
  copyFileSync(f.path, copy)
  using(copy, db => {
    const mailbox = db.mailbox(f.b.token)
    assert.equal(mailbox.attention().paused, true)
    assert.deepEqual(mailbox.list('inbox', {}).messages.map(m => m.id), [sent.id])
    mailbox.ack(sent.id)
  })
  assert.equal(using(copy, db => db.mailbox(f.b.token).attention().pending), 0)
  assert.equal(f.status().pending, 1)
})

for (const action of ['disable', 'revoke', 'rebind', 'tools-only']) {
  test(`restart control: ${action} preserves mail without restoring old access`, { timeout: 10000 }, async t => {
    const f = fixture(t)
    const first = await f.start()
    const grant = f.status().grant.id
    const sent = f.send()
    let member = f.b
    if (action === 'disable') {
      using(f.path, db => db.administer(['attention', 'demo', 'b', 'disable']))
    } else if (action !== 'tools-only') {
      member = using(f.path, db => db.provision([action, 'demo', 'b']))
    }
    await first.crash()
    const server = await f.start(new URL(first.url).port, action !== 'tools-only')
    if (action === 'revoke' || action === 'rebind') {
      const response = await fetch(server.url, {
        method: 'POST', headers: { authorization: `Bearer ${f.b.token}` }
      })
      assert.equal(response.status, 401)
      assert.equal(await response.text(), '')
      if (action === 'revoke') member = using(f.path, db => db.provision(['rebind', 'demo', 'b']))
    }
    assert.equal(member.id, f.b.id)
    const events = new EventsClientExtension()
    const client = new Client({ name: 'restart-control', version: '1' }, {
      versionNegotiation: { mode: 'auto' }, extensions: [events]
    })
    t.after(() => client.close())
    await client.connect(new StreamableHTTPClientTransport(new URL(server.url), {
      requestInit: { headers: { authorization: `Bearer ${member.token}` } }
    }))
    assert.equal(events.supported, action !== 'tools-only')
    if (events.supported) {
      await assert.rejects(events.subscribe({
        name: 'attention.ready', arguments: { grant }, delivery: 'push'
      }), /Inactive/)
    }
    const inbox = await client.callTool({ name: 'inbox', arguments: {} })
    assert.deepEqual(JSON.parse(inbox.content[0].text).messages.map(m => m.id), [sent.id])
    const status = using(f.path, db => db.mailbox(member.token).attention())
    assert.equal(status.pending, 1)
    assert.deepEqual(status.batches, [])
    if (action === 'tools-only') assert.equal(status.grant.remaining, 3)
    else assert.equal(status.grant, null)
    await server.stop()
  })
}
