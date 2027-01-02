// A stand-in for Cloudflare D1 that keeps everything in memory, for the tests.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, createHmac } from 'node:crypto';
export const KEY = 'test key', CODE = 'my own code';
export const sha = (s) => createHash('sha256').update(s).digest('hex');
export function setup() {
  const sql = new DatabaseSync(':memory:');
  for (const f of ['goals.sql', 'friends.sql']) sql.exec(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
  // node:sqlite does not take ?1 twice, so each one is written out
  const prepare = (raw, given = []) => { const args = /\?\d/.test(raw) ? [] : given, q = raw.replace(/\?(\d)/g, (_, n) => (args.push(given[n - 1]), '?')); return {
    bind: (...a) => prepare(raw, a),
    first: async () => sql.prepare(q).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(q).all(...args) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
  }; };
  const env = { GOALS_KEY: KEY, GOALS_CODE: createHmac('sha256', KEY).update(`code ${CODE}`).digest('hex'), GOALS: { prepare, batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; } } };
  const invite = (token, who = null, until = Date.now() + 1e6) => sql.prepare('INSERT INTO invites VALUES (?, ?, ?)').run(sha(token), who, until);
  return { sql, env, invite };
}
