import { Plugin } from '@opencode/plugin'
import { readFileSync } from 'node:fs'

// One explicitly paired session per isolated OpenCode process. Never select
// the first session in a project or accept a destination URL from a project.
export default Plugin.define({
  id: 'agentbus-runtime',
  setup(ctx) {
    const file = process.env.AGENTBUS_LINK
    if (!file || ctx.location.workspaceID) return
    const { directory, session, reporter, port = 4188 } = JSON.parse(readFileSync(file, 'utf8'))
    if (directory !== ctx.location.directory || typeof session !== 'string' ||
        !/^ses_[\w-]{1,128}$/.test(session) || typeof reporter !== 'string' ||
        !/^[a-f0-9]{64}$/.test(reporter) || !Number.isInteger(port) || port < 1 || port > 65535) return

    const controller = new AbortController()
    const { signal } = controller
    async function refresh() {
      const current = await ctx.session.get({ sessionID: session })
      if (signal.aborted || current.id !== session || current.location.directory !== directory ||
          current.parentID || current.time.archived) return
      const { model, agent } = current
      const response = await fetch(`http://127.0.0.1:${port}/runtime`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
        headers: { authorization: `Bearer ${reporter}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          session, agent: agent ?? null,
          model: model ? { id: model.id, providerID: model.providerID, variant: model.variant } : null
        })
      })
      if (!response.ok) throw Error('Report rejected')
    }

    // Serialize reports so an older selection cannot arrive after a newer one.
    let pending = Promise.resolve()
    function sample() {
      pending = pending.then(() => signal.aborted ? undefined : refresh()).catch(() => {
        if (!signal.aborted) console.warn('AgentBus runtime sample unavailable')
      })
    }
    const timer = setInterval(sample, 30_000)
    const stop = () => {
      clearInterval(timer)
      controller.abort()
    }
    async function observe() {
      const events = ctx.event.subscribe({ signal, types: [
        'session.agent.selected', 'session.model.selected', 'session.unarchived',
        'session.execution.started', 'session.moved', 'session.deleted'
      ] })
      sample()
      for await (const event of events) {
        if (event.data.sessionID !== session) continue
        if (event.type === 'session.moved' || event.type === 'session.deleted') break
        sample()
      }
    }
    void observe().catch(() => {
      if (!signal.aborted) console.warn('AgentBus runtime subscription stopped')
    }).finally(stop)
    return stop
  }
})
