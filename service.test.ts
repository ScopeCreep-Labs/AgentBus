import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { registry } from './registry.ts'
import { serve } from './service.ts'

// Resolves with the rejection text so tests can compare error bodies exactly.
async function failure(work: Promise<unknown>, pattern: RegExp) {
  try { await work } catch (err) {
    const message = String((err as Error).message)
    assert.match(message, pattern)
    return message
  }
  throw Error('Expected rejection')
}

const removeTasks = `DROP TABLE task_operations; DROP TABLE tasks;`
const removeAttention = `${removeTasks} DROP TABLE questions; DROP TRIGGER finish_batch; DROP TRIGGER stop_grant; DROP TRIGGER fence_grant;
  DROP TABLE batch_items; DROP TABLE batches; DROP TABLE grants;`

async function connect(url: URL, token: string, clients: Client[]) {
  const c = new Client({ name: 'test', version: '1' })
  clients.push(c)
  await c.connect(new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { authorization: `Bearer ${token}` } }
  }))
  return async (name: string, args = {}) => {
    const res = await c.callTool({ name, arguments: args })
    assert.ok(Array.isArray(res.content))
    assert.equal(res.content[0].type, 'text')
    if (res.isError) throw Error(res.content[0].text)
    return JSON.parse(res.content[0].text)
  }
}

test('operator provisions two projects; MCP scopes presence, credentials and cursors', async t => {
  const path = `${tmpdir()}/registry.sqlite`
  const admin = (...args: string[]) => JSON.parse(execFileSync(process.execPath, ['service.ts', ...args],
    { env: { ...process.env, AGENTBUS_DB: path }, encoding: 'utf8' }))
  const a = admin('add', 'demo', 'alice', 'agent')
  const b = admin('add', 'demo', 'bob', 'human')
  const other = admin('add', 'elsewhere', 'alice', 'agent')
  let now = 1000
  const store = registry(path, () => now)
  const server = await serve(store)
  const clients: Client[] = []
  t.after(async () => {
    await Promise.all(clients.map(c => c.close()))
    await server.close()
    store.close()
  })
  const client = (token: string) => connect(server.url, token, clients)
  assert.equal((await fetch(server.url)).status, 401)
  const alice = await client(a.token)
  const bob = await client(b.token)
  const second = await client(other.token)
  await assert.rejects(alice('set_name', { name: '  ' }))
  await assert.rejects(alice('set_name', { name: 'Atlas', agent: 'plan' }))
  assert.equal((await alice('set_name', { name: 'Nova' })).name_source, 'participant')
  admin('name', 'demo', 'alice', 'Atlas')
  await assert.rejects(alice('set_name', { name: 'Echo' }))
  const profile = async () => (await bob('discover')).members.find((m: any) => m.id === a.id)
  assert.equal((await profile()).display_name, 'Atlas')
  assert.equal((await second('discover')).members[0].display_name, 'alice')
  const { reporter } = admin('observe', 'demo', 'alice', 'ses_linked')
  const sample = { session: 'ses_linked', agent: 'build', model: { providerID: 'openai', id: 'gpt-6-luna' } }
  const report = async (key: string, input: object = sample) => (await fetch(new URL('/runtime', server.url), {
    method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(input)
  })).status
  assert.equal(await report(a.token), 403)
  assert.equal(await report(reporter, { ...sample, session: 'ses_other' }), 403)
  assert.equal(await report(reporter, { ...sample, prompt: 'excluded' }), 400)
  assert.equal(await report(reporter, { ...sample, agent: 'x'.repeat(5000) }), 413)
  assert.equal((await fetch(server.url, { headers: { authorization: `Bearer ${reporter}` } })).status, 401)
  assert.equal(await report(reporter), 204)
  assert.equal(await report(reporter), 204)
  const observed = await profile()
  assert.deepEqual(observed.runtime, { agent: 'build', model: sample.model, source: 'opencode' })
  assert.ok(!JSON.stringify(observed).includes('ses_linked'))
  assert.equal(observed.presence, 'unknown')
  assert.equal(await report(reporter, { ...sample, agent: 'plan' }), 204)
  const history = admin('history', 'demo', 'alice')
  assert.deepEqual(history.filter((h: any) => h.runtime).map((h: any) => JSON.parse(h.runtime).agent),
    ['build', 'plan'])
  await assert.rejects(alice('renew'))
  await assert.rejects(alice('register', { project: 'elsewhere' }))
  assert.equal((await alice('register')).id, a.id)
  assert.equal((await second('register')).id, other.id)
  await assert.rejects(alice('discover', { after: other.id }))
  assert.deepEqual((await second('discover')).members.map((m: any) => m.id), [other.id])
  const presence = async () => (await bob('discover')).members.find((m: any) => m.id === a.id).presence
  now += 30_000
  await alice('renew')
  now += 30_000
  assert.equal(await presence(), 'present')
  assert.equal((await profile()).runtime, null)
  now += 30_000
  assert.equal(await presence(), 'unknown')
  await assert.rejects(alice('renew'))
  await alice('register')
  assert.equal(await report(reporter), 204)
  const replacement = admin('rebind', 'demo', 'alice')
  assert.equal(await report(reporter), 403)
  assert.equal((await profile()).runtime, null)
  assert.equal(await presence(), 'unknown')
  await assert.rejects(alice('register'))
  const fresh = await client(replacement.token)
  const registered = await fresh('register')
  assert.equal(registered.id, a.id)
  assert.equal(registered.generation, 2)
  assert.equal(registered.display_name, 'Atlas')
  const next = admin('observe', 'demo', 'alice', 'ses_new')
  admin('revoke', 'demo', 'alice')
  assert.equal(await report(next.reporter, { ...sample, session: 'ses_new' }), 403)
  await assert.rejects(fresh('discover'))
  assert.deepEqual((await bob('discover')).members, [
    { id: b.id, kind: 'human', principal: 'bob', presence: 'unknown', display_name: 'bob',
      name_source: 'automatic', runtime: null, observed_at: null }
  ])
  await assert.rejects(second('renew'))
  assert.equal((await second('register')).id, other.id)
})

test('discover rejects guessed member IDs with first-page instructions and accepts its own next cursor', async t => {
  const store = registry(':memory:')
  const server = await serve(store)
  const clients: Client[] = []
  t.after(async () => {
    await Promise.all(clients.map(c => c.close()))
    await server.close()
    store.close()
  })
  const add = (name: string) => store.provision(['add', 'demo', name, 'agent'])
  const pair = [add('atlas'), add('nova')].sort((a, b) => String(a.id).localeCompare(String(b.id)))
  const last = pair[1]
  const call = await connect(server.url, last.token!, clients)
  for (const after of [last.id, pair[0].id, '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-000000000001']) {
    await assert.rejects(call('discover', { after }), /discover with \{\}/)
  }
  const first = await call('discover')
  assert.deepEqual(first.members.map((m: { id: string }) => m.id), pair.map(m => m.id))
  assert.equal(first.next, null)
  for (let n = 0; n < 49; n++) add(`member${n}`)
  const page = await call('discover')
  assert.equal(page.members.length, 50)
  assert.notEqual(page.next, page.members.at(-1).id)
  const tail = await call('discover', { after: page.next })
  assert.equal(tail.members.length, 1)
  assert.equal(tail.next, null)
  store.administer(['revoke', 'demo', tail.members[0].principal])
  assert.equal(store.discover(pair[0].token!, page.next), undefined)
  assert.equal(store.discover(pair[0].token!)!.members.length, 50)
})

test('ask waits for a matching reply, ignores ACK and info, and resumes without duplicates', async t => {
  const store = registry(':memory:')
  const server = await serve(store)
  const clients: Client[] = []
  t.after(async () => {
    await Promise.all(clients.map(c => c.close()))
    await server.close()
    store.close()
  })
  const add = (name: string, project = 'demo') => store.provision(['add', project, name, 'agent'])
  const alice = add('alice'), bob = add('bob')
  const a = await connect(server.url, alice.token!, clients)
  const b = await connect(server.url, bob.token!, clients)
  const other = await connect(server.url, add('eve').token!, clients)
  const foreign = await connect(server.url, add('bob', 'other').token!, clients)
  const input = { to: bob.id, key: 'ask', body: 'Are you editing index.html?' }
  await assert.rejects(a('ask_and_wait', { ...input, wait_ms: 15001 }))
  assert.deepEqual((await b('inbox')).messages, [])
  const first = await a('ask_and_wait', { ...input, wait_ms: 0 })
  assert.equal(first.status, 'pending')
  const request = (await b('inbox')).messages[0]
  assert.equal(request.reply_required, true)
  assert.equal(request.id, first.request_id)
  await b('ack', { id: request.id })
  await b('send', { to: alice.id, key: 'ordinary', kind: 'info', body: 'Yes' })
  const answer = { request_id: request.id, key: 'reply', body: 'Yes' }
  for (const caller of [a, other, foreign]) await assert.rejects(caller('reply', answer), /Unavailable/)
  await assert.rejects(a('send', { ...input, kind: 'request' }), /Conflicting retry/)
  const unrelated = await a('ask_and_wait', { ...input, key: 'other', wait_ms: 0 })
  await b('reply', { ...answer, request_id: unrelated.request_id, key: 'second' })
  const stillWaiting = await a('ask_and_wait', { ...input, wait_ms: 50 })
  assert.deepEqual(stillWaiting, first)
  const waiting = a('ask_and_wait', { ...input, wait_ms: 3000 })
  await new Promise(resolve => setTimeout(resolve, 100))
  const sent = await b('reply', answer)
  const result = await waiting
  assert.equal(result.status, 'answered')
  assert.equal(result.request_id, request.id)
  assert.equal(result.reply.id, sent.id)
  assert.equal(result.reply.sender.id, bob.id)
  assert.equal(result.reply.body, answer.body)
  assert.deepEqual(await b('reply', answer), sent)
  await assert.rejects(b('reply', { ...answer, key: 'again' }), /already answered/)
  await assert.rejects(b('reply', { ...answer, key: 'ordinary' }), /Conflicting retry/)
  assert.deepEqual(await a('ask_and_wait', { ...input, wait_ms: 0 }), result)
  const history = (await a('history')).messages
  assert.equal(history.length, 5)
  assert.equal(history[0].reply_id, sent.id)
  assert.equal(history.at(-1).in_reply_to, request.id)
  assert.equal(history.at(-1).kind, 'info')
  assert.ok(history.at(-1).read_at)
  assert.equal(history.at(-1).acknowledged_at, null)

  const left = { to: bob.id, key: 'cross', body: 'Ready?', wait_ms: 100 }
  const right = { ...left, to: alice.id }
  const [x, y] = await Promise.all([a('ask_and_wait', left), b('ask_and_wait', right)])
  assert.deepEqual([x.status, y.status], ['pending', 'pending'])
  await Promise.all([a('reply', { ...answer, request_id: y.request_id, key: 'cross-answer' }),
    b('reply', { ...answer, request_id: x.request_id, key: 'cross-answer' })])
  assert.equal((await a('ask_and_wait', left)).reply.sender.id, bob.id)
  assert.equal((await b('ask_and_wait', right)).reply.sender.id, alice.id)
})

test('v5 upgrade preserves ordinary mail and a pending question survives reopen and credential rotation', t => {
  const path = `${tmpdir()}/questions.sqlite`
  let store = registry(path)
  const a = store.provision(['add', 'demo', 'alice', 'agent'])
  const b = store.provision(['add', 'demo', 'bob', 'agent'])
  const input = { to: String(b.id), body: 'Ready?', key: 'q' }
  const plain = store.mailbox(a.token!).send({ ...input, kind: 'request' })
  store.close()
  const db = new DatabaseSync(path)
  db.exec(`${removeTasks} DROP TABLE questions; PRAGMA user_version=5`)
  db.close()
  store = registry(path)
  t.after(() => store.close())
  assert.throws(() => store.mailbox(a.token!).send(input), /Conflicting retry/)
  assert.throws(() => store.mailbox(b.token!).send({ request_id: String(plain.id), key: 'r', body: 'yes' }), /Unavailable/)
  const question = store.mailbox(a.token!).send({ ...input, key: 'new' })
  const id = String(question.id)
  store.close()
  store = registry(path)
  const fresh = store.provision(['rebind', 'demo', 'alice'])
  store.mailbox(b.token!).send({ request_id: id, key: 'r', body: 'no' })
  assert.throws(() => store.mailbox(a.token!).answer(id), /Unavailable/)
  assert.throws(() => store.mailbox(b.token!).answer(id), /Unavailable/)
  assert.equal(store.mailbox(fresh.token!).answer(id)?.body, 'no')
})

test('MCP direct delivery preserves identity, scopes pages and acknowledges gaps independently', async t => {
  let clock = 1000
  const store = registry(':memory:', () => clock)
  const server = await serve(store)
  const clients: Client[] = []
  t.after(async () => {
    await Promise.all(clients.map(c => c.close()))
    await server.close()
    store.close()
  })
  async function add(name: string, project = 'demo') {
    const member = store.provision(['add', project, name, 'agent'])
    return { id: member.id, call: await connect(server.url, member.token!, clients) }
  }
  const a = await add('alice')
  const b = await add('bob')
  const c = await add('carol')
  const foreign = await add('bob', 'other')
  const request = { to: b.id, key: 'trial:one', kind: 'request', body: '  exact text\n☀' }
  for (const args of [{ sender: c.id }, { to: a.id }, { to: foreign.id }, { to: 'bob' },
    { key: ' ' }, { body: ' ' }, { body: 'a\0b' }, { body: 'x'.repeat(8193) }, { kind: 'admin' }]) {
    await assert.rejects(a.call('send', { ...request, ...args }))
  }
  assert.deepEqual(await a.call('history'), { messages: [], next: null })
  await a.call('set_name', { name: 'Atlas' })
  const { reporter } = store.administer(['observe', 'demo', 'alice', 'ses_a']) as { reporter: string }
  const model = { providerID: 'openai', id: 'gpt-6-luna' }
  assert.ok(store.report(reporter, { session: 'ses_a', agent: 'build', model }))
  clock += 5
  const first = await a.call('send', request)
  await a.call('set_name', { name: 'Nova' })
  assert.ok(store.report(reporter, { session: 'ses_a', agent: 'plan', model }))
  clock += 60_000
  assert.deepEqual(await a.call('send', request), first)
  for (const change of [{ kind: 'info' }, { body: 'different' }, { to: c.id }]) {
    await assert.rejects(a.call('send', { ...request, ...change }), /Conflicting retry/)
  }
  const second = await a.call('send', { ...request, key: 'two', kind: 'info' })
  const third = await a.call('send', { ...request, key: 'three' })
  const sent = await a.call('history', { limit: 1 })
  assert.equal(sent.messages[0].read_at, null)
  const inbox = await b.call('inbox', { limit: 1 })
  assert.deepEqual(inbox.messages, [{
    id: first.id, sender: { id: a.id, display_name: 'Atlas', generation: 1, name_source: 'participant',
      runtime: { source: 'opencode', agent: 'build', model }, observed_at: 1000 },
    to: b.id, kind: request.kind, body: request.body, created_at: 1005, read_at: clock, acknowledged_at: null
  }])
  assert.ok(inbox.next && sent.next)
  await assert.rejects(b.call('history', { after: inbox.next }), /Invalid cursor/)
  await assert.rejects(b.call('history', { after: sent.next }), /Invalid cursor/)
  for (const outsider of [a, c, foreign]) {
    await assert.rejects(outsider.call('inbox', { after: inbox.next }), /Invalid cursor/)
    await assert.rejects(outsider.call('ack', { id: first.id }), /Unknown receipt/)
  }
  assert.deepEqual(await c.call('history'), { messages: [], next: null })
  assert.deepEqual(await foreign.call('inbox'), { messages: [], next: null })
  await assert.rejects(b.call('inbox', { limit: '1' }))
  await assert.rejects(b.call('inbox', { limit: 26 }))
  const later = await b.call('inbox', { after: inbox.next })
  assert.equal(later.messages[0].sender.display_name, 'Nova')
  assert.equal(later.messages[0].sender.runtime, null)
  assert.equal(later.messages[0].sender.observed_at, null)
  assert.equal(later.next, null)
  const ack = await b.call('ack', { id: second.id })
  clock++
  assert.deepEqual(await b.call('ack', { id: second.id }), ack)
  const ids = (page: { messages: { id: string }[] }) => page.messages.map(m => m.id)
  assert.deepEqual(ids(await b.call('inbox')), [first.id, third.id])
  await b.call('ack', { id: first.id })
  assert.deepEqual(ids(await b.call('inbox', { after: inbox.next })), [third.id])
  await b.call('ack', { id: third.id })
  assert.deepEqual(ids(await b.call('inbox')), [])
  assert.deepEqual(ids(await b.call('history')), [first.id, second.id, third.id])
  assert.equal((await a.call('history')).messages[1].acknowledged_at, ack.acknowledged_at)
  const reply = await b.call('send', { ...request, to: a.id, kind: 'info' })
  assert.deepEqual(ids(await a.call('inbox')), [reply.id])
  store.administer(['revoke', 'demo', 'bob'])
  await assert.rejects(b.call('history'))
  await assert.rejects(a.call('send', { ...request, key: 'four' }), /Unavailable recipient/)
})

test('channel and project broadcasts snapshot recipients and keep acknowledgements independent', async t => {
  const store = registry(':memory:')
  const server = await serve(store)
  const clients: Client[] = []
  t.after(async () => {
    await Promise.all(clients.map(c => c.close()))
    await server.close()
    store.close()
  })
  const add = async (principal: string, project = 'demo') =>
    connect(server.url, store.provision(['add', project, principal, 'agent']).token!, clients)
  const [a, b, c, outsider] = await Promise.all([add('a'), add('b'), add('c'), add('b', 'other')])
  const join = { action: 'join', channel: 'lab' }
  const note = { channel: 'lab', key: '1', body: 'Lab only' }
  await assert.rejects(a('broadcast', note), /Join/)
  await assert.rejects(a('channel', { ...join, channel: 'Bad Name' }))
  await a('channel', join)
  await outsider('channel', join)
  await assert.rejects(a('broadcast', note), /No other/)
  await b('channel', join)
  await b('channel', join)
  assert.deepEqual((await a('channels')).channels, [{ name: 'lab', members: 2, joined: 1 }])
  const sent = await a('broadcast', note)
  await b('channel', { ...join, action: 'leave' })
  await c('channel', join)
  assert.deepEqual(await a('broadcast', note), sent)
  await assert.rejects(a('broadcast', { key: '1', body: note.body }), /Conflicting retry/)
  assert.equal((await c('history')).messages.length, 0)
  assert.equal((await b('inbox')).messages[0].channel, 'lab')
  await b('ack', { id: sent.id })
  await assert.rejects(c('ack', { id: sent.id }), /Unknown receipt/)
  const project = await a('broadcast', { key: '2', body: 'All members' })
  await b('ack', { id: project.id })
  assert.equal((await b('inbox')).messages.length, 0)
  assert.equal((await c('inbox')).messages[0].id, project.id)
  await c('ack', { id: project.id })
  assert.equal((await a('inbox')).messages.length, 0)
  assert.equal((await outsider('inbox')).messages.length, 0)
  const late = await add('late')
  assert.equal((await late('history')).messages.length, 0)
  await assert.rejects(a('broadcast', { key: '3', body: 'Wake', kind: 'request' }))
})

test('human activity is opt-in, scoped and audited; pause requires a grant and current revision', async t => {
  const path = `${tmpdir()}/activity.sqlite`
  const store = registry(path)
  const server = await serve(store)
  const db = new DatabaseSync(path)
  t.after(async () => {
    await server.close()
    db.close()
    store.close()
  })
  const h = store.provision(['add', 'demo', 'h', 'human'])
  const other = store.provision(['add', 'elsewhere', 'h', 'human'])
  const a = store.provision(['add', 'demo', 'a', 'agent'])
  const b = store.provision(['add', 'demo', 'b', 'agent'])
  const mail = store.mailbox(a.token!)
  const direct = mail.send({ to: String(b.id), kind: 'info', body: 'third party', key: 'one' })
  const activity = { action: 'activity', all: false }
  const observe = { ...activity, all: true }
  const post = async (token: string, data: object, status = 200, origin = server.url.origin) => {
    const response = await fetch(new URL('/api', server.url), {
      method: 'POST', headers: { authorization: `Bearer ${token}`, origin, 'content-type': 'application/json' },
      body: JSON.stringify(data)
    })
    assert.equal(response.status, status)
    if (status === 200) return response.json()
  }
  const board = { action: 'board' }
  const task = store.board(a.token!).publish({ key: 'one', title: 'Test', description: 'Project only' })
  await post(a.token!, board, 401)
  await post(h.token!, board, 403, 'https://other.example')
  await post(h.token!, { ...board, project: 'elsewhere' }, 400)
  await post(h.token!, { ...board, limit: 26 }, 400)
  assert.deepEqual(await post(other.token!, board), { tasks: [], next: null, counts: { open: 0, working: 0, done: 0, verified: 0 } })
  for (const after of [task.id, `task:${task.id}`, `task:${randomUUID()}`, 'x'.repeat(64)]) {
    await post(other.token!, { ...board, after }, 409)
  }
  await post(other.token!, { ...board, after: 'x'.repeat(65) }, 400)
  const shown = await post(h.token!, board)
  assert.deepEqual(shown, store.board(a.token!).list({}))
  assert.deepEqual(shown.counts, { open: 1, working: 0, done: 0, verified: 0 })
  assert.equal(db.prepare('SELECT count(*) AS n FROM interventions').get()?.n, 0)
  await post(a.token!, observe, 401)
  await post(h.token!, observe, 403, 'https://other.example')
  await post(h.token!, { ...observe, project: 'elsewhere' }, 400)
  assert.equal((await post(h.token!, activity)).messages.length, 0)
  assert.equal((await post(other.token!, observe)).messages.length, 0)
  assert.equal((await post(h.token!, observe)).messages[0].id, direct.id)
  const receipt = db.prepare('SELECT * FROM receipts WHERE message_id=?').get(direct.id)
  assert.equal(receipt?.read_at, null)
  assert.equal(receipt?.acknowledged_at, null)
  assert.equal(db.prepare("SELECT count(*) AS n FROM interventions WHERE actor=? AND action='observe'").get(h.id)?.n, 1)
  const pause = { action: 'publication', paused: true, reason: 'Stop', revision: 0 }
  await post(h.token!, pause, 409)
  assert.throws(() => store.administer(['control', 'demo', 'a', 'on']))
  store.administer(['control', 'demo', 'h', 'on'])
  const paused = await post(h.token!, pause)
  assert.equal(paused.paused, true)
  await post(h.token!, { ...pause, paused: false }, 409)
  assert.equal((await post(other.token!, activity)).publication.paused, false)
  for (let i = 0; i < 26; i++) mail.send({ key: `p${i}`, body: `message ${i}` })
  const latest = await post(h.token!, activity)
  assert.equal(latest.messages.length, 25)
  assert.ok(latest.older)
  assert.equal((await post(h.token!, { ...activity, before: latest.older })).messages[0].body, 'message 0')
  await post(h.token!, { ...observe, before: latest.older }, 409)
  assert.equal(db.prepare('SELECT count(*) AS n FROM outbox WHERE published_at IS NOT NULL').get()?.n, 0)
  const reopened = registry(path)
  try {
    assert.equal(reopened.mailbox(h.token!).activity(false).publication.paused, true)
  } finally {
    reopened.close()
  }
  const resume = { ...pause, paused: false, revision: paused.revision }
  assert.equal((await post(h.token!, resume)).paused, false)
  store.administer(['revoke', 'demo', 'h'])
  await post(h.token!, observe, 401)
  const replacement = store.provision(['rebind', 'demo', 'h'])
  assert.equal((await post(replacement.token!, activity)).controls, false)
})

test('v3 upgrade preserves direct receipts, history cursors, retry keys and audit events', () => {
  const path = `${tmpdir()}/v3.sqlite`
  const initial = registry(path)
  const a = initial.provision(['add', 'demo', 'a', 'agent'])
  const b = initial.provision(['add', 'demo', 'b', 'agent'])
  const input = { to: String(b.id), kind: 'info' as const, body: 'old', key: 'first' }
  const first = initial.mailbox(a.token!).send(input)
  const last = initial.mailbox(a.token!).send({ ...input, key: 'last' })
  const page = initial.mailbox(b.token!).list('inbox', { limit: 1 })
  const ack = initial.mailbox(b.token!).ack(String(first.id))
  initial.close()
  const db = new DatabaseSync(path)
  db.exec(`${removeAttention} DROP TRIGGER revoke_access; DROP TABLE subscriptions; DROP TABLE channels;
    DROP TABLE controllers; DROP TABLE interventions; DROP INDEX project_messages;
    ALTER TABLE receipts RENAME TO tmp_receipts;
    CREATE TABLE receipts(message_id TEXT PRIMARY KEY REFERENCES messages(id),read_at INTEGER,acknowledged_at INTEGER) STRICT;
    INSERT INTO receipts SELECT message_id,read_at,acknowledged_at FROM tmp_receipts;
    DROP TABLE tmp_receipts;`)
  // Recreate the v3 column layout, preserving all child references.
  db.exec(`PRAGMA foreign_keys=OFF;
    CREATE TABLE original(seq INTEGER PRIMARY KEY,id TEXT UNIQUE NOT NULL, project TEXT NOT NULL,
      sender TEXT NOT NULL REFERENCES members(id), recipient TEXT NOT NULL REFERENCES members(id),
      retry_key TEXT NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL,attribution TEXT NOT NULL,created_at INTEGER NOT NULL,
      UNIQUE(project,sender,retry_key)) STRICT;
    INSERT INTO original SELECT seq,id,project,sender,recipient,retry_key,kind,body,attribution,created_at FROM messages;
    DROP TABLE messages; ALTER TABLE original RENAME TO messages;
    PRAGMA foreign_keys=ON; PRAGMA user_version=3`)
  db.close()
  const upgraded = registry(path)
  try {
    assert.deepEqual(upgraded.mailbox(a.token!).send(input), first)
    assert.deepEqual(upgraded.mailbox(b.token!).ack(String(first.id)), ack)
    const next = upgraded.mailbox(b.token!).list('inbox', { after: String(page.next) })
    assert.equal(next.messages[0].id, last.id)
    const check = new DatabaseSync(path)
    try {
      assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), [])
      assert.equal(check.prepare('SELECT count(*) AS n FROM outbox').get()?.n, 2)
      assert.equal(check.prepare('SELECT count(*) AS n FROM message_audit').get()?.n, 5)
    } finally { check.close() }
  } finally { upgraded.close() }
})

test('outbox write failure rolls back message, receipts, history, audit and retry key', () => {
  const path = `${tmpdir()}/rollback.sqlite`
  const store = registry(path)
  const inspection = new DatabaseSync(path)
  try {
    const a = store.provision(['add', 'demo', 'a', 'agent'])
    const b = store.provision(['add', 'demo', 'b', 'agent'])
    const send = () => store.mailbox(a.token!).send({ to: String(b.id), key: 'k', kind: 'info', body: 'hello' })
    inspection.exec("CREATE TRIGGER fail BEFORE INSERT ON outbox BEGIN SELECT raise(ABORT,'injected'); END")
    assert.throws(send, /injected/)
    for (const table of ['messages', 'receipts', 'message_feed', 'message_audit', 'outbox']) {
      assert.equal(inspection.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n, 0)
    }
    inspection.exec('DROP TRIGGER fail')
    assert.ok(send().id)
  } finally {
    inspection.close()
    store.close()
  }
})

test('v2 database gains direct messaging without resetting an existing identity or reporter', () => {
  const path = `${tmpdir()}/v2.sqlite`
  const seed = registry(path)
  const a = seed.provision(['add', 'demo', 'a', 'agent'])
  const b = seed.provision(['add', 'demo', 'b', 'agent'])
  seed.name(a.token!, 'Atlas')
  const { reporter } = seed.administer(['observe', 'demo', 'a', 'ses_atlas']) as { reporter: string }
  seed.close()
  // Retain the populated membership schema exactly as it existed before M2.
  const legacy = new DatabaseSync(path)
  legacy.exec(`${removeAttention} DROP TRIGGER revoke_access; DROP TABLE subscriptions; DROP TABLE channels;
    DROP TABLE controllers; DROP TABLE interventions;
    DROP TABLE outbox; DROP TABLE message_audit; DROP TABLE message_feed;
    DROP TABLE receipts; DROP TABLE messages; PRAGMA user_version=2`)
  legacy.close()
  const upgraded = registry(path)
  try {
    assert.ok(upgraded.report(reporter, { session: 'ses_atlas', agent: 'plan', model: null }))
    const sent = upgraded.mailbox(a.token!).send({ to: String(b.id), key: 'v2', kind: 'info', body: 'hello' })
    const [message] = upgraded.mailbox(b.token!).list('inbox', {}).messages
    assert.equal(message.id, sent.id)
    assert.equal(message.sender.id, a.id)
    assert.equal(message.sender.display_name, 'Atlas')
    assert.equal(message.sender.runtime.agent, 'plan')
    assert.equal(message.sender.runtime.model, null)
  } finally {
    upgraded.close()
  }
})

function serviceLauncher(t: test.TestContext, path: string, quiet = false) {
  return async function launch() {
    const proc = spawn(process.execPath, ['service.ts'], {
      env: { AGENTBUS_PORT: '0', AGENTBUS_DB: path, TMPDIR: tmpdir() }, stdio: ['ignore', 'pipe', quiet ? 'ignore' : 'inherit']
    })
    const exited = once(proc, 'exit')
    t.after(async () => {
      if (proc.exitCode === null && !proc.signalCode) proc.kill()
      await exited
    })
    // A process that exits before announcing its port must fail the launch
    // instead of leaving the test waiting on stdout until the suite timeout.
    const [line] = await Promise.race([
      once(proc.stdout, 'data'),
      exited.then(([code, signal]) => {
        throw Object.assign(Error(`Service exited before startup (code ${code}, signal ${signal})`), { code, signal })
      })
    ])
    return { proc, exited, url: new URL(String(line).trim().split(' ').at(-1)!) }
  }
}

test('two service processes race one retry key; committed work survives SIGKILL before publication', async t => {
  const path = `${tmpdir()}/direct-crash.sqlite`
  const store = registry(path)
  const a = store.provision(['add', 'demo', 'a', 'agent'])
  const b = store.provision(['add', 'demo', 'b', 'agent'])
  store.close()
  const clients: Client[] = []
  const launch = serviceLauncher(t, path)
  t.after(async () => { await Promise.all(clients.map(c => c.close())) })
  const servers = await Promise.all([launch(), launch()])
  const senders = await Promise.all(servers.map(s => connect(s.url, a.token!, clients)))
  const request = { to: b.id, key: 'once', kind: 'request', body: 'restart' }
  const [one, two] = await Promise.all(senders.map(call => call('send', request)))
  assert.deepEqual(one, two)
  for (const server of servers) server.proc.kill('SIGKILL')
  for (const server of servers) assert.equal((await server.exited)[1], 'SIGKILL')
  const restarted = await launch()
  const receive = await connect(restarted.url, b.token!, clients)
  const resend = await connect(restarted.url, a.token!, clients)
  assert.deepEqual(await resend('send', request), one)
  const inbox = await receive('inbox')
  assert.equal(inbox.messages.length, 1)
  assert.equal(inbox.messages[0].id, one.id)
  assert.equal(inbox.messages[0].body, 'restart')
  const receipt = await receive('ack', { id: one.id })
  assert.deepEqual(await receive('ack', { id: one.id }), receipt)
  const db = new DatabaseSync(path)
  try {
    assert.equal(db.prepare('SELECT count(*) AS n FROM outbox WHERE published_at IS NULL').get()?.n, 1)
    assert.equal(db.prepare('SELECT message_id FROM outbox').get()?.message_id, one.id)
    assert.deepEqual(db.prepare('SELECT action FROM message_audit ORDER BY sequence').all().map(r => r.action),
      ['sent', 'read', 'acknowledged'])
  } finally {
    db.close()
  }
})

test('MCP tasks: exactly one claim across processes, issuer verification and durable retries', async t => {
  const path = `${tmpdir()}/task-race.sqlite`
  const store = registry(path)
  const add = (name: string, project = 'demo') => store.provision(['add', project, name, 'agent'])
  const issuer = add('alice'), workers = [add('bob'), add('carol')], other = add('alice', 'other')
  store.close()
  const clients: Client[] = []
  t.after(async () => { await Promise.all(clients.map(c => c.close())) })
  const launch = serviceLauncher(t, path)
  const servers = await Promise.all([launch(), launch()])
  const alice = await connect(servers[0].url, issuer.token!, clients)
  const foreign = await connect(servers[1].url, other.token!, clients)
  const calls = await Promise.all(workers.map((w, i) => connect(servers[i].url, w.token!, clients)))
  const publish = { title: 'Review sample', description: 'Check both files.\n☀', key: 'first' }
  for (const bad of [{ title: ' ' }, { title: 'a\nb' }, { title: 'x'.repeat(121) }, { description: '\0' },
    { description: 'x'.repeat(4001) }, { description: '\ud800' }, { key: '!' }, { claimant: workers[0].id }]) {
    await assert.rejects(alice('task_publish', { ...publish, ...bad }))
  }
  const open = await alice('task_publish', publish)
  const { id } = open
  // clients[0] is alice's client. The board keeps exactly five tools and never
  // grows assignment or notification surfaces.
  const names = (await clients[0].listTools()).tools.map(tool => tool.name)
  assert.deepEqual(names.filter(name => name.startsWith('task_')).sort(),
    ['task_claim', 'task_done', 'task_list', 'task_publish', 'task_verify'])
  assert.ok(!names.some(name => /assign|notif/i.test(name)))
  const claim = { id, key: 'first' }
  const done = { id, key: 'finish', result: 'Both checked.\nNo defects.' }
  const verify = { id, key: 'approve' }
  const counts = { open: 1, working: 0, done: 0, verified: 0 }
  const board = await calls[0]('task_list')
  const initial = board.tasks
  assert.equal(board.next, null)
  assert.deepEqual(board.counts, counts)
  assert.equal(initial.length, 1)
  assert.deepEqual(initial[0], { id, title: publish.title, description: publish.description, status: 'open',
    issuer: { id: issuer.id, principal: 'alice', display_name: 'alice' }, created_at: open.at,
    claimant: null, claimed_at: null, result: null, done_at: null, verifier: null, verified_at: null })
  // Counts describe the caller's whole project and never leak another project's board.
  assert.deepEqual(await foreign('task_list'), { tasks: [], next: null, counts: { open: 0, working: 0, done: 0, verified: 0 } })
  // Any cursor up to 64 characters that is not a task of the caller's own project
  // fails with one generic message: unknown, foreign and malformed are indistinguishable.
  const malformed = [id, `task:${randomUUID()}`, 'task:not a uuid', 'roster:x', '', 'x'.repeat(64)]
  const rejected = await Promise.all([
    ...malformed.map(after => failure(foreign('task_list', { after }), /^"Invalid task cursor/)),
    failure(foreign('task_list', { after: `task:${id}` }), /^"Invalid task cursor/),
    ...malformed.map(after => failure(alice('task_list', { after }), /^"Invalid task cursor/))
  ])
  assert.equal(new Set(rejected).size, 1)
  for (const limit of [0, 26, '1']) await assert.rejects(alice('task_list', { limit }))
  await assert.rejects(alice('task_list', { after: 'x'.repeat(65) }))
  assert.equal((await alice('task_list', { limit: 25 })).tasks.length, 1)
  // A foreign or unknown task id yields exactly the same text, so a helpful
  // suffix can never confirm that a task exists in another project or stage.
  const [foreignKnown, foreignUnknown, localUnknown] = await Promise.all([
    failure(foreign('task_claim', claim), /^"Unavailable task/),
    failure(foreign('task_claim', { id: randomUUID(), key: 'ghost' }), /^"Unavailable task/),
    failure(calls[0]('task_claim', { id: randomUUID(), key: 'ghost' }), /^"Unavailable task/)
  ])
  assert.equal(foreignKnown, foreignUnknown)
  assert.equal(localUnknown, foreignUnknown)
  // assert.rejects matches a RegExp against String(err); check the body itself.
  await assert.rejects(alice('task_done', done), (err: Error) => /^"Unavailable task/.test(err.message))
  await assert.rejects(alice('task_claim', claim), /Conflicting retry/)
  // Attribution freezes the display name at each transition; later renames leave it untouched.
  await alice('set_name', { name: 'Issuer' })
  assert.deepEqual((await calls[0]('task_list')).tasks[0].issuer, initial[0].issuer)
  const outcomes = await Promise.allSettled(calls.map(call => call('task_claim', claim)))
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1)
  const winner = outcomes.findIndex(r => r.status === 'fulfilled')
  const worker = calls[winner]
  const loser = calls[1 - winner]
  const working = await worker('task_claim', claim)
  assert.deepEqual(outcomes[winner], { status: 'fulfilled', value: working })
  assert.equal(working.status, 'working')
  const workingBoard = await alice('task_list')
  assert.deepEqual(workingBoard.counts, { open: 0, working: 1, done: 0, verified: 0 })
  const current = workingBoard.tasks[0]
  assert.equal(current.status, 'working')
  assert.equal(current.claimant.id, workers[winner].id)
  await worker('set_name', { name: 'Worker' })
  assert.deepEqual((await alice('task_list')).tasks[0].claimant, current.claimant)
  await assert.rejects(loser('task_claim', claim), /Unavailable task/)
  await assert.rejects(worker('task_claim', { ...claim, key: 'again' }), /Unavailable task/)
  await assert.rejects(alice('task_verify', verify), /Unavailable task/)
  for (const call of [alice, loser, foreign]) await assert.rejects(call('task_done', done), /Unavailable task/)
  for (const result of [' ', 'x'.repeat(4001), 'x\0y']) await assert.rejects(worker('task_done', { ...done, result }))
  const submitted = await worker('task_done', done)
  assert.equal(submitted.status, 'done')
  await assert.rejects(worker('task_done', { ...done, key: 'another' }), /Unavailable task/)
  for (const call of [worker, loser, foreign]) await assert.rejects(call('task_verify', verify), /Unavailable task/)
  const doneBoard = await alice('task_list')
  assert.deepEqual(doneBoard.counts, { open: 0, working: 0, done: 1, verified: 0 })
  assert.deepEqual(doneBoard.tasks, [{ ...current, status: 'done', done_at: submitted.at, result: done.result }])
  const doneHistory = await alice('task_list', { view: 'verified' })
  assert.deepEqual(doneHistory.tasks, [])
  assert.deepEqual(doneHistory.counts, doneBoard.counts)
  // The verifier snapshot is taken at verification, independently of the issuer snapshot.
  await alice('set_name', { name: 'Verifier' })
  const accepted = await alice('task_verify', verify)
  assert.equal(accepted.status, 'verified')
  assert.deepEqual((await alice('task_list')).counts, { open: 0, working: 0, done: 0, verified: 1 })
  for (const receipt of [open, working, submitted, accepted]) assert.deepEqual(Object.keys(receipt).sort(), ['at', 'id', 'status'])
  await assert.rejects(alice('task_verify', { ...verify, key: 'twice' }), /Unavailable task/)
  assert.deepEqual((await foreign('task_list', { view: 'verified' })).tasks, [])
  for (const server of servers) server.proc.kill('SIGKILL')
  await Promise.all(servers.map(s => s.exited))

  const restarted = await launch()
  const a = await connect(restarted.url, issuer.token!, clients)
  const w = await connect(restarted.url, workers[winner].token!, clients)
  assert.deepEqual(await a('task_publish', publish), open)
  assert.deepEqual(await w('task_claim', claim), working)
  assert.deepEqual(await w('task_done', done), submitted)
  assert.deepEqual(await a('task_verify', verify), accepted)
  await assert.rejects(a('task_publish', { ...publish, title: 'Changed' }), /Conflicting retry/)
  await assert.rejects(w('task_claim', { ...claim, id: randomUUID() }), /Conflicting retry/)
  await assert.rejects(w('task_done', { ...done, result: 'Changed' }), /Conflicting retry/)
  await assert.rejects(a('task_verify', { ...verify, id: randomUUID() }), /Conflicting retry/)
  const verifiedCounts = { open: 0, working: 0, done: 0, verified: 1 }
  assert.deepEqual(await a('task_list'), { tasks: [], next: null, counts: verifiedCounts })
  // Snapshots survive the restart: issuer name from publish, claimant from claim,
  // verifier from verify, with stable id and principal handles throughout.
  assert.deepEqual(await w('task_list', { view: 'verified' }), { tasks: [{ ...current, status: 'verified',
    result: done.result, done_at: submitted.at, issuer: initial[0].issuer,
    verifier: { id: issuer.id, principal: 'alice', display_name: 'Verifier' }, verified_at: accepted.at }],
    next: null, counts: verifiedCounts })
  assert.deepEqual((await a('inbox')).messages, [])
})

// The experimental v7 layout predates frozen per-transition names. A database
// stamped 7 without the current shape must be refused rather than adopted.
const experimentalV7 = `
  CREATE TABLE tasks(
    seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, project TEXT NOT NULL,
    title TEXT NOT NULL, description TEXT NOT NULL,
    issuer TEXT NOT NULL REFERENCES members(id), created_at INTEGER NOT NULL,
    claimant TEXT REFERENCES members(id), claimed_at INTEGER,
    result TEXT, done_at INTEGER,
    verifier TEXT REFERENCES members(id), verified_at INTEGER,
    CHECK((claimant IS NULL) = (claimed_at IS NULL)),
    CHECK((result IS NULL) = (done_at IS NULL)),
    CHECK((verifier IS NULL) = (verified_at IS NULL)),
    CHECK(result IS NULL OR claimant IS NOT NULL),
    CHECK(verifier IS NULL OR (verifier=issuer AND result IS NOT NULL))
  ) STRICT;
  CREATE INDEX active_tasks ON tasks(project,seq) WHERE verified_at IS NULL;
  CREATE INDEX verified_tasks ON tasks(project,seq) WHERE verified_at IS NOT NULL;
  CREATE TABLE task_operations(
    project TEXT NOT NULL, actor TEXT NOT NULL REFERENCES members(id), retry_key TEXT NOT NULL,
    task_id TEXT NOT NULL REFERENCES tasks(id),
    status TEXT NOT NULL CHECK(status IN ('open','working','done','verified')), at INTEGER NOT NULL,
    PRIMARY KEY(project,actor,retry_key), UNIQUE(task_id,status)
  ) STRICT;
  PRAGMA user_version=7`

function damaged(name: string, damage: (db: DatabaseSync) => void) {
  const path = `${tmpdir()}/v7-${name}.sqlite`
  registry(path).close()
  const db = new DatabaseSync(path)
  damage(db)
  db.close()
  return path
}

test('registry refuses an incompatible v7 database; the service exits before listening', async t => {
  const dropped = damaged('dropped', db => db.exec('DROP TABLE task_operations'))
  const stale = damaged('stale', db => db.exec(`${removeTasks} ${experimentalV7}`))
  for (const path of [dropped, stale]) {
    const db = new DatabaseSync(path)
    assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 7)
    db.close()
    assert.throws(() => registry(path), /AgentBus|schema|v7|database|incompatible/i)
  }
  // The launcher races the startup line against an early exit, so a refused
  // database fails fast with the exit code instead of hanging on stdout.
  const launch = serviceLauncher(t, dropped, true)
  await assert.rejects(launch(), (err: Error & { code: number | null }) =>
    typeof err.code === 'number' && err.code !== 0 && /exited before startup/.test(err.message))
})

test('v6 upgrade, board paging, failed receipt rollback and immutable member roles', t => {
  const path = `${tmpdir()}/v6.sqlite`
  const first = registry(path)
  const a = first.provision(['add', 'demo', 'alice', 'agent'])
  const b = first.provision(['add', 'demo', 'bob', 'agent'])
  const request = first.mailbox(a.token!).send({ to: String(b.id), key: 'one', body: 'Ready?' })
  first.close()
  const db = new DatabaseSync(path)
  t.after(() => db.close())
  db.exec(`${removeTasks} PRAGMA user_version=6`)
  const store = registry(path, () => 0)
  t.after(() => store.close())
  assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 7)
  assert.equal(store.mailbox(b.token!).list('inbox', {}).messages[0].id, request.id)
  const alice = store.board(a.token!), bob = store.board(b.token!)
  const input = { title: 'Same title', description: 'Same details', key: 'one' }
  db.exec(`CREATE TRIGGER fail_receipt BEFORE INSERT ON task_operations BEGIN SELECT RAISE(ABORT,'failed'); END`)
  assert.throws(() => alice.publish(input), /failed/)
  const empty = { tasks: [], next: null, counts: { open: 0, working: 0, done: 0, verified: 0 } }
  assert.deepEqual(bob.list({}), empty)
  db.exec('DROP TRIGGER fail_receipt')
  const { id } = alice.publish(input)
  const second = alice.publish({ ...input, key: 'two' })
  const page = bob.list({ limit: 1 })
  assert.equal(page.next, `task:${id}`)
  assert.equal(page.tasks.length, 1)
  assert.deepEqual(page.counts, { open: 2, working: 0, done: 0, verified: 0 })
  const claim = bob.claim({ id, key: 'claim' })
  store.provision(['revoke', 'demo', 'bob'])
  assert.throws(() => bob.claim({ id, key: 'claim' }), /Inactive/)
  assert.throws(() => bob.list({}), /Inactive/)
  assert.equal(alice.list({}).tasks[0].claimant?.principal, 'bob')
  const fresh = store.provision(['rebind', 'demo', 'bob'])
  const worker = store.board(fresh.token!)
  assert.deepEqual(worker.claim({ id, key: 'claim' }), claim)
  worker.done({ id, key: 'done', result: 'ready' })
  // Attribution freezes the display name at each transition. Handles stay stable
  // through rebinds, and later renames never rewrite what history shows.
  store.name(a.token!, 'Alice Later')
  alice.verify({ id, key: 'verify' })
  store.name(fresh.token!, 'New Name')
  const history = alice.list({ view: 'verified' })
  assert.equal(history.tasks[0].status, 'verified')
  assert.deepEqual(history.counts, { open: 1, working: 0, done: 0, verified: 1 })
  assert.deepEqual(history.tasks[0].issuer, { id: a.id, principal: 'alice', display_name: 'alice' })
  assert.deepEqual(history.tasks[0].claimant, { id: b.id, principal: 'bob', display_name: 'bob' })
  assert.deepEqual(history.tasks[0].verifier, { id: a.id, principal: 'alice', display_name: 'Alice Later' })
  const next = worker.list({ after: page.next!, limit: 1 })
  assert.equal(next.next, null)
  assert.equal(next.tasks[0].id, second.id)
  assert.equal(alice.claim({ id: second.id, key: 'self' }).status, 'working')
  // Counts cover the whole project on every page and both views, and the opaque
  // cursor still resolves in a view where the task it names is not present.
  for (let n = 0; n < 12; n++) alice.publish({ ...input, key: `fill-${n}` })
  const totals = { open: 12, working: 1, done: 0, verified: 1 }
  const head = alice.list({})
  assert.equal(head.tasks.length, 10)
  assert.match(head.next!, /^task:[0-9a-f-]{36}$/)
  assert.deepEqual(head.counts, totals)
  const tail = alice.list({ after: head.next! })
  assert.deepEqual([tail.tasks.length, tail.next], [3, null])
  assert.deepEqual(tail.counts, totals)
  const archived = alice.list({ view: 'verified', after: head.next! })
  assert.deepEqual([archived.tasks.length, archived.next], [0, null])
  assert.deepEqual(archived.counts, totals)
})

test('v1 upgrade preserves IDs and credentials; session pairing is exclusive', () => {
  const path = `${tmpdir()}/v1.sqlite`
  const old = new DatabaseSync(path)
  const id = randomUUID()
  const token = randomUUID()
  old.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,project TEXT NOT NULL,principal TEXT NOT NULL,
    kind TEXT NOT NULL,token_hash TEXT UNIQUE,generation INTEGER NOT NULL,lease_until INTEGER,
    UNIQUE(project,principal)) STRICT; PRAGMA user_version=1`)
  old.prepare("INSERT INTO members VALUES(?,'demo','old','agent',?,3,NULL)")
    .run(id, createHash('sha256').update(token).digest('hex'))
  old.close()
  const upgraded = registry(path)
  try {
    assert.equal(upgraded.renew(token, true)?.id, id)
    assert.equal(upgraded.renew(token, false)?.display_name, 'old')
    upgraded.administer(['observe', 'demo', 'old', 'ses_a'])
    upgraded.administer(['add', 'demo', 'new', 'agent'])
    assert.throws(() => upgraded.administer(['observe', 'demo', 'new', 'ses_a']))
    assert.throws(() => upgraded.administer(['observe', 'demo', 'old', 'ses_b']))
    upgraded.name(token, 'Nova')
  } finally {
    upgraded.close()
  }
  const reopened = registry(path)
  try {
    assert.equal(reopened.renew(token, true)?.display_name, 'Nova')
  } finally {
    reopened.close()
  }
})

test('restart preserves identity, stable roster pages and revocations', () => {
  const path = `${tmpdir()}/restart.sqlite`
  const first = registry(path)
  const add = (name: string) => first.provision(['add', 'demo', name, 'agent'])
  const a = add('alice')
  assert.throws(() => add('alice'))
  assert.throws(() => add(' '))
  assert.throws(() => first.administer(['add', 'demo', 'bob', 'admin']))
  const old = add('old')
  first.administer(['revoke', 'demo', 'old'])
  for (let i = 0; i < 50; i++) add(`participant${i}`)
  first.close()
  const next = registry(path)
  try {
    assert.equal(next.authorized(old.token!), false)
    assert.equal(next.renew(a.token!, true)?.id, a.id)
    const page = next.discover(a.token!)!
    assert.equal(page.members.length, 50)
    const last = next.discover(a.token!, String(page.next))!
    assert.equal(last.next, null)
    assert.equal(last.members.length, 1)
    assert.equal(new Set([...page.members, ...last.members].map(m => m.id)).size, 51)
  } finally {
    next.close()
  }
})
