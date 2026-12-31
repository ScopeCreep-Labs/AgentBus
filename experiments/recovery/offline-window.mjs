// Read-only checks for the live deliberate-disconnect protocol. No client calls.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'

const [root, phase] = process.argv.slice(2)
assert.match(root, /^\/tmp\/opencode\/live-link-[a-zA-Z0-9]+$/)
assert.ok(['pending', 'paused', 'resumed', 'quiet'].includes(phase))
const db = new DatabaseSync(`${root}/bus.sqlite`, { readOnly: true })
function check(complete) {
  db.exec('BEGIN')
  try {
    const mail = db.prepare(`SELECT m.id, m.retry_key, m.kind, m.body, m.created_at,
      s.principal sender, d.principal recipient, r.read_at, r.acknowledged_at
      FROM messages m JOIN receipts r ON r.message_id=m.id
      JOIN members s ON s.id=m.sender JOIN members d ON d.id=r.recipient ORDER BY m.seq`).all()
    const batches = db.prepare('SELECT opened,state,replayed FROM batches').all()
    const { remaining } = db.prepare('SELECT remaining FROM grants').get()
    const [sent, reply] = mail
    console.log(JSON.stringify({ phase, utc: new Date(), remaining, batches,
      mail: mail.map(({ id, retry_key, body, ...fields }) => fields) }))
    assert.equal(mail.length, complete ? 2 : 1)
    assert.equal(sent.sender, 'Atlas')
    assert.equal(sent.recipient, 'Nova')
    assert.equal(sent.kind, 'request')
    assert.equal(sent.retry_key, 'offline:1')
    assert.equal(remaining, complete ? 2 : 3)
    assert.equal(batches.length, complete ? 1 : 0)
    if (complete) {
      assert.equal(batches[0].state, 'complete')
      assert.equal(batches[0].replayed, null)
      assert.ok(sent.read_at && sent.acknowledged_at)
      assert.equal(reply.sender, 'Nova')
      assert.equal(reply.recipient, 'Atlas')
      assert.equal(reply.kind, 'info')
      assert.ok(reply.retry_key === sent.id && reply.body === `received ${sent.body}`)
    } else {
      assert.equal(sent.read_at, null)
      assert.equal(sent.acknowledged_at, null)
    }
  } finally { db.exec('COMMIT') }
}
try {
  if (phase !== 'resumed') check(phase === 'quiet')
  if (phase === 'paused' || phase === 'quiet') await delay(60_000)
  if (phase !== 'pending') check(phase !== 'paused')
} finally { db.close() }
