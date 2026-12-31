import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import * as z from 'zod/v4'
import type { registry } from './registry.ts'
import { broadcast, direct, membership, MessageError } from './messages.ts'
import { TaskError, taskList } from './tasks.ts'

const actions = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('activity'), all: z.boolean(), before: z.string().min(1).max(100).optional() }),
  z.strictObject({ action: z.literal('send'), message: z.union([direct, broadcast]) }),
  z.strictObject({ action: z.literal('channel'), change: membership }),
  z.strictObject({ action: z.literal('publication'), paused: z.boolean(), revision: z.int().nonnegative(),
    reason: z.string().trim().min(1).max(200) }),
  // Only expose the MCP list operation; board reads never fetch message activity.
  taskList.extend({ action: z.literal('board') })
])

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']]
])

export function web(store: ReturnType<typeof registry>, req: IncomingMessage, res: ServerResponse, events: boolean, token?: string) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'")
  const asset = assets.get(req.url ?? '')
  if (asset && req.method === 'GET') {
    try {
      const bytes = readFileSync(new URL(`./web/${asset[0]}`, import.meta.url))
      res.writeHead(200, { 'Content-Type': `${asset[1]}; charset=utf-8` }).end(bytes)
    } catch {
      res.writeHead(503).end('Run npm run web:build first.')
    }
    return
  }
  if (req.url !== '/api' || req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {
    res.writeHead(403).end()
    return
  }
  res.setHeader('Content-Type', 'application/json')
  const fail = (status: number, error: string) => res.writeHead(status).end(JSON.stringify({ error }))
  if (!token) return fail(401, 'Supply a human member token.')
  let size = 0
  const chunks: Buffer[] = []
  req.on('data', (chunk: Buffer) => {
    size += chunk.length
    if (size <= 65536) chunks.push(chunk)
  })
  req.on('end', () => {
    if (size > 65536) return fail(413, 'Request too large.')
    try {
      if (!store.isHuman(token)) return fail(401, 'Use an active human member token.')
      const input = actions.parse(JSON.parse(Buffer.concat(chunks).toString()))
      const mail = store.mailbox(token)
      let result
      switch (input.action) {
        case 'activity': result = { ...mail.activity(input.all, input.before), events }; break
        case 'channel': result = mail.subscribe(input.change); break
        case 'send': result = mail.send(input.message); break
        case 'publication': result = mail.pause(input.paused, input.revision, input.reason); break
        case 'board': result = store.board(token).list(input); break
      }
      res.end(JSON.stringify(result))
    } catch (error) {
      if (error instanceof MessageError || error instanceof TaskError) return fail(409, error.message)
      if (error instanceof z.ZodError || error instanceof SyntaxError) return fail(400, 'Check the submitted fields.')
      fail(503, 'Service unavailable. Try again.')
    }
  })
}
