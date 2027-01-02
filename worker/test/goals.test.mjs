// node --test worker/test/goals.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { goals } from '../src/goals.js';
import { setup, CODE } from './fake.mjs';

const A = 'a'.repeat(32), B = 'b'.repeat(32), PASS = 'Correct Horse 9';
function start() {
  const s = setup();
  s.sql.prepare("INSERT INTO docs VALUES ('goals/g7', ?)").run(JSON.stringify({ title: 'Secret of Joshua', kind: 'num' }));
  s.call = async (name, body, token, ip = '1.1.1.1') => {
    const r = await goals(new Request(`https://x/goaltracker/api/${name}`, { method: body ? 'POST' : 'GET', headers: { 'CF-Connecting-IP': ip, ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }), s.env, name);
    return { status: r.status, ...(await r.json()) };
  };
  return s;
}
const set = (path, data) => ({ ops: [{ op: 'set', path, data }] });

test('Joshua still opens his page with only the code', async () => {
  const s = start(), r = await s.call('open', { code: ' My Own Code ' });
  assert.equal(r.status, 200); assert.equal(r.docs['goals/g7'].title, 'Secret of Joshua');
  assert.equal((await s.call('open', { code: 'nope' })).status, 403);
  assert.equal((await s.call('miles', { code: CODE, miles: '1.234' })).miles, '1.23');
  assert.equal(JSON.parse(s.sql.prepare("SELECT body FROM docs WHERE path = 'goals/g7'").get().body).title, 'Secret of Joshua');
});

test('a friend joins with an invite, once, and starts empty', async () => {
  const s = start(); s.invite(A);
  assert.equal((await s.call('join', { invite: B, name: 'sam', code: PASS })).status, 403);
  assert.equal((await s.call('invite', { invite: A })).name, '');
  assert.equal((await s.call('join', { invite: A, name: 'sam', code: 'short' })).status, 400);
  assert.equal((await s.call('join', { invite: A, name: '', code: PASS })).status, 400);
  const r = await s.call('join', { invite: A, name: 'Sam', code: PASS });
  assert.equal(r.status, 200); assert.deepEqual(r.docs, {}); assert.equal(r.name, 'sam');
  assert.equal((await s.call('join', { invite: A, name: 'tom', code: PASS })).status, 403, 'the link works once');
  s.invite(B, null, Date.now() - 1);
  assert.equal((await s.call('join', { invite: B, name: 'tom', code: PASS })).status, 403, 'too old');
  assert.ok(!JSON.stringify(s.sql.prepare('SELECT * FROM people').all()).includes(PASS), 'the password is not kept');
});

test('nobody sees or changes the page of somebody else', async () => {
  const s = start(); s.invite(A); s.invite(B);
  const sam = await s.call('join', { invite: A, name: 'sam', code: PASS }), tom = await s.call('join', { invite: B, name: 'tom', code: PASS + '!' }), me = await s.call('open', { code: CODE });
  for (const [who, t] of [['sam', sam], ['tom', tom]]) {
    assert.equal((await s.call('write', set('goals/g7', { title: who }), t.token)).status, 200);
    assert.equal((await s.call('write', { ops: [{ op: 'merge', path: 'goals/g7', data: { n: 1 } }] }, t.token)).status, 200);
  }
  assert.deepEqual((await s.call('docs', null, sam.token)).docs, { 'goals/g7': { title: 'sam', n: 1 } });
  assert.deepEqual((await s.call('docs', null, me.token)).docs['goals/g7'], { title: 'Secret of Joshua', kind: 'num' });
  await s.call('write', { ops: [{ op: 'delete', path: 'goals/g7' }] }, sam.token);
  assert.deepEqual((await s.call('docs', null, tom.token)).docs, { 'goals/g7': { title: 'tom', n: 1 } });
  assert.ok((await s.call('docs', null, me.token)).docs['goals/g7']);
  await s.call('write', { ops: [{ op: 'delete', path: 'goals/g7' }] }, me.token);
  assert.ok((await s.call('docs', null, tom.token)).docs['goals/g7'], 'and Joshua does not change theirs');
});

test('names and passwords only open their own page', async () => {
  const s = start(); s.invite(A); await s.call('join', { invite: A, name: 'sam', code: PASS });
  assert.equal((await s.call('open', { name: 'SAM ', code: PASS })).name, 'sam');
  for (const b of [{ name: 'sam', code: CODE }, { code: PASS }, { name: 'tom', code: PASS }, { name: ' ', code: CODE }, { name: {}, code: CODE }, { name: null, code: CODE }, { name: 'sam', code: PASS.toLowerCase() }]) assert.equal((await s.call('open', b, null, JSON.stringify(b))).status, 403, JSON.stringify(b));
  for (const t of ['', 'f'.repeat(64)]) assert.equal((await s.call('docs', null, t)).status, 401);
  for (let i = 0; i < 8; i++) await s.call('open', { name: 'sam', code: 'guess' + i }, null, '9.9.9.9');
  assert.equal((await s.call('open', { name: 'sam', code: PASS }, null, '9.9.9.9')).status, 429, 'guessing stops');
});

test('a taken name cannot be taken over, and a new password closes old visits', async () => {
  const s = start(); s.invite(A); s.invite(B); const old = await s.call('join', { invite: A, name: 'sam', code: PASS });
  assert.equal((await s.call('join', { invite: B, name: 'Sam', code: 'another one' })).status, 409);
  await s.call('write', set('goals/a', { title: 'kept' }), old.token);
  const C = 'c'.repeat(32); s.invite(C, 'sam'); assert.equal((await s.call('invite', { invite: C })).name, 'sam');
  const r = await s.call('join', { invite: C, name: 'somebody', code: 'a new password' });
  assert.equal(r.name, 'sam'); assert.equal(r.docs['goals/a'].title, 'kept');
  assert.equal((await s.call('docs', null, old.token)).status, 401);
  assert.equal((await s.call('open', { name: 'sam', code: PASS })).status, 403);
});

test('miles from a friend’s phone go to that friend', async () => {
  const s = start(); s.invite(A); const sam = await s.call('join', { invite: A, name: 'sam', code: PASS });
  assert.equal((await s.call('miles', { name: 'sam', code: PASS, miles: 3 })).status, 404, 'no miles goal yet');
  await s.call('write', set('goals/miles', { title: 'Walk', kind: 'num' }), sam.token);
  assert.equal((await s.call('miles', { name: 'sam', code: PASS, miles: 3.456 })).miles, '3.46');
  assert.deepEqual(Object.values((await s.call('docs', null, sam.token)).docs['goals/miles'].readings), [3.46]);
  assert.ok(!s.sql.prepare("SELECT body FROM docs WHERE path = 'goals/g7'").get().body.includes('readings'));
});
