import { Plugin } from '@opencode/plugin'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 0C: one participant per temporary directory. Never load globally.
export default Plugin.define({
  id: 'agentbus-observer',
  setup(ctx) {
    const { directory, workspaceID } = ctx.location
    if (workspaceID || !/^\/tmp\/opencode\/agentbus-observer\.[a-zA-Z0-9]+\/B$/.test(directory)) return
    const controller = new AbortController()
    const { signal } = controller
    const path = join(directory, 'observations.jsonl')
    const record = (type: string, fields: object = {}) => {
      if (!signal.aborted) appendFileSync(path, JSON.stringify({ at: Date.now(), type, ...fields }) + '\n', { mode: 0o600 })
    }
    const health = async (sessionID: string) => {
      const [servers, watches] = await Promise.allSettled([
        ctx.mcp.list({ location: { directory } }),
        ctx.experimental.automation.list({ sessionID })
      ])
      const connection = servers.status === 'fulfilled' && servers.value.location.directory === directory
        ? servers.value.data.find(s => s.name === 'agentbus')?.status.status ?? 'absent'
        : 'unknown'
      const matches = watches.status === 'fulfilled' ? watches.value.filter(w =>
        w.directory === directory && w.sessionID === sessionID && w.trigger.type === 'event' &&
        w.trigger.server === 'agentbus' && w.trigger.event === 'attention.ready') : undefined
      const watch = !matches ? 'unknown' : matches.length > 1 ? 'multiple' : matches[0]?.status ?? 'absent'
      record('health', { connection, watch, runs: matches?.length === 1 ? matches[0].runCount : undefined })
    }
    const observe = async () => {
      let session: string | undefined
      const stream = ctx.event.subscribe({ signal, types: [
        'session.created', 'session.archived', 'session.deleted', 'session.moved',
        'session.execution.started', 'session.execution.succeeded',
        'session.execution.failed', 'session.execution.interrupted',
        'session.usage.updated', 'mcp.status.changed'
      ] })
      record('loaded')
      for await (const e of stream) {
        if (signal.aborted) break
        if (e.type === 'session.created') {
          if (session || e.data.parentID || e.data.location.directory !== directory || e.data.location.workspaceID) continue
          session = e.data.sessionID
          record(e.type)
          await health(session)
          continue
        }
        if (!session) continue
        if (e.type === 'mcp.status.changed') {
          if (e.location?.directory === directory && !e.location.workspaceID && e.data.server === 'agentbus') {
            await health(session)
          }
          continue
        }
        if (e.data.sessionID !== session) continue
        if (e.type === 'session.archived' || e.type === 'session.deleted' || e.type === 'session.moved') {
          record(e.type)
          break
        }
        if (e.type === 'session.usage.updated') {
          const { input, output, reasoning, cache } = e.data.tokens
          record(e.type, { input, output, reasoning, read: cache.read, write: cache.write, cost: e.data.cost })
          continue
        }
        record(e.type)
        if (e.type !== 'session.execution.started') await health(session)
      }
    }
    void observe().catch(() => {
      // Discard exception details: the host can include private client data.
      if (!signal.aborted) console.warn('AgentBus observer stopped early')
    }).finally(() => controller.abort())
    return () => controller.abort()
  }
})
