import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import * as z from 'zod/v4'

// Scripted trial limits. These count admissions to the event transport, not inference.
const duration = 300_000
const interval = 5_000
const timeout = 30_000
const allowance = 3
const batchSize = 3
const ackGrace = 500

export function installAttention(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE grants(
      id TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES members(id), generation INTEGER NOT NULL,
      started INTEGER NOT NULL, expires INTEGER NOT NULL, disabled INTEGER, stream TEXT,
      remaining INTEGER NOT NULL CHECK(remaining>=0), next_allowed INTEGER NOT NULL
    ) STRICT;
    CREATE UNIQUE INDEX current_grant ON grants(member) WHERE disabled IS NULL;
    CREATE TABLE batches(
      id TEXT PRIMARY KEY, grant_id TEXT NOT NULL REFERENCES grants(id), member TEXT NOT NULL REFERENCES members(id),
      opened INTEGER NOT NULL, deadline INTEGER NOT NULL, replayed INTEGER,
      state TEXT NOT NULL CHECK(state IN ('active','complete','stalled','requeued'))
    ) STRICT;
    CREATE UNIQUE INDEX outstanding ON batches(member) WHERE state='active';
    CREATE TABLE batch_items(
      batch TEXT NOT NULL REFERENCES batches(id), message_id TEXT NOT NULL REFERENCES messages(id),
      PRIMARY KEY(batch,message_id)
    ) STRICT;
    CREATE INDEX by_message ON batch_items(message_id);
    CREATE TRIGGER finish_batch AFTER UPDATE OF acknowledged_at ON receipts
    WHEN NEW.acknowledged_at IS NOT NULL BEGIN
      UPDATE batches SET state='complete' WHERE member=NEW.recipient AND state IN ('active','stalled')
        AND id IN (SELECT batch FROM batch_items WHERE message_id=NEW.message_id)
        AND NOT EXISTS(SELECT 1 FROM batch_items i JOIN receipts r ON r.message_id=i.message_id
          WHERE i.batch=batches.id AND r.recipient=NEW.recipient AND r.acknowledged_at IS NULL);
    END;
    CREATE TRIGGER stop_grant AFTER UPDATE OF disabled ON grants WHEN NEW.disabled IS NOT NULL BEGIN
      UPDATE batches SET state='stalled' WHERE grant_id=NEW.id AND state='active';
    END;
    CREATE TRIGGER fence_grant AFTER UPDATE OF generation ON members BEGIN
      UPDATE grants SET disabled=unixepoch('now')*1000,stream=NULL WHERE member=NEW.id AND disabled IS NULL;
    END;
    PRAGMA user_version=5`)
}

export class AdmissionError extends Error {}

// Human observation is read-only. Derive overdue state even if no stream
// is currently checking the grant. Never expose grant IDs to observers.
export function attentionOverview(db: DatabaseSync, project: string, at: number) {
  const rows = db.prepare(`SELECT m.id, g.remaining,
    (SELECT count(*) FROM receipts r JOIN messages msg ON msg.id=r.message_id
      WHERE r.recipient=m.id AND msg.kind='request' AND r.acknowledged_at IS NULL) AS pending,
    (SELECT count(*) FROM batches b JOIN batch_items i ON i.batch=b.id
      JOIN receipts r ON r.message_id=i.message_id AND r.recipient=b.member
      WHERE b.member=m.id AND r.acknowledged_at IS NULL AND (b.state='stalled'
        OR (b.state='active' AND (b.deadline<=? OR g.id IS NULL)))) AS stalled
    FROM members m LEFT JOIN grants g ON g.member=m.id AND g.disabled IS NULL AND g.expires>?
      AND g.generation=m.generation
    WHERE m.project=? AND m.kind='agent' AND m.token_hash IS NOT NULL`).all(at, at, project)
  return new Map(rows.map(row => [row.id, { remaining: row.remaining, pending: row.pending, stalled: row.stalled }]))
}

const label = z.string().regex(/^[\w-]{1,64}$/)
const command = z.union([
  z.tuple([z.literal('attention'), label, label, z.enum(['enable', 'disable', 'status'])]),
  z.tuple([z.literal('attention'), label, label, z.literal('requeue'), z.uuid()])
])

export function attention(db: DatabaseSync, now: () => number) {
  function atomic<T>(work: (at: number) => T) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = work(now())
      db.exec('COMMIT')
      return value
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw err
    }
  }

  function settle(member: string, at: number) {
    db.prepare(`UPDATE batches SET state='stalled' WHERE member=? AND state='active' AND deadline<=?`)
      .run(member, at)
    db.prepare(`UPDATE grants SET disabled=?,stream=NULL WHERE member=? AND disabled IS NULL AND expires<=?`)
      .run(at, member, at)
  }
  function paused(project: string) {
    return db.prepare(`SELECT action FROM interventions WHERE project=? AND action IN ('pause','resume')
      ORDER BY seq DESC LIMIT 1`).get(project)?.action === 'pause'
  }
  function summary(member: string, project: string) {
    const grant = db.prepare(`SELECT id,expires,remaining,next_allowed FROM grants
      WHERE member=? AND disabled IS NULL`).get(member)
    const batches = db.prepare(`SELECT b.id,b.state,b.deadline,i.message_id FROM batches b
      JOIN batch_items i ON i.batch=b.id JOIN receipts r ON r.message_id=i.message_id AND r.recipient=b.member
      WHERE b.member=? AND b.state IN ('active','stalled') AND r.acknowledged_at IS NULL
      ORDER BY b.opened,i.rowid`).all(member)
    const pending = db.prepare(`SELECT count(*) AS n FROM receipts r JOIN messages m ON m.id=r.message_id
      WHERE r.recipient=? AND m.kind='request' AND r.acknowledged_at IS NULL`).get(member)!.n
    return { grant: grant ?? null, paused: paused(project), pending, batches }
  }

  function administer(args: string[]) {
    const [, project, principal, action, batch] = command.parse(args)
    return atomic(at => {
      const row = db.prepare(`SELECT id,generation FROM members WHERE project=? AND principal=?
        AND kind='agent' AND token_hash IS NOT NULL`).get(project, principal)
      if (!row) throw Error('Expected an active agent membership')
      const member = String(row.id)
      settle(member, at)
      if (action === 'enable') {
        if (db.prepare('SELECT 1 FROM grants WHERE member=? AND disabled IS NULL').get(member))
          throw Error('Disable the existing grant or wait for expiry')
        db.prepare(`INSERT INTO grants(id,member,generation,started,expires,remaining,next_allowed)
          VALUES(?,?,?,?,?,?,?)`).run(randomUUID(), member, row.generation, at, at + duration, allowance, at)
      } else if (action === 'disable') {
        db.prepare('UPDATE grants SET disabled=?,stream=NULL WHERE member=? AND disabled IS NULL').run(at, member)
      } else if (action === 'requeue') {
        const changed = db.prepare(`UPDATE batches SET state='requeued' WHERE id=? AND member=? AND state='stalled'`)
          .run(batch!, member).changes
        if (!changed) throw Error('Expected a stalled batch for this recipient')
        db.prepare(`UPDATE outbox SET published_at=NULL WHERE message_id IN
          (SELECT i.message_id FROM batch_items i JOIN receipts r ON r.message_id=i.message_id
            WHERE i.batch=? AND r.recipient=? AND r.acknowledged_at IS NULL)`).run(batch!, member)
      }
      return summary(member, project)
    })
  }

  function status(hash: string) {
    return atomic(at => {
      const me = db.prepare('SELECT id,project FROM members WHERE token_hash=?').get(hash)
      if (!me) throw new AdmissionError('Inactive membership')
      settle(String(me.id), at)
      return summary(String(me.id), String(me.project))
    })
  }

  function debit(grant: string, at: number) {
    db.prepare('UPDATE grants SET remaining=remaining-1,next_allowed=? WHERE id=?').run(at + interval, grant)
  }

  // Startup and transport retries compete for the same single replay.
  function replay(id: string, at: number) {
    return db.prepare(`UPDATE batches SET replayed=? WHERE id=? AND state='active' AND replayed IS NULL
      AND NOT EXISTS(SELECT 1 FROM batch_items i JOIN messages m ON m.id=i.message_id
        JOIN members s ON s.id=m.sender JOIN receipts r ON r.message_id=m.id AND r.recipient=m.recipient
        WHERE i.batch=batches.id AND r.acknowledged_at IS NULL AND s.token_hash IS NULL)`).run(at, id).changes
  }

  // A restarted consumer may have durably checkpointed the notification
  // before handling it. Never reopen the stream or extend the batch deadline.
  function recover(hash: string, grant: string, batch: string) {
    return atomic(at => {
      const row = db.prepare(`SELECT m.id,m.project,g.remaining,g.next_allowed FROM grants g
        JOIN members m ON m.id=g.member AND m.generation=g.generation
        JOIN batches b ON b.grant_id=g.id AND b.member=m.id
        WHERE m.token_hash=? AND g.id=? AND b.id=? AND g.disabled IS NULL AND g.expires>?`)
        .get(hash, grant, batch, at)
      if (!row) return null
      settle(String(row.id), at)
      const skip = { status: 'skip' }
      if (!row.remaining || paused(String(row.project))) return skip
      const items = db.prepare(`SELECT i.message_id,r.read_at,q.reply_id FROM batch_items i
        JOIN batches b ON b.id=i.batch JOIN receipts r ON r.message_id=i.message_id AND r.recipient=b.member
        LEFT JOIN questions q ON q.request_id=i.message_id
        WHERE b.id=? AND b.state='active' AND b.replayed IS NULL AND r.acknowledged_at IS NULL
        ORDER BY i.rowid`).all(batch)
      // A read or linked answer may precede a non-repeatable side effect.
      if (!items.length || items.some(i => i.read_at !== null || i.reply_id !== null)) return skip
      if (at < Number(row.next_allowed)) return { status: 'wait', retry_ms: Number(row.next_allowed) - at }
      if (!replay(batch, at)) return skip
      debit(grant, at)
      return { status: 'ready', batch, requests: items.map(i => i.message_id) }
    })
  }

  // Each new subscription takes ownership only after validation. An older
  // stream cannot reclaim the grant on its next periodic check.
  function check(hash: string, grant: string, stream: string, opening: boolean, cursor: string | null) {
    return atomic(at => {
      const row = db.prepare(`SELECT g.*,m.project FROM grants g JOIN members m ON m.id=g.member
        WHERE g.id=? AND m.token_hash=? AND g.generation=m.generation AND g.disabled IS NULL`)
        .get(grant, hash)
      if (!row || at >= Number(row.expires) || (!opening && row.stream !== stream))
        throw new AdmissionError('Inactive grant or replaced stream')
      const member = String(row.member)
      if (cursor !== null && cursor !== grant &&
          !db.prepare('SELECT 1 FROM batches WHERE grant_id=? AND id=?').get(grant, cursor))
        throw new AdmissionError('Invalid checkpoint. Reconcile inbox before subscribing again.')
      if (opening) db.prepare('UPDATE grants SET stream=? WHERE id=?').run(stream, grant)
      settle(member, at)
      const idle = { events: [], cursor: cursor ?? grant }
      if (cursor === null || !row.remaining || at < Number(row.next_allowed) || paused(String(row.project))) return idle

      const active = db.prepare(`SELECT id FROM batches WHERE member=? AND state='active'`).get(member)
      let id: string
      if (active) {
        id = String(active.id)
        if (cursor === id || !replay(id, at)) return idle
      } else {
        const pending = db.prepare(`SELECT m.id,r.read_at FROM messages m JOIN outbox o ON o.message_id=m.id
          JOIN members s ON s.id=m.sender AND s.project=m.project AND s.token_hash IS NOT NULL
          JOIN receipts r ON r.message_id=m.id AND r.recipient=m.recipient
          WHERE m.project=? AND m.recipient=? AND m.kind='request' AND o.published_at IS NULL
            AND r.acknowledged_at IS NULL ORDER BY m.seq LIMIT ?`).all(row.project, member, batchSize)
        if (!pending.length) return idle
        // One inbox read can span fixed batches. Give in-flight ACKs a short
        // window measured from completion, never from the latest stream check.
        if (pending.every(item => item.read_at !== null) && Number(row.expires) > at + ackGrace) {
          const latestRead = Math.max(...pending.map(item => Number(item.read_at)))
          const recent = db.prepare(`SELECT 1 FROM batches b JOIN batch_items i ON i.batch=b.id
            JOIN receipts r ON r.message_id=i.message_id AND r.recipient=b.member
            WHERE b.grant_id=? AND b.state='complete' AND r.acknowledged_at>=?
              AND r.acknowledged_at>? AND r.acknowledged_at<=? LIMIT 1`)
            .get(grant, latestRead, at - ackGrace, at)
          if (recent) return idle
        }
        id = randomUUID()
        db.prepare(`INSERT INTO batches(id,grant_id,member,opened,deadline,state)
          VALUES(?,?,?,?,?,'active')`).run(id, grant, member, at, at + timeout)
        for (const item of pending) {
          db.prepare('INSERT INTO batch_items VALUES(?,?)').run(id, item.id)
          db.prepare('UPDATE outbox SET published_at=? WHERE message_id=?').run(at, item.id)
        }
      }
      debit(grant, at)
      return { cursor: id, events: [{ eventId: id, timestamp: new Date(at).toISOString(), data: { batch: id } }] }
    })
  }
  return { administer, status, check, recover }
}
