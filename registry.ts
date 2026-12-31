import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import * as z from 'zod/v4'
import { installMessaging, messaging } from './messages.ts'
import { attention, installAttention } from './attention.ts'
import { installTasks, taskBoard } from './tasks.ts'

const label = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
const kind = z.enum(['agent', 'human'])
export const displayName = z.string().trim().regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.-]{0,47}$/u)
const session = z.string().regex(/^ses_[a-zA-Z0-9_-]{1,128}$/)
const field = z.string().min(1).max(160).regex(/^[^\p{C}]+$/u)
const observation = z.strictObject({
  session, agent: field.nullable(),
  model: z.strictObject({ providerID: field, id: field, variant: field.optional() }).nullable()
})
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export const leaseMs = 60_000

export function registry(path: string, now = Date.now) {
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA busy_timeout=3000; BEGIN IMMEDIATE')
    const version = db.prepare('PRAGMA user_version').get()!.user_version
    if (version === 0 && !db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table'").get()) {
      db.exec(`CREATE TABLE members(
        id TEXT PRIMARY KEY, project TEXT NOT NULL, principal TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('agent','human')),
        token_hash TEXT UNIQUE, generation INTEGER NOT NULL, lease_until INTEGER,
        UNIQUE(project,principal)
      ) STRICT;
      PRAGMA user_version=1`)
    } else if (typeof version !== 'number' || version < 1 || version > 7) throw Error('Expected a new or supported AgentBus database')
    if (version === 0 || version === 1) db.exec(`
      ALTER TABLE members ADD COLUMN display_name TEXT;
      ALTER TABLE members ADD COLUMN name_source TEXT NOT NULL DEFAULT 'automatic';
      ALTER TABLE members ADD COLUMN reporter_hash TEXT;
      ALTER TABLE members ADD COLUMN session_ref TEXT;
      ALTER TABLE members ADD COLUMN runtime TEXT;
      ALTER TABLE members ADD COLUMN observed_at INTEGER;
      CREATE UNIQUE INDEX reporter_key ON members(reporter_hash);
      CREATE UNIQUE INDEX bound_session ON members(session_ref);
      CREATE TABLE identity_history(
        revision INTEGER PRIMARY KEY, member_id TEXT NOT NULL, generation INTEGER NOT NULL,
        recorded_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        display_name TEXT NOT NULL, name_source TEXT NOT NULL, session_ref TEXT, runtime TEXT
      ) STRICT;
      CREATE TRIGGER identity_change AFTER UPDATE ON members
      WHEN OLD.display_name IS NOT NEW.display_name OR OLD.name_source<>NEW.name_source
        OR OLD.generation<>NEW.generation OR OLD.session_ref IS NOT NEW.session_ref
        OR OLD.runtime IS NOT NEW.runtime
      BEGIN
        INSERT INTO identity_history(member_id,generation,display_name,name_source,session_ref,runtime)
        VALUES(NEW.id,NEW.generation,NEW.display_name,NEW.name_source,NEW.session_ref,NEW.runtime);
      END;
      UPDATE members SET display_name=principal;
      CREATE TRIGGER initial_name AFTER INSERT ON members BEGIN
        UPDATE members SET display_name=NEW.principal WHERE id=NEW.id;
      END;
      PRAGMA user_version=2`)
    if (version < 4) installMessaging(db, version === 3)
    if (version < 5) installAttention(db)
    if (version < 6) db.exec(`CREATE TABLE questions(
      request_id TEXT PRIMARY KEY REFERENCES messages(id),
      reply_id TEXT UNIQUE REFERENCES messages(id)
    ) STRICT; PRAGMA user_version=6`)
    if (version < 7) installTasks(db)
    else {
      // Experimental boards also used version 7. Resolve the required columns
      // before accepting a binding, without reading or modifying task data.
      try {
        db.prepare(`SELECT seq,id,project,title,description,issuer,issuer_name,created_at,
          claimant,claimant_name,claimed_at,result,done_at,verifier,verifier_name,verified_at FROM tasks LIMIT 0`)
        db.prepare('SELECT project,actor,retry_key,task_id,status,at FROM task_operations LIMIT 0')
      } catch (cause) {
        throw Error('Incompatible AgentBus v7 task schema', { cause })
      }
    }
    db.exec('COMMIT')
  } catch (error) {
    db.close()
    throw error
  }

  const identity = db.prepare(`SELECT id,project,principal,kind,generation,lease_until
    FROM members WHERE token_hash=?`)
  const authorized = (token: string) => Boolean(identity.get(digest(token)))
  const isHuman = (token: string) => identity.get(digest(token))?.kind === 'human'
  const wakes = attention(db, now)

  // Only the local operator may issue or replace a binding. A replacement
  // invalidates the previous credential and its presence in the same write.
  function administer(args: string[]) {
    if (args[0] === 'attention') return wakes.administer(args)
    if (args[0] === 'control') {
      const [, project, principal, setting] = z.tuple([z.literal('control'), label, label, z.enum(['on', 'off'])]).parse(args)
      const member = `SELECT id FROM members WHERE project=? AND principal=? AND kind='human' AND token_hash IS NOT NULL`
      const sql = setting === 'on' ? `INSERT OR REPLACE INTO controllers ${member}`
        : `DELETE FROM controllers WHERE member IN (${member})`
      if (!db.prepare(sql).run(project, principal).changes) throw Error('No eligible human or active grant')
      return { project, principal, control: setting }
    }
    if (args[0] === 'name') {
      const [, project, principal, name] = z.tuple([z.literal('name'), label, label, displayName]).parse(args)
      const row = db.prepare(`UPDATE members SET display_name=?,name_source='operator'
        WHERE project=? AND principal=? RETURNING id,display_name`).get(name, project, principal)
      if (!row) throw Error('Unknown membership')
      return row
    }
    if (args[0] === 'observe') {
      const [, project, principal, ref] = z.tuple([z.literal('observe'), label, label, session]).parse(args)
      const reporter = randomBytes(32).toString('hex')
      const row = db.prepare(`UPDATE members SET reporter_hash=?,session_ref=?,runtime=NULL,observed_at=NULL
        WHERE project=? AND principal=? AND kind='agent' AND token_hash IS NOT NULL
        AND (session_ref IS NULL OR session_ref=?) RETURNING id`).get(digest(reporter), ref, project, principal, ref)
      if (!row) throw Error('Expected active agent; rebind before changing sessions')
      return { id: row.id, reporter }
    }
    if (args[0] === 'history') {
      const [, project, principal] = z.tuple([z.literal('history'), label, label]).parse(args)
      return db.prepare(`SELECT h.* FROM identity_history h JOIN members m ON h.member_id=m.id
        WHERE m.project=? AND m.principal=? ORDER BY revision`).all(project, principal)
    }
    return provision(args)
  }

  function provision(args: string[]) {
    const [action, project, principal, type] = z.union([
      z.tuple([z.literal('add'), label, label, kind]),
      z.tuple([z.enum(['rebind', 'revoke']), label, label])
    ]).parse(args)
    const token = action === 'revoke' ? null : randomBytes(32).toString('hex')
    const hash = token && digest(token)
    const member = action === 'add'
      ? db.prepare(`INSERT INTO members(id,project,principal,kind,token_hash,generation) VALUES(?,?,?,?,?,1)
          RETURNING id,generation`).get(randomUUID(), project, principal, type!, hash)
      : db.prepare(`UPDATE members SET token_hash=?, generation=generation+1, lease_until=NULL,
          reporter_hash=NULL, session_ref=NULL, runtime=NULL, observed_at=NULL
          WHERE project=? AND principal=? RETURNING id,generation`).get(hash, project, principal)
    if (!member) throw Error('Unknown membership')
    return { id: member.id, generation: member.generation, token }
  }

  function name(token: string, value: string) {
    return db.prepare(`UPDATE members SET display_name=?,name_source='participant'
      WHERE token_hash=? AND name_source!='operator' RETURNING id,display_name,name_source`)
      .get(displayName.parse(value), digest(token))
  }

  function report(reporter: string, data: unknown) {
    const { session, agent, model } = observation.parse(data)
    return !!db.prepare(`UPDATE members SET runtime=?,observed_at=?
      WHERE reporter_hash=? AND session_ref=? AND token_hash IS NOT NULL RETURNING id`)
      .get(JSON.stringify({ source: 'opencode', agent, model }), now(), digest(reporter), session)
  }

  function renew(token: string, register: boolean) {
    const time = now()
    return db.prepare(`UPDATE members SET lease_until=? WHERE token_hash=?
      AND (?=1 OR lease_until>?) RETURNING id,project,principal,kind,generation,lease_until,display_name,name_source`)
      .get(time + leaseMs, digest(token), Number(register), time)
  }

  function discover(token: string, after?: string) {
    // Keep continuation values distinct from the member IDs used for sending.
    const prefix = 'roster:'
    if (after !== undefined && !after.startsWith(prefix)) return
    const boundary = after?.slice(prefix.length)
    // The caller, cursor and page must belong to the same snapshot.
    db.exec('BEGIN')
    try {
      const caller = identity.get(digest(token))
      if (!caller) return
      if (boundary !== undefined && !db.prepare(`SELECT 1 FROM members WHERE project=? AND id=? AND token_hash IS NOT NULL`)
        .get(caller.project, boundary)) return
      const time = now()
      const rows = db.prepare(`SELECT id,principal,kind,display_name,name_source,observed_at,
        CASE WHEN observed_at>? THEN runtime END AS runtime,
        CASE WHEN lease_until>? THEN 'present' ELSE 'unknown' END AS presence
        FROM members WHERE project=? AND token_hash IS NOT NULL AND id>? ORDER BY id LIMIT 51`)
        .all(time - leaseMs, time, caller.project, boundary ?? '')
        .map(row => ({ ...row, id: row.id, runtime: row.runtime ? JSON.parse(String(row.runtime)) : null }))
      if (boundary !== undefined && !rows.length) return
      return { members: rows.slice(0, 50), next: rows.length > 50 ? prefix + rows[49].id : null }
    } finally {
      db.exec('COMMIT')
    }
  }
  const mail = messaging(db, now, leaseMs)
  function mailbox(token: string) {
    const hash = digest(token)
    return {
      attention: () => wakes.status(hash),
      recover: (grant: string, batch: string) => wakes.recover(hash, grant, batch),
      check: (grant: string, stream: string, opening: boolean, cursor: string | null) =>
        wakes.check(hash, grant, stream, opening, cursor),
      send: (input: Parameters<typeof mail.send>[1]) => mail.send(hash, input),
      answer: (id: string) => mail.answer(hash, id),
      subscribe: (input?: Parameters<typeof mail.subscribe>[1]) => mail.subscribe(hash, input),
      activity: (all: boolean, before?: string) => mail.activity(hash, all, before),
      pause: (paused: boolean, revision: number, reason: string) => mail.pause(hash, paused, revision, reason),
      list: (feed: 'inbox' | 'history', input: Parameters<typeof mail.list>[2]) => mail.list(hash, feed, input),
      ack: (id: string) => mail.ack(hash, id)
    }
  }
  const board = (token: string) => taskBoard(db, now, digest(token))
  return { administer, provision, authorized, isHuman, renew, discover, name, report, mailbox, board, close: () => db.close() }
}
