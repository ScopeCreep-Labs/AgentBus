import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { registry } from '../../registry.ts'
import { serve } from '../../service.ts'

assert.match(tmpdir(), /^\/tmp\/opencode\/agentbus-recovery\.[a-zA-Z0-9]+$/, 'Run bash experiments/recovery/test.sh')

function peer(t, url, token) {
  const home = mkdtempSync(`${tmpdir()}/peer-`)
  const child = fork(new URL('./client.mjs', import.meta.url), [], {
    cwd: home, execArgv: [], env: { HOME: home, TMPDIR: home, ENDPOINT: url.href, MEMBER: token }
  })
  const exit = once(child, 'exit')
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) child.kill()
    await exit
  })
  const next = () => Promise.race([
    once(child, 'message').then(([data]) => data),
    exit.then(([code]) => { throw Error(`Peer exited before reporting: ${code}`) })
  ])
  return { child, next, ready: next(), exit }
}

// Drop only B's transport. Keep A and the real service available throughout.
async function link(t, target) {
  let offline = false
  const attempts = []
  const failed = Promise.withResolvers()
  const restored = Promise.withResolvers()
  const proxy = createServer((req, res) => {
    if (offline) {
      attempts.push(performance.now())
      res.destroy()
      failed.resolve()
      return
    }
    const upstream = request(target, {
      method: req.method, headers: { ...req.headers, host: target.host }
    }, response => {
      res.writeHead(response.statusCode, response.headers)
      res.flushHeaders()
      response.on('error', () => res.destroy()).pipe(res)
      if (attempts.length && response.statusCode === 200) restored.resolve(performance.now())
    })
    upstream.on('error', () => res.destroy())
    res.on('close', () => upstream.destroy())
    req.on('error', () => upstream.destroy()).pipe(upstream)
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  t.after(() => {
    proxy.closeAllConnections()
    proxy.close()
  })
  return {
    url: new URL(`http://127.0.0.1:${proxy.address().port}/mcp`),
    drop() {
      offline = true
      proxy.closeAllConnections()
      return performance.now()
    },
    async restore() {
      await failed.promise
      offline = false
      return restored.promise
    },
    attempts
  }
}

for (const paused of [false, true]) {
  test(paused ? 'project pause survives recipient reconnect' : 'recipient reconnects after a failed retry',
    { timeout: 18000 }, async t => {
      const db = registry(`${tmpdir()}/recovery-${paused}.sqlite`)
      const add = (name, kind = 'agent') => db.provision(['add', 'demo', name, kind]).token
      const a = add('a'), b = add('b'), operator = add('operator', 'human')
      db.administer(['attention', 'demo', 'b', 'enable'])
      db.administer(['control', 'demo', 'operator', 'on'])
      const server = await serve(db, 0, true)
      t.after(async () => { await server.close(); db.close() })
      const wire = await link(t, server.url)
      const sender = peer(t, server.url, a)
      const receiver = peer(t, wire.url, b)
      assert.deepEqual(await Promise.all([sender.ready, receiver.ready]), [{ ready: 'a' }, { ready: 'b' }])
      const human = db.mailbox(operator)
      const status = () => db.mailbox(b).attention()
      const pause = paused && human.pause(true, 0, 'planned pause')
      const start = wire.drop()
      const sent = sender.next()
      sender.child.send('send')
      const { sent: id } = await sent
      assert.equal(status().pending, 1)
      assert.deepEqual(status().batches, [])
      const received = receiver.next()
      const connected = await wire.restore()
      t.diagnostic(`failed requests at ${wire.attempts.map(at => Math.round(at - start))} ms; HTTP restored at ${Math.round(connected - start)} ms`)
      if (paused) {
        // Observe a quiet window after a successful reconnect, before authorizing publication.
        assert.equal(await Promise.race([received, delay(750, 'quiet')]), 'quiet')
        assert.equal(status().paused, true)
        assert.equal(status().grant.remaining, 3)
        assert.equal(status().pending, 1)
        human.pause(false, Number(pause.revision), 'operator resume')
      }
      assert.deepEqual(await received, { received: id })
      assert.equal(status().pending, 0)
      assert.equal(status().grant.remaining, 2)
      assert.deepEqual(await Promise.all([sender.exit, receiver.exit]), [[0, null], [0, null]])
    })
}
