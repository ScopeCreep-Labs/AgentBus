import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import * as z from 'zod/v4'
import { attentionOverview } from './attention.ts'

const content = {
  key: z.string().regex(/^[a-zA-Z0-9._:-]{1,128}$/),
  body: z.string().min(1).max(8192).refine(s => !!s.trim() && !s.includes('\0') && s.isWellFormed())
}
export const direct = z.strictObject({ ...content, to: z.uuid(), kind: z.enum(['info', 'request']) })
export const ask = z.strictObject({ ...content, to: z.uuid(), wait_ms: z.int().min(0).max(15000).optional() })
export const reply = z.strictObject({ ...content, request_id: z.uuid() })
export const channelName = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/)
export const broadcast = z.strictObject({ ...content, channel: channelName.optional() })
export const membership = z.strictObject({ channel: channelName, action: z.enum(['join', 'leave']) })
export const page = z.strictObject({
  after: z.uuid().optional(),
  limit: z.int().min(1).max(25).optional()
})

export function installMessaging(db: DatabaseSync, upgrade = false) {
  // Caller holds the migration transaction. Preserve IDs and cursors on v3 stores.
  const tables = ['messages', 'receipts', 'message_feed', 'message_audit', 'outbox']
  if (upgrade) for (const table of tables) db.exec(`ALTER TABLE ${table} RENAME TO old_${table}`)
  db.exec(`
    CREATE TABLE messages(
      seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, project TEXT NOT NULL,
      sender TEXT NOT NULL REFERENCES members(id), recipient TEXT REFERENCES members(id),
      retry_key TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('request','info','broadcast')),
      body TEXT NOT NULL, attribution TEXT NOT NULL, created_at INTEGER NOT NULL,
      channel TEXT, UNIQUE(project,sender,retry_key), CHECK(sender<>recipient),
      CHECK((kind='broadcast' AND recipient IS NULL) OR
        (kind<>'broadcast' AND recipient IS NOT NULL AND channel IS NULL))
    ) STRICT;
    CREATE TABLE receipts(
      message_id TEXT NOT NULL REFERENCES messages(id), recipient TEXT NOT NULL REFERENCES members(id),
      read_at INTEGER, acknowledged_at INTEGER, PRIMARY KEY(message_id,recipient)
    ) STRICT;
    CREATE TABLE message_feed(
      member TEXT NOT NULL REFERENCES members(id), feed TEXT NOT NULL CHECK(feed IN ('history','inbox')),
      seq INTEGER NOT NULL REFERENCES messages(seq), cursor TEXT NOT NULL UNIQUE,
      PRIMARY KEY(member,feed,seq)
    ) STRICT;
    CREATE TABLE message_audit(
      project TEXT NOT NULL, sequence INTEGER NOT NULL, actor TEXT NOT NULL REFERENCES members(id),
      message_id TEXT NOT NULL REFERENCES messages(id), action TEXT NOT NULL, occurred_at INTEGER NOT NULL,
      PRIMARY KEY(project,sequence), UNIQUE(message_id,actor,action)
    ) STRICT;
    CREATE TABLE outbox(
      event_id TEXT PRIMARY KEY, message_id TEXT UNIQUE NOT NULL REFERENCES messages(id),
      created_at INTEGER NOT NULL, published_at INTEGER
    ) STRICT;
    CREATE TABLE channels(project TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(project,name)) STRICT;
    CREATE TABLE subscriptions(
      project TEXT NOT NULL, channel TEXT NOT NULL, member TEXT NOT NULL REFERENCES members(id),
      PRIMARY KEY(project,channel,member), FOREIGN KEY(project,channel) REFERENCES channels(project,name)
    ) STRICT;
    CREATE TABLE controllers(member TEXT PRIMARY KEY REFERENCES members(id)) STRICT;
    CREATE TRIGGER revoke_access AFTER UPDATE OF token_hash ON members WHEN NEW.token_hash IS NULL BEGIN
      DELETE FROM controllers WHERE member=NEW.id;
      DELETE FROM subscriptions WHERE member=NEW.id;
    END;
    CREATE TABLE interventions(
      seq INTEGER PRIMARY KEY, project TEXT NOT NULL, actor TEXT NOT NULL REFERENCES members(id),
      action TEXT NOT NULL, reason TEXT, occurred_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX project_actions ON interventions(project,action,seq);
    CREATE INDEX project_messages ON messages(project,seq);
    PRAGMA user_version=4`)
  if (upgrade) {
    db.exec(`INSERT INTO messages SELECT *,NULL FROM old_messages;
      INSERT INTO receipts SELECT r.message_id,m.recipient,r.read_at,r.acknowledged_at
      FROM old_receipts r JOIN old_messages m ON m.id=r.message_id;
      INSERT INTO message_feed SELECT * FROM old_message_feed;
      INSERT INTO message_audit SELECT * FROM old_message_audit;
      INSERT INTO outbox SELECT * FROM old_outbox`)
    for (const table of tables.reverse()) db.exec(`DROP TABLE old_${table}`)
  }
}

export class MessageError extends Error {}

export function messaging(db: DatabaseSync, now: () => number, freshness: number) {
  function actor(hash: string) {
    const row = db.prepare(`SELECT id,project,kind,display_name,name_source,generation,runtime,observed_at
      FROM members WHERE token_hash=?`).get(hash)
    if (!row) throw new MessageError('Inactive membership')
    return { id: String(row.id), project: String(row.project), kind: row.kind, display_name: row.display_name,
      name_source: row.name_source, generation: row.generation, runtime: row.runtime, observed_at: row.observed_at }
  }
  type Actor = ReturnType<typeof actor>

  // Authenticate inside the same transaction as the change, including when
  // another process is rotating a binding. Page retrieval records first read.
  function transaction<T>(hash: string, work: (me: Actor, at: number) => T) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work(actor(hash), now())
      db.exec('COMMIT')
      return result
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw err
    }
  }

  function audit(me: Actor, id: string, action: string, at: number) {
    db.prepare(`INSERT INTO message_audit
      SELECT ?,coalesce(max(sequence),0)+1,?,?,?,? FROM message_audit WHERE project=?`)
      .run(me.project, me.id, id, action, at, me.project)
  }

  type Outgoing = z.infer<typeof direct> | z.infer<typeof broadcast> | z.infer<typeof ask> | z.infer<typeof reply>
  function send(hash: string, input: Outgoing) {
    return transaction(hash, (me, at) => {
      const { key, body } = input
      const asking = 'to' in input && !('kind' in input)
      const parent = 'request_id' in input ? input.request_id : null
      const question = parent ? db.prepare(`SELECT m.sender,q.reply_id FROM questions q
        JOIN messages m ON m.id=q.request_id WHERE q.request_id=? AND m.project=? AND m.recipient=?`)
        .get(parent, me.project, me.id) : undefined
      if (parent && !question) throw new MessageError('Unavailable question')
      const to = question ? question.sender : 'to' in input ? input.to : null
      const kind = 'kind' in input ? input.kind : asking ? 'request' : parent ? 'info' : 'broadcast'
      const channel = 'channel' in input ? input.channel ?? null : null
      const old = db.prepare(`SELECT m.id,m.recipient,m.channel,m.body,m.kind,m.created_at,
        q.request_id AS question,a.request_id AS parent FROM messages m
        LEFT JOIN questions q ON q.request_id=m.id LEFT JOIN questions a ON a.reply_id=m.id
        WHERE m.project=? AND m.sender=? AND m.retry_key=?`).get(me.project, me.id, key)
      if (old) {
        if (old.recipient !== to || old.channel !== channel || old.body !== body || old.kind !== kind ||
            Boolean(old.question) !== asking || old.parent !== parent)
          throw new MessageError('Conflicting retry: use a new key for a different message')
        return { id: old.id, created_at: old.created_at }
      }
      if (question?.reply_id) throw new MessageError('Question already answered')
      if (channel && !db.prepare(`SELECT 1 FROM subscriptions WHERE project=? AND channel=? AND member=?`)
        .get(me.project, channel, me.id)) throw new MessageError('Join the channel before posting')
      const recipients = db.prepare(`SELECT id FROM members WHERE project=? AND id<>? AND token_hash IS NOT NULL
        AND (? IS NULL OR id=?) AND (? IS NULL OR id IN
          (SELECT member FROM subscriptions WHERE project=? AND channel=?))`)
        .all(me.project, me.id, to, to, channel, me.project, channel)
      if (!recipients.length) throw new MessageError(to ? 'Unavailable recipient' : 'No other members in this audience')
      const fresh = me.runtime && typeof me.observed_at === 'number' &&
        me.observed_at <= at && me.observed_at > at - freshness
      const attribution = JSON.stringify({
        id: me.id, generation: me.generation, display_name: me.display_name, name_source: me.name_source,
        runtime: fresh ? JSON.parse(String(me.runtime)) : null, observed_at: fresh ? me.observed_at : null
      })
      const id = randomUUID()
      const { lastInsertRowid: seq } = db.prepare(`INSERT INTO messages
        (id,project,sender,recipient,retry_key,kind,body,attribution,created_at,channel) VALUES(?,?,?,?,?,?,?,?,?,?)`)
        .run(id, me.project, me.id, to, key, kind, body, attribution, at, channel)
      if (asking) db.prepare('INSERT INTO questions(request_id) VALUES(?)').run(id)
      if (parent) db.prepare('UPDATE questions SET reply_id=? WHERE request_id=?').run(id, parent)
      const receipt = db.prepare('INSERT INTO receipts(message_id,recipient) VALUES(?,?)')
      const entry = db.prepare('INSERT INTO message_feed(member,feed,seq,cursor) VALUES(?,?,?,?)')
      entry.run(me.id, 'history', seq, randomUUID())
      for (const recipient of recipients) {
        receipt.run(id, recipient.id)
        entry.run(recipient.id, 'history', seq, randomUUID())
        entry.run(recipient.id, 'inbox', seq, randomUUID())
      }
      audit(me, id, 'sent', at)
      db.prepare('INSERT INTO outbox(event_id,message_id,created_at) VALUES(?,?,?)').run(randomUUID(), id, at)
      return { id, created_at: at }
    })
  }

  // A pending check is a single authorized read. Never keep a transaction
  // open while the other participant needs to write the answer.
  function answer(hash: string, requestId: string) {
    const row = db.prepare(`SELECT q.reply_id FROM questions q JOIN messages m ON m.id=q.request_id
      JOIN members s ON s.id=m.sender WHERE s.token_hash=? AND q.request_id=?`).get(hash, requestId)
    if (!row) throw new MessageError('Unavailable question')
    if (!row.reply_id) return null
    return transaction(hash, (me, at) => {
      const msg = db.prepare(`SELECT id,body,attribution,created_at FROM messages
        WHERE id=? AND recipient=? AND project=?`).get(row.reply_id, me.id, me.project)
      if (!msg) throw new MessageError('Unavailable answer')
      if (db.prepare(`UPDATE receipts SET read_at=? WHERE message_id=? AND recipient=? AND read_at IS NULL`)
        .run(at, msg.id, me.id).changes) audit(me, String(msg.id), 'read', at)
      return { id: msg.id, body: msg.body, sender: JSON.parse(String(msg.attribution)), created_at: msg.created_at }
    })
  }

  function list(hash: string, feed: 'inbox' | 'history', { after, limit = 10 }: z.infer<typeof page>) {
    return transaction(hash, (me, at) => {
      // Keep the cursor addressable even when that receipt is acknowledged.
      const cursor = after ? db.prepare(`SELECT seq FROM message_feed
        WHERE member=? AND feed=? AND cursor=?`).get(me.id, feed, after) : { seq: 0 }
      if (!cursor) throw new MessageError('Invalid cursor for this feed')
      const rows = db.prepare(`SELECT f.cursor,m.id,m.attribution,m.recipient,m.channel,m.kind,m.body,m.created_at,
          r.read_at,r.acknowledged_at,q.request_id,q.reply_id,a.request_id AS in_reply_to
          FROM message_feed f JOIN messages m ON m.seq=f.seq
          LEFT JOIN questions q ON q.request_id=m.id LEFT JOIN questions a ON a.reply_id=m.id
          LEFT JOIN receipts r ON r.message_id=m.id AND r.recipient=coalesce(m.recipient,f.member)
        WHERE f.member=? AND f.feed=? AND f.seq>? AND m.project=?
          AND (f.feed='history' OR r.acknowledged_at IS NULL)
        ORDER BY f.seq LIMIT ?`).all(me.id, feed, cursor.seq, me.project, limit + 1)
      const messages = rows.slice(0, limit).map(row => {
        if (row.read_at === null && db.prepare(`UPDATE receipts SET read_at=?
          WHERE message_id=? AND recipient=?`).run(at, row.id, me.id).changes) {
          audit(me, String(row.id), 'read', at)
          row.read_at = at
        }
        return { id: row.id, sender: JSON.parse(String(row.attribution)), to: row.recipient,
          ...(row.request_id ? { reply_required: !row.reply_id, reply_id: row.reply_id } : {}),
          ...(row.in_reply_to ? { in_reply_to: row.in_reply_to } : {}),
          ...(row.kind === 'broadcast' ? { channel: row.channel } : {}),
          kind: row.kind, body: row.body, created_at: row.created_at,
          read_at: row.read_at, acknowledged_at: row.acknowledged_at }
      })
      return { messages, next: rows.length > limit ? rows[limit - 1].cursor : null }
    })
  }

  function ack(hash: string, id: string) {
    return transaction(hash, (me, at) => {
      const row = db.prepare(`SELECT r.acknowledged_at FROM messages m JOIN receipts r ON r.message_id=m.id
        WHERE m.id=? AND m.project=? AND r.recipient=?`).get(id, me.project, me.id)
      if (!row) throw new MessageError('Unknown receipt')
      if (row.acknowledged_at !== null) return { id, acknowledged_at: row.acknowledged_at }
      db.prepare('UPDATE receipts SET acknowledged_at=? WHERE message_id=? AND recipient=?').run(at, id, me.id)
      audit(me, id, 'acknowledged', at)
      return { id, acknowledged_at: at }
    })
  }
  function channels(me: Actor) {
    return db.prepare(`SELECT c.name, count(m.id) AS members,
        count(CASE WHEN m.id=? THEN 1 END) AS joined FROM channels c
      LEFT JOIN subscriptions s ON s.project=c.project AND s.channel=c.name
      LEFT JOIN members m ON m.id=s.member AND m.token_hash IS NOT NULL
      WHERE c.project=? GROUP BY c.name ORDER BY c.name`).all(me.id, me.project)
  }

  function subscribe(hash: string, input?: z.infer<typeof membership>) {
    return transaction(hash, me => {
      if (input?.action === 'join') {
        db.prepare('INSERT OR IGNORE INTO channels VALUES(?,?)').run(me.project, input.channel)
        db.prepare('INSERT OR IGNORE INTO subscriptions VALUES(?,?,?)').run(me.project, input.channel, me.id)
      } else if (input) {
        db.prepare('DELETE FROM subscriptions WHERE project=? AND channel=? AND member=?')
          .run(me.project, input.channel, me.id)
      }
      return { channels: channels(me) }
    })
  }

  function human(me: Actor) {
    if (me.kind !== 'human') throw new MessageError('Human membership required')
  }
  function controls(me: Actor) {
    return !!db.prepare('SELECT 1 FROM controllers WHERE member=?').get(me.id)
  }
  function publication(me: Actor) {
    const row = db.prepare(`SELECT seq,action,reason FROM interventions WHERE project=?
      AND action IN ('pause','resume') ORDER BY seq DESC LIMIT 1`).get(me.project)
    return { paused: row?.action === 'pause', revision: row?.seq ?? 0, reason: row?.reason ?? null }
  }
  function pause(hash: string, paused: boolean, revision: number, reason: string) {
    return transaction(hash, (me, at) => {
      human(me)
      if (!controls(me)) throw new MessageError('Operator permission required')
      const state = publication(me)
      if (state.revision !== revision || state.paused === paused) throw new MessageError('State changed. Refresh first.')
      db.prepare('INSERT INTO interventions(project,actor,action,reason,occurred_at) VALUES(?,?,?,?,?)')
        .run(me.project, me.id, paused ? 'pause' : 'resume', reason, at)
      return publication(me)
    })
  }

  // The web view never marks a receipt read, even for a participant viewing
  // their own activity. Only the ordinary feed is constrained to deliveries.
  function activity(hash: string, all: boolean, before?: string) {
    return transaction(hash, (me, at) => {
      human(me)
      const visible = `m.project=? AND (? OR EXISTS(SELECT 1 FROM message_feed f
        WHERE f.member=? AND f.feed='history' AND f.seq=m.seq))`
      const scope = [me.project, Number(all), me.id]
      const prefix = `${me.id}:${all ? 'all' : 'mine'}:`
      if (before && !before.startsWith(prefix)) throw new MessageError('Invalid activity cursor')
      const cursor = before ? db.prepare(`SELECT m.seq FROM messages m WHERE ${visible} AND m.id=?`)
        .get(...scope, before.slice(prefix.length)) : { seq: Number.MAX_SAFE_INTEGER }
      if (!cursor) throw new MessageError('Invalid activity cursor')
      if (all) db.prepare(`INSERT INTO interventions(project,actor,action,occurred_at) VALUES(?,?,'observe',?)`)
        .run(me.project, me.id, at)
      const rows = db.prepare(`SELECT m.id,m.attribution,m.kind,m.recipient,m.channel,m.body,m.created_at,
        s.principal AS author,s.kind AS author_kind,r.principal AS destination
        FROM messages m JOIN members s ON s.id=m.sender LEFT JOIN members r ON r.id=m.recipient
        WHERE ${visible} AND m.seq<? ORDER BY m.seq DESC LIMIT 26`).all(...scope, cursor.seq)
      const overview = all ? attentionOverview(db, me.project, at) : undefined
      const members = db.prepare(`SELECT id,principal,display_name,kind,lease_until>? AS present,
        CASE WHEN observed_at>? AND observed_at<=? THEN runtime END AS runtime
        FROM members WHERE project=? AND token_hash IS NOT NULL ORDER BY id`).all(at, at - freshness, at, me.project)
        .map(row => ({ ...row, attention: overview?.get(row.id), runtime: row.runtime ? JSON.parse(String(row.runtime)) : null }))
      return {
        id: me.id, project: me.project, members, channels: channels(me),
        controls: controls(me), publication: publication(me),
        older: rows.length > 25 ? prefix + rows[24].id : null,
        messages: rows.slice(0, 25).reverse().map(({ attribution, ...row }) =>
          ({ ...row, sender: JSON.parse(String(attribution)) }))
      }
    })
  }
  return { send, answer, list, ack, subscribe, activity, pause }
}
