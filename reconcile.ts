import type { Client } from '@modelcontextprotocol/client'
import { setTimeout as delay } from 'node:timers/promises'
import * as z from 'zod/v4'

const response = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('skip') }),
  z.strictObject({ status: z.literal('wait'), retry_ms: z.int().min(1).max(5000) }),
  z.strictObject({ status: z.literal('ready'), batch: z.uuid(), requests: z.array(z.uuid()).min(1).max(3) })
])

// Call once from a supervisor that owns the failed worker. Local watch consent
// belongs to the host; MCP can only enforce the member, grant and project gates.
export async function reconcileStartup(client: Client, options: {
  unexpectedExit: boolean
  grant: string
  batch: string
  authorized: () => Promise<boolean>
  dispatch: (requests: string[]) => Promise<void>
}) {
  if (options.unexpectedExit !== true) return 'skip'
  const { grant, batch } = options
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await options.authorized() !== true) return 'skip'
    const result = await client.callTool({ name: 'attention_recover', arguments: { grant, batch } })
    const item = result.content[0]
    if (result.isError || item?.type !== 'text') throw Error('Startup recovery unavailable')
    const data = response.parse(JSON.parse(item.text))
    if (data.status === 'skip') return 'skip'
    if (data.status === 'wait') {
      if (attempt === 0) await delay(data.retry_ms)
      continue
    }
    if (data.batch !== batch || new Set(data.requests).size !== data.requests.length)
      throw Error('Unexpected recovery batch')
    if (await options.authorized() !== true) return 'skip'
    await options.dispatch(data.requests)
    return 'dispatched'
  }
  return 'skip'
}
