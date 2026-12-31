import { createServer } from 'node:http'
import type { Socket } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { EventsExtension } from '@modelcontextprotocol/server/ext/events'
import { toNodeHandler } from '@modelcontextprotocol/node'
import * as z from 'zod/v4'

type Agent = 'A' | 'B'
const empty = z.strictObject({})
const message = z.strictObject({
  to: z.enum(['A', 'B']),
  kind: z.enum(['request', 'info', 'broadcast']),
  body: z.string().min(1).max(1024),
  key: z.string().min(1).max(128)
})
const result = (value: unknown, isError = false) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }], isError
})

function endpoint(db: DatabaseSync, me: Agent, barrierMs: number) {
  // Each authenticated principal has a separate extension and cursor space.
  const events = new EventsExtension({ checkIntervalMs: 100 })
  const pending = db.prepare(`SELECT id, sender, kind, body FROM messages
    WHERE recipient=? AND ack=0 ORDER BY id`)
  // Only the oldest outstanding eligible request can signal. A receiver
  // drains the whole inbox and acknowledges that batch marker last.
  const wake = db.prepare(`SELECT id, created FROM messages
    WHERE recipient=? AND attention=1 AND ack=0 ORDER BY id LIMIT 1`)
  events.registerEvent('attention.ready', {
    description: 'Read pending test requests with inbox.',
    inputSchema: empty,
    payloadSchema: z.object({ batch: z.string() }),
    delivery: { poll: false },
    check: (_ctx, _args, cursor) => {
      // Start just before the oldest pending request, including offline work.
      if (cursor === null) {
        const row = db.prepare(`SELECT coalesce(min(id)-1,0) AS id FROM messages
          WHERE recipient=? AND attention=1 AND ack=0`).get(me)!
        return { events: [], cursor: String(row.id) }
      }
      if (!/^(0|[1-9]\d*)$/.test(cursor) || !Number.isSafeInteger(Number(cursor))) {
        throw new Error('Invalid cursor')
      }
      const row = wake.get(me)
      if (!row || Number(row.id) <= Number(cursor)) return { events: [], cursor }
      const batch = String(row.id)
      return { events: [{ eventId: batch, timestamp: String(row.created), data: { batch } }], cursor: batch }
    }
  })

  return toNodeHandler(createMcpHandler(() => {
    const server = new McpServer({ name: 'agentbus', version: '0.1.0' }, { extensions: [events] })
    if (me === 'B' && barrierMs > 0) {
      server.registerTool('barrier', { description: 'Hold a busy trial open, then return a completion marker.',
        inputSchema: empty }, async (_, ctx) => {
        const started = new Date().toISOString()
        if (process.env.AGENTBUS_TRACE === '1') console.log(`${started} B barrier/open`)
        await delay(barrierMs, undefined, { signal: ctx.mcpReq.signal })
        const released = new Date().toISOString()
        if (process.env.AGENTBUS_TRACE === '1') console.log(`${released} B barrier/released`)
        return result({ started, released, marker: 'finished' })
      })
    }
    server.registerTool('register', { description: 'Return the identity assigned to this connection.', inputSchema: empty },
      () => result({ agent: me }))
    server.registerTool('inbox', { description: 'Read unacknowledged messages.', inputSchema: empty },
      () => result(pending.all(me)))
    server.registerTool('send', { description: 'Send to the other participant. Only requests signal attention.',
      inputSchema: message }, ({ to, kind, body, key }) => {
      if (to === me) return result('Self delivery disabled', true)
      // One insert commits both the message and its wake eligibility. The
      // hard cap counts all eligible requests per recipient in this trial.
      db.prepare(`INSERT INTO messages(sender,recipient,kind,body,key,created,attention)
        SELECT ?,?,?,?,?,?, ?='request' AND
          (SELECT count(*) FROM messages WHERE recipient=? AND attention=1)<3
        ON CONFLICT(sender,key) DO NOTHING`).run(me, to, kind, body, key, new Date().toISOString(), kind, to)
      const saved = db.prepare('SELECT * FROM messages WHERE sender=? AND key=?').get(me, key)!
      if (saved.body !== body || saved.kind !== kind || saved.recipient !== to) {
        return result('Conflicting retry', true)
      }
      return result({ id: saved.id, eligible: Boolean(saved.attention) })
    })
    server.registerTool('ack', { description: 'Acknowledge one of my messages.',
      inputSchema: z.strictObject({ id: z.int().positive() }) }, ({ id }) => {
      const row = db.prepare('UPDATE messages SET ack=1 WHERE id=? AND recipient=? RETURNING id').get(id, me)
      return row ? result(row) : result('Unknown message', true)
    })
    return server
  }))
}

export async function start(path: string, tokens: Record<Agent, string>, port = 0, barrierMs = 0) {
  if (tokens.A === tokens.B || ![tokens.A, tokens.B].every(t => /^[\w-]{32,128}$/.test(t))) {
    throw new Error('Set distinct AGENTBUS_A and AGENTBUS_B tokens (32–128 URL-safe characters)')
  }
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE IF NOT EXISTS messages(
    id INTEGER PRIMARY KEY, sender TEXT NOT NULL, recipient TEXT NOT NULL,
    kind TEXT NOT NULL, body TEXT NOT NULL, key TEXT NOT NULL, created TEXT NOT NULL,
    attention INTEGER NOT NULL, ack INTEGER NOT NULL DEFAULT 0, UNIQUE(sender,key)) STRICT`)
  const routes = new Map([['Bearer ' + tokens.A, endpoint(db, 'A', 0)], ['Bearer ' + tokens.B, endpoint(db, 'B', barrierMs)]])
  const bConnections = new Set<Socket>()
  let disconnected = false
  const http = createServer((req, res) => {
    if (req.headers.origin || req.headers.host !== `127.0.0.1:${req.socket.localPort}` || req.url !== '/mcp') {
      res.writeHead(403).end()
      return
    }
    const handle = routes.get(req.headers.authorization ?? '')
    if (!handle) {
      res.writeHead(401).end()
      return
    }
    const agent = handle === routes.get(`Bearer ${tokens.A}`) ? 'A' : 'B'
    if (agent === 'B') {
      const socket = req.socket
      if (disconnected) {
        socket.destroy()
        return
      }
      if (!bConnections.has(socket)) {
        bConnections.add(socket)
        socket.once('close', () => bConnections.delete(socket))
      }
    }
    const method = req.headers['mcp-method']
    if (process.env.AGENTBUS_TRACE === '1' && typeof method === 'string' &&
        ['server/discover', 'tools/list', 'events/list', 'events/stream'].includes(method)) {
      const revision = req.headers['mcp-protocol-version'] === '2026-07-28' ? '2026-07-28' : 'other'
      console.log(`${new Date().toISOString()} ${agent} ${method} ${revision}`)
    }
    void handle(req, res).catch(() => res.destroy())
  })
  http.listen(port, '127.0.0.1')
  await once(http, 'listening')
  const address = http.address()
  if (!address || typeof address === 'string') throw new Error('Missing port')
  return {
    url: new URL(`http://127.0.0.1:${address.port}/mcp`),
    // Local harness control only. Never expose fault injection as an MCP tool.
    setBOffline(offline: boolean) {
      disconnected = offline
      if (offline) for (const socket of bConnections) socket.destroy()
    },
    async close() {
      const closed = once(http, 'close')
      http.close()
      http.closeAllConnections()
      await closed
      db.close()
    }
  }
}

if (import.meta.main) {
  process.umask(0o077)
  const lab = await start(process.env.AGENTBUS_DB ?? 'trial.sqlite', {
    A: process.env.AGENTBUS_A ?? '', B: process.env.AGENTBUS_B ?? ''
  }, Number(process.env.AGENTBUS_PORT ?? 4187), process.env.AGENTBUS_BUSY === '1' ? 20_000 : 0)
  console.log(`AgentBus lab: ${lab.url}`)
  const stop = () => void lab.close()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
