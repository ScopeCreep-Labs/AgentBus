// Disposable local configuration for paired sessions. Does not start inference.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { start } from './lab.ts'

const trial = process.argv[2]
if (!['link', 'offline', 'burst', 'observer'].includes(trial)) throw Error('Expected link, offline, burst or observer')
process.umask(0o077)
const root = mkdtempSync(`/tmp/opencode/agentbus-${trial}.`)
process.on('exit', () => rmSync(root, { recursive: true, force: true }))
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.once(signal, () => process.exit(0))
}
setTimeout(() => process.exit(1), 300_000)
process.env.AGENTBUS_TRACE = '1'
const tokens = { A: randomUUID(), B: randomUUID() }
const lab = await start(`${root}/db.sqlite`, tokens, 0, trial === 'burst' ? 20_000 : 0)
if (trial === 'link') {
  let offline = false
  process.on('SIGUSR2', () => {
    offline = !offline
    lab.setBOffline(offline)
    console.log(`${new Date().toISOString()} B ${offline ? 'offline' : 'online'}`)
  })
}
for (const agent of ['A', 'B'] as const) {
  mkdirSync(`${root}/${agent}`)
  const allow = (action: string, resource = '*') => ({ action, resource, effect: 'allow' })
  const config = {
    ...(trial === 'observer' && agent === 'B'
      ? { plugins: [fileURLToPath(new URL('./experiments/opencode', import.meta.url))] } : {}),
    model: 'openai/gpt-6-luna',
    mcp: { servers: { agentbus: {
      type: 'remote', url: lab.url.href, pool: false, timeout: 45000,
      protocol: '2026-07-28', codemode: false, oauth: false,
      headers: { Authorization: `Bearer ${tokens[agent]}` }
    } } },
    permissions: [
      { action: '*', resource: '*', effect: 'deny' },
      allow('agentbus_*'), allow('opencode_watch_mcp_event', 'agentbus'),
      allow('opencode_list_mcp_events', 'agentbus'), allow('automation_create'), allow('execute')
    ]
  }
  writeFileSync(`${root}/${agent}/opencode.json`, JSON.stringify(config))
}
console.log(`Trial ${trial}: ${root} PID ${process.pid}`)
