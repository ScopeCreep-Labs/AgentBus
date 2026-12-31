// Controller for one approved trial. No provider credentials or inference here.
import { createServer, request } from 'node:http'
import { fork } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import { registry } from '../../registry.ts'
import { serve } from '../../service.ts'

const dry = process.argv[2] === '--dry'
const restart = process.argv[3] === 'restart'
const burst = process.argv[3] === 'burst'
const duplex = process.argv[3] === 'duplex'
if (!dry && process.argv[2] !== '--live') throw Error('Use --dry or --live')
process.umask(0o077)
const root = mkdtempSync('/tmp/opencode/live-link-')
process.env.TMPDIR = root
process.on('exit', () => rmSync(root, { recursive: true, force: true }))
let browser, service, store, reader, proxy, closing = false, offline = false, cut = false
const log = (event, data = {}) => console.log(JSON.stringify({ utc: new Date(), ms: Math.round(performance.now()), event, ...data }))
async function launch(port = '0') {
  const child = fork(new URL('restart-peer.mjs', import.meta.url), [], {
    cwd: root, env: { HOME: root, TMPDIR: root, DATABASE: `${root}/bus.sqlite`, PORT: port, EVENTS: '1' }
  })
  const exit = once(child, 'exit')
  const [{ url }] = await Promise.race([once(child, 'message'), exit.then(() => { throw Error('startup') })])
  log('service listening', { pid: child.pid, port: new URL(url).port })
  return { url: new URL(url), async close() {
    if (child.connected) child.send('stop')
    await exit
  }, async crash() {
    child.kill('SIGKILL')
    const [, signal] = await exit
    if (signal !== 'SIGKILL') throw Error('crash failed')
  } }
}

let crashing = false
async function replace() {
  const prior = service.url
  service = await launch(prior.port)
  if (service.url.href !== prior.href) throw Error('address changed')
  record('restarted')
  offline = false
  writeFileSync(`${root}/restarted`, String(Date.now()))
}
async function interrupt() {
  crashing = true
  offline = true
  record('delivery withheld')
  // Allow the independent sender's HTTP response to drain.
  await delay(250)
  await service.crash()
  proxy.closeAllConnections()
  record('crashed')
  writeFileSync(`${root}/crashed`, 'SIGKILL')
  if (dry) await replace()
}
function snapshot() {
  return {
    mail: reader.prepare(`SELECT m.seq,s.principal sender,d.principal recipient,m.kind,m.created_at,
      r.read_at,r.acknowledged_at,m.body,m.id,m.retry_key FROM messages m
      JOIN members s ON m.sender=s.id JOIN members d ON m.recipient=d.id
      JOIN receipts r ON m.id=r.message_id ORDER BY m.seq`).all(),
    batches: reader.prepare('SELECT opened,deadline,replayed,state FROM batches').all(),
    grant: reader.prepare('SELECT remaining,expires,stream IS NOT NULL AS bound FROM grants').get()
  }
}
function record(event) {
  const { mail, ...state } = snapshot()
  const [sent, reply] = mail
  const exact = !!reply && sent.sender === 'Atlas' && sent.kind === 'request' && sent.recipient === 'Nova'
    && reply.sender === 'Nova' && reply.recipient === 'Atlas' && reply.kind === 'info'
    && reply.body === `received ${sent.body}` && reply.retry_key === sent.id
  log(event, { ...state, exact, mail: mail.map(({ body, id, retry_key, ...fields }) => fields) })
}
async function close(code) {
  if (closing) return
  closing = true
  setTimeout(() => process.exit(1), 4000).unref()
  try {
    if (reader) record('end')
    proxy?.closeAllConnections()
    proxy?.close()
    await browser?.close()
    await service?.close()
    reader?.close()
    store?.close()
  } finally { process.exit(code) }
}
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(sig, () => close(0))
setTimeout(() => close(1), 300_000)
try {
  const db = `${root}/bus.sqlite`
  store = registry(db)
  reader = new DatabaseSync(db, { readOnly: true })
  const add = (name, kind = 'agent') => store.provision(['add', 'live', name, kind])
  const viewer = add('observer', 'human')
  store.administer(['control', 'live', 'observer', 'on'])
  service = restart ? await launch() : await serve(store, 0, true)
  browser = await chromium.launch({ headless: dry, executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome' })
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  await page.goto(service.url.origin)
  await page.getByLabel('Member token').fill(viewer.token)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'All messages' }).click()
  await page.getByRole('heading', { name: 'All messages' }).waitFor()
  await page.locator('#count').click()
  await page.bringToFront()
  log('observer ready')
  const atlas = add('Atlas'), nova = add('Nova')
  store.administer(['attention', 'live', 'Nova', 'enable'])
  if (duplex) store.administer(['attention', 'live', 'Atlas', 'enable'])
  proxy = createServer((req, res) => {
    if (req.url !== '/mcp' || req.headers.authorization !== `Bearer ${nova.token}`) {
      res.writeHead(403).end()
      return
    }
    if (offline) {
      log('receiver transport rejected')
      res.destroy()
      return
    }
    const upstream = request(service.url, { method: req.method, headers: { ...req.headers, host: service.url.host } }, response => {
      if (response.headers['content-type']?.includes('text/event-stream')) log('receiver stream response')
      res.writeHead(response.statusCode, response.headers)
      res.flushHeaders()
      response.on('error', () => res.destroy())
      if ((!restart && !burst) || crashing) return response.pipe(res)
      // Gate the first bytes after admission, before any event reaches Nova.
      response.on('data', chunk => {
        if (offline) return
        if (!crashing && snapshot().batches.length) {
          if (burst) {
            crashing = true
            record('burst delivery withheld')
            res.destroy()
            return
          }
          response.pause()
          void interrupt().catch(() => close(1))
        } else res.write(chunk)
      })
      response.on('end', () => res.end())
    })
    upstream.on('error', () => res.destroy())
    res.on('close', () => upstream.destroy())
    res.on('finish', () => {
      if (closing || offline || existsSync(`${root}/ack`)) return
      if (snapshot().mail[0]?.acknowledged_at) {
        record('ack')
        writeFileSync(`${root}/ack`, 'ack')
      }
    })
    req.on('error', () => upstream.destroy()).pipe(upstream)
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  const url = `http://127.0.0.1:${proxy.address().port}/mcp`
  for (const [name, member, endpoint] of [['Atlas', atlas, service.url.href], ['Nova', nova, url]]) {
    const allow = action => ({ action, resource: '*', effect: 'allow' })
    const permissions = [{ action: '*', resource: '*', effect: 'deny' }, allow('agentbus_register'), allow('agentbus_send')]
    if (name === 'Atlas' && process.argv[3] === 'silent') permissions.push(allow('agentbus_broadcast'))
    if (name === 'Nova' || duplex) permissions.push(...['agentbus_attention', 'agentbus_inbox', 'agentbus_ack',
      'automation_create', 'opencode_list_mcp_events', 'opencode_watch_mcp_event', 'execute'].map(allow))
    mkdirSync(`${root}/${name}`)
    writeFileSync(`${root}/${name}/opencode.json`, JSON.stringify({
      model: 'openai/gpt-6-luna', permissions, mcp: { servers: { agentbus: {
        type: 'remote', url: endpoint, protocol: '2026-07-28', pool: false, codemode: false,
        oauth: false, timeout: 20000, headers: { Authorization: `Bearer ${member.token}` }
      } } }
    }))
  }
  if (dry) {
    const { Client, StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client')
    const { EventsClientExtension } = await import('@modelcontextprotocol/client/ext/events')
    const events = new EventsClientExtension()
    const client = new Client({ name: 'probe', version: '1' }, {
      versionNegotiation: { mode: 'auto' }, extensions: [events]
    })
    await client.connect(new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { authorization: `Bearer ${nova.token}` } }
    }))
    if ((await client.callTool({ name: 'register', arguments: {} })).isError) throw Error('probe failed')
    if (restart) {
      const { grant } = store.mailbox(nova.token).attention()
      const stream = await events.subscribe({ name: 'attention.ready', arguments: { grant: grant.id }, delivery: 'push' })
      const next = stream[Symbol.asyncIterator]().next()
      store.mailbox(atlas.token).send({ to: nova.id, kind: 'request', key: 'probe', body: 'probe' })
      const { value } = await next
      const batch = reader.prepare('SELECT id,replayed FROM batches').get()
      if (!batch.replayed || batch.id !== value.eventId) throw Error('expected replay')
      record('probe replay')
      await stream.cancel()
    }
    await client.close()
    await close(0)
  }
  process.on('SIGUSR2', () => {
    if (process.argv[3] === 'paused-crash') {
      store.mailbox(viewer.token).pause(true, 0, 'Authorized restart control')
      log('project paused')
      writeFileSync(`${root}/paused`, 'paused')
      return
    }
    if (restart) {
      if (offline && existsSync(`${root}/crashed`)) void replace().catch(() => close(1))
      return
    }
    if (!cut) {
      if (!snapshot().grant.bound || snapshot().mail.length) return record('cut refused')
      offline = cut = true
      proxy.closeAllConnections()
      record('offline')
    } else if (offline) {
      record('restored')
      offline = false
    }
  })
  log('ready', { root, pid: process.pid, recipient: nova.id, sender: atlas.id, nonce: randomUUID() })
} catch (e) {
  log('setup failure', { type: e.name, line: e.stack?.split('\n').find(s => s.includes('live-link.mjs')) })
  await close(1)
}
