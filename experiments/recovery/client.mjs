// Scripted peer: only this process's credential is supplied by the parent.
import assert from 'node:assert/strict'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events'

process.once('disconnect', () => process.exit())
const events = new EventsClientExtension()
const client = new Client({ name: 'recovery-peer', version: '1' }, {
  versionNegotiation: { mode: 'auto' }, extensions: [events]
})
await client.connect(new StreamableHTTPClientTransport(new URL(process.env.ENDPOINT), {
  requestInit: { headers: { authorization: `Bearer ${process.env.MEMBER}` } }
}))
async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args })
  assert.equal(Boolean(result.isError), false, name)
  return JSON.parse(result.content[0].text)
}

const me = await call('register')
const { members } = await call('discover')
assert.deepEqual(members.map(m => m.principal).sort(), ['a', 'b', 'operator'])
assert.equal(events.supported, true)
assert.deepEqual((await call('inbox')).messages, [])
const receiver = members.find(m => m.principal === 'b')
if (me.principal === 'a') {
  process.once('message', async () => {
    const request = { kind: 'request', to: receiver.id, body: 'Check sample', key: 'once' }
    const sent = await call('send', request)
    assert.deepEqual(await call('send', request), sent)
    assert.deepEqual((await call('inbox')).messages, [])
    process.send({ sent: sent.id })
    await client.close()
    process.disconnect()
  })
  process.send({ ready: 'a' })
} else {
  assert.equal(me.id, receiver.id)
  const { grant } = await call('attention')
  const stream = await events.subscribe({
    name: 'attention.ready', arguments: { grant: grant.id }, delivery: 'push'
  })
  const pending = stream[Symbol.asyncIterator]().next()
  process.send({ ready: 'b' })
  const { value: event } = await pending
  assert.deepEqual(event.data, { batch: event.eventId })
  const { messages } = await call('inbox')
  assert.equal(messages.length, 1)
  const [{ id, body }] = messages
  assert.equal(body, 'Check sample')
  const { batches } = await call('attention')
  assert.equal(batches.length, 1)
  assert.equal(batches[0].id, event.eventId)
  assert.equal(batches[0].message_id, id)
  await call('ack', { id })
  assert.deepEqual((await call('inbox')).messages, [])
  await stream.cancel()
  await client.close()
  process.send({ received: id })
  process.disconnect()
}
