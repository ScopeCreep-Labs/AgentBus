// A real process boundary for crash tests. No provider, plugin or model.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events'
import { registry } from '../../registry.ts'
import { serve } from '../../service.ts'

process.once('disconnect', () => process.exit())
const { DATABASE, PORT, MEMBER, ENDPOINT, CHECKPOINT } = process.env
if (DATABASE) {
  const db = registry(DATABASE)
  const server = await serve(db, Number(PORT), process.env.EVENTS === '1')
  process.send({ url: server.url.href })
  process.once('message', async () => {
    await server.close()
    db.close()
    process.disconnect()
  })
} else {
  const events = new EventsClientExtension()
  const client = new Client({ name: 'restart-peer', version: '1' }, {
    versionNegotiation: { mode: 'auto' }, extensions: [events]
  })
  await client.connect(new StreamableHTTPClientTransport(new URL(ENDPOINT), {
    requestInit: { headers: { authorization: `Bearer ${MEMBER}` } }
  }))
  async function call(name, args = {}) {
    const result = await client.callTool({ name, arguments: args })
    assert.equal(Boolean(result.isError), false, name)
    return JSON.parse(result.content[0].text)
  }
  const me = await call('register')
  const { grant } = await call('attention')
  const watch = cursor => events.subscribe({
    name: 'attention.ready', arguments: { grant: grant.id }, delivery: 'push', cursor
  })
  if (!CHECKPOINT) {
    const stream = await watch()
    const iterator = stream[Symbol.asyncIterator]()
    const waiting = iterator.next()
    process.send({ ready: me.id })
    const { value } = await waiting
    // Release the held event so the SDK can advance its cursor. The
    // checkpoint notification may arrive in a separate transport frame.
    void iterator.next().then(() => assert.fail('Unexpected second event or stream termination'))
    const deadline = performance.now() + 2000
    while (stream.cursor !== value.eventId && performance.now() < deadline) await delay(10)
    assert.equal(stream.cursor, value.eventId)
    // The parent kills this process before it reads the inbox or sends an ACK.
    process.send({ checkpoint: stream.cursor })
  } else {
    // An event checkpoint can be invalid or ahead of application progress.
    await assert.rejects(watch(crypto.randomUUID()), /Reconcile/)
    const { messages } = await call('inbox')
    assert.equal(messages.length, 1)
    const [{ id, body }] = messages
    assert.equal(body, 'Check sample')
    const { batches } = await call('attention')
    assert.equal(batches.length, 1)
    assert.equal(batches[0].id, CHECKPOINT)
    assert.equal(batches[0].message_id, id)
    const resumed = await watch(CHECKPOINT)
    const ack = await call('ack', { id })
    assert.deepEqual(await call('ack', { id }), ack)
    assert.deepEqual((await call('inbox')).messages, [])
    await resumed.cancel()
    await client.close()
    process.send({ member: me.id, received: id })
    process.disconnect()
  }
}
