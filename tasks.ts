import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import * as z from 'zod/v4'

const key = z.string().regex(/^[a-zA-Z0-9._:-]{1,128}$/)
const text = (max: number) => z.string().min(1).max(max)
  .refine(s => !!s.trim() && !s.includes('\0') && s.isWellFormed())
export const taskPublish = z.strictObject({ key, title: text(120).regex(/^[^\p{Cc}]+$/u), description: text(4000) })
export const taskTarget = z.strictObject({ key, id: z.uuid() })
export const taskDone = taskTarget.extend({ result: text(4000) })
export const taskList = z.strictObject({
  view: z.enum(['active', 'verified']).optional(), after: z.string().max(64).optional(), limit: z.int().min(1).max(25).optional()
})

export class TaskError extends Error {}

// Installed inside the registry migration transaction. Stages only advance;
// verification archives the full task in place, including its attribution.
export function installTasks(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE tasks(
      seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, project TEXT NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL,
      issuer TEXT NOT NULL REFERENCES members(id), issuer_name TEXT NOT NULL, created_at INTEGER NOT NULL,
      claimant TEXT REFERENCES members(id), claimant_name TEXT, claimed_at INTEGER,
      result TEXT, done_at INTEGER,
      verifier TEXT REFERENCES members(id), verifier_name TEXT, verified_at INTEGER,
      CHECK((claimant IS NULL) = (claimant_name IS NULL)),
      CHECK((verifier IS NULL) = (verifier_name IS NULL)),
      CHECK((claimant IS NULL) = (claimed_at IS NULL)),
      CHECK((result IS NULL) = (done_at IS NULL)),
      CHECK((verifier IS NULL) = (verified_at IS NULL)),
      CHECK(result IS NULL OR claimant IS NOT NULL),
      CHECK(verifier IS NULL OR (verifier=issuer AND result IS NOT NULL))
    ) STRICT;
    CREATE INDEX active_tasks ON tasks(project,seq) WHERE verified_at IS NULL;
    CREATE INDEX verified_tasks ON tasks(project,seq) WHERE verified_at IS NOT NULL;
    CREATE TABLE task_operations(
      project TEXT NOT NULL, actor TEXT NOT NULL REFERENCES members(id), retry_key TEXT NOT NULL,
      task_id TEXT NOT NULL REFERENCES tasks(id),
      status TEXT NOT NULL CHECK(status IN ('open','working','done','verified')), at INTEGER NOT NULL,
      PRIMARY KEY(project,actor,retry_key), UNIQUE(task_id,status)
    ) STRICT;
    PRAGMA user_version=7`)
}

type Actor = { id: string, project: string, name: string }
type Change =
  | { status: 'open', input: z.infer<typeof taskPublish> }
  | { status: 'working' | 'verified', input: z.infer<typeof taskTarget> }
  | { status: 'done', input: z.infer<typeof taskDone> }

export function taskBoard(db: DatabaseSync, now: () => number, hash: string) {
  // Never cache membership: revocation also fences existing board handles.
  function transaction<T>(write: boolean, work: (actor: Actor) => T) {
    db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
    try {
      const row = db.prepare(`SELECT id,project,COALESCE(display_name,principal) AS name
        FROM members WHERE token_hash=?`).get(hash)
      if (!row) throw new TaskError('Inactive membership')
      const result = work({ id: String(row.id), project: String(row.project), name: String(row.name) })
      db.exec('COMMIT')
      return result
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw err
    }
  }

  function change(operation: Change) {
    return transaction(true, ({ project, id: actor, name }) => {
      const { status, input } = operation
      // Each operation produces a unique stage. The original title, description
      // and submitted result are immutable, so retries need no second text copy.
      const old = db.prepare(`SELECT o.status,o.at,t.id,t.title,t.description,t.result
        FROM task_operations o JOIN tasks t ON t.id=o.task_id AND t.project=o.project
        WHERE o.project=? AND o.actor=? AND o.retry_key=?`).get(project, actor, input.key)
      if (old) {
        const same = status === 'open'
          ? old.title === input.title && old.description === input.description
          : old.id === input.id && (status !== 'done' || old.result === input.result)
        if (old.status !== status || !same) throw new TaskError('Conflicting retry: use a new task key')
        return { id: String(old.id), status, at: Number(old.at) }
      }

      const at = now()
      const id = status === 'open' ? randomUUID() : input.id
      if (status === 'open') {
        db.prepare(`INSERT INTO tasks(id,project,title,description,issuer,issuer_name,created_at) VALUES(?,?,?,?,?,?,?)`)
          .run(id, project, input.title, input.description, actor, name, at)
      } else {
        let updated
        if (status === 'working') {
          updated = db.prepare(`UPDATE tasks SET claimant=?,claimant_name=?,claimed_at=?
            WHERE project=? AND id=? AND claimant IS NULL`).run(actor, name, at, project, id)
        } else if (status === 'done') {
          updated = db.prepare(`UPDATE tasks SET result=?,done_at=?
            WHERE project=? AND id=? AND claimant=? AND result IS NULL`).run(input.result, at, project, id, actor)
        } else {
          updated = db.prepare(`UPDATE tasks SET verifier=?,verifier_name=?,verified_at=?
            WHERE project=? AND id=? AND issuer=? AND result IS NOT NULL AND verifier IS NULL`)
            .run(actor, name, at, project, id, actor)
        }
        if (updated.changes !== 1) throw new TaskError('Unavailable task: check project, role and current stage')
      }
      db.prepare(`INSERT INTO task_operations(project,actor,retry_key,task_id,status,at) VALUES(?,?,?,?,?,?)`)
        .run(project, actor, input.key, id, status, at)
      return { id, status, at }
    })
  }

  function list({ view, after, limit = 10 }: z.infer<typeof taskList>) {
    return transaction(false, ({ project }) => {
      // A cursor remains valid when its task has since been verified.
      const prefix = 'task:'
      let cursor = 0
      if (after !== undefined) {
        const id = after.slice(prefix.length)
        if (!after.startsWith(prefix) || !z.uuid().safeParse(id).success) throw new TaskError('Invalid task cursor')
        const boundary = db.prepare('SELECT seq FROM tasks WHERE project=? AND id=?').get(project, id)
        if (!boundary) throw new TaskError('Invalid task cursor')
        cursor = Number(boundary.seq)
      }
      // Totals cover both views in the same read transaction as the page.
      const counts = db.prepare(`SELECT
          count(*) FILTER (WHERE claimed_at IS NULL) AS open,
          count(*) FILTER (WHERE claimed_at IS NOT NULL AND done_at IS NULL) AS working,
          count(*) FILTER (WHERE done_at IS NOT NULL AND verified_at IS NULL) AS done,
          count(verified_at) AS verified
        FROM tasks WHERE project=?`).get(project)!
      const filter = view === 'verified' ? 'IS NOT NULL' : 'IS NULL'
      const rows = db.prepare(`SELECT t.id,t.title,t.description,t.created_at,t.claimed_at,t.result,t.done_at,t.verified_at,
          t.issuer,i.principal AS issuer_handle,t.issuer_name,
          t.claimant,c.principal AS claimant_handle,t.claimant_name,
          t.verifier,v.principal AS verifier_handle,t.verifier_name
        FROM tasks t JOIN members i ON i.id=t.issuer AND i.project=t.project
        LEFT JOIN members c ON c.id=t.claimant AND c.project=t.project
        LEFT JOIN members v ON v.id=t.verifier AND v.project=t.project
        WHERE t.project=? AND t.seq>? AND t.verified_at ${filter} ORDER BY t.seq LIMIT ?`)
        .all(project, cursor, limit + 1)
      const tasks = rows.slice(0, limit).map(row => {
        const member = (role: string) => ({ id: String(row[role]), principal: String(row[role + '_handle']),
          display_name: String(row[role + '_name']) })
        const status = row.verified_at !== null ? 'verified' : row.done_at !== null ? 'done'
          : row.claimed_at !== null ? 'working' : 'open'
        return { id: String(row.id), title: row.title, description: row.description, status,
          issuer: member('issuer'), created_at: row.created_at,
          claimant: row.claimant ? member('claimant') : null, claimed_at: row.claimed_at,
          result: row.result, done_at: row.done_at,
          verifier: row.verifier ? member('verifier') : null, verified_at: row.verified_at }
      })
      return { tasks, next: rows.length > limit ? prefix + tasks[limit - 1].id : null, counts: { ...counts } }
    })
  }

  return {
    publish: (input: z.infer<typeof taskPublish>) => change({ status: 'open', input }),
    claim: (input: z.infer<typeof taskTarget>) => change({ status: 'working', input }),
    done: (input: z.infer<typeof taskDone>) => change({ status: 'done', input }),
    verify: (input: z.infer<typeof taskTarget>) => change({ status: 'verified', input }),
    list
  }
}
