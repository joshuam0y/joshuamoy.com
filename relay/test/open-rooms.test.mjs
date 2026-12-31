// The relay on this computer, nothing goes out. Needs miniflare: MINIFLARE=/path/to/node_modules/miniflare node --test relay/test/open-rooms.test.mjs
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { Miniflare, convertV4MiniflareOptions: options = (o) => o } = createRequire(import.meta.url)(process.env.MINIFLARE ?? 'miniflare');
const script = fileURLToPath(new URL('../src/index.js', import.meta.url)), wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const make = () => new Miniflare(options({ modules: true, scriptPath: script, compatibilityDate: '2026-01-01', durableObjects: { ROOMS: { className: 'Room', useSQLite: true }, LOBBY: { className: 'Lobby', useSQLite: true } } }));
let mf; before(() => { mf = make(); }); after(() => mf.dispose());
let ip = 1;
async function open(path, { from = `10.0.0.${ip++}`, origin = 'https://joshuamoy.com' } = {}) {
  const res = await mf.dispatchFetch(`https://joshuamoy.com/relay/pocket/${path}`, { headers: { Upgrade: 'websocket', Origin: origin, 'CF-Connecting-IP': from, 'X-Stranger': '0' } });
  const ws = res.webSocket; if (!ws) return { status: res.status };
  const c = { heard: [], closed: null, say: (t) => ws.send(t), close: () => ws.close(1000), last: () => c.heard.at(-1) };
  ws.addEventListener('message', (e) => c.heard.push(e.data)); ws.addEventListener('close', (e) => { c.closed = e.code; }); ws.accept(); await wait(); return c;
}
const key = (c) => c.repeat(32), host = (code, k = 'a', o) => open(`${code}?host=${key(k)}`, o), about = (v) => `about=${encodeURIComponent(JSON.stringify(v))}`;
const list = async (h) => { h.say('list'); await wait(); return JSON.parse(h.last().slice(6)); };
const show = async (h, on = true, game = 'karts', people = 2) => { h.say(`open ${JSON.stringify({ on, game, people })}`); await wait(); };

test('phones and big screens talk as before', async () => {
  const h = await host('ROOM1'), p = await open(`ROOM1?${about({ role: 'phone', id: 'dad' })}`), n = h.heard[0].match(/^\+(\d+)\|/)[1];
  assert.equal(h.heard[0], `+${n}|{"role":"phone","id":"dad"}`); assert.equal(p.heard[0], 'open');
  p.say('hello | 1'); await wait(); assert.equal(h.last(), `${n}|hello | 1`); h.say(`${n}|you`); await wait(); assert.equal(p.last(), 'you');
  h.say('ping'); await wait(); assert.equal(h.last(), 'pong'); p.close(); await wait(); assert.equal(h.last(), `-${n}`);
  assert.equal((await open(`NOBODY?${about({})}`)).closed, 4404); assert.equal((await host('ROOM1', 'b')).closed, 4409); h.close(); await wait();
});
test('a room is only in the list when its host opens it, without its code', async () => {
  const h = await host('SECRET'), other = await host('OTHER1'); h.say('open?'); await wait(); assert.equal(h.last(), 'open!');
  assert.deepEqual(await list(other), []); await show(h); assert.equal(h.last(), 'open ok');
  const [r, ...more] = await list(other); assert.deepEqual([r.game, r.people, more.length, Object.keys(r).length], ['karts', 2, 0, 3]); assert.ok(!JSON.stringify(other.heard).includes('SECRET')); assert.deepEqual(await list(h), [], 'not your own');
  await show(h, false); assert.deepEqual(await list(other), []); await show(h, true, 'golf', 8); assert.deepEqual(await list(other), [], 'full');
  await show(h); h.close(); await wait(150); assert.deepEqual(await list(other), [], 'gone with its host'); other.close();
});
test('who comes in by the list is marked, whatever they say, and cannot be a host', async () => {
  const h = await host('MARKED'), other = await host('OTHER2'); await show(h); const [{ id }] = await list(other);
  const s = await open(`open/${id}?${about({ role: 'phone', id: 'x', stranger: false })}`); assert.equal(s.heard[0], 'open'); assert.equal(JSON.parse(h.last().split('|')[1]).stranger, true);
  assert.equal((await open(`open/${id}?host=${key('c')}`)).closed, 4400); assert.equal((await open(`open/${'z'.repeat(16)}?${about({})}`)).closed, 4404);
  await show(h, false); const again = await open(`open/${id}?${about({})}`); assert.equal(again.closed, null, 'who was let in finds back; the host decides');
  h.close(); await wait(150); assert.equal((await open(`open/${id}?${about({})}`)).closed, 4404);
  const back = await host('MARKED'); await show(back); assert.equal((await list(other))[0].id, id, 'the same host has the same id'); back.close(); other.close(); await wait(150);
});
test('nonsense is not listed', async () => {
  const h = await host('BAD123'), other = await host('OTHER3');
  for (const bad of ['open', 'open {', 'open {"on":true,"game":"Rude words","people":2}', 'open {"on":true,"game":"karts","people":99}', 'open {"on":"yes","game":"karts","people":2}']) h.say(bad);
  await wait(); assert.deepEqual(await list(other), []); assert.equal((await open('BAD123?host=' + key('a'), { origin: 'https://evil.example' })).status, 403); h.close(); other.close();
});
test('limits: rooms and tries of one address, strangers in a room, and what one of them sends', async () => {
  const from = '10.9.9.9', hosts = []; for (let i = 0; i < 4; i++) { hosts.push(await host(`MANY${i}`, 'a', { from })); await show(hosts[i]); }
  assert.deepEqual(hosts.map((h) => h.last()), ['open ok', 'open ok', 'open ok', 'open no']);
  const other = await host('OTHER4'), [{ id }] = await list(other), tries = []; for (let i = 0; i < 14; i++) tries.push((await open(`open/${id}?${about({})}`, { from: '10.8.8.8' })).closed);
  assert.equal(tries.filter((c) => c === null).length, 8, 'eight strangers'); assert.ok(tries.slice(8).every((c) => c === 4429));
  for (const h of hosts) h.close(); await wait(150);
  const h = await host('FLOOD1'); await show(h); const s = await open(`open/${(await list(other))[0].id}?${about({})}`); for (let i = 0; i < 500; i++) try { s.say('x'); } catch { break; } await wait(200); assert.equal(s.closed, 4429); assert.equal(h.closed, null);
  const friend = await open(`FLOOD1?${about({})}`); for (let i = 0; i < 500; i++) friend.say('x'); await wait(200); assert.equal(friend.closed, null, 'friends are as before');
  const asks = other.heard.length; for (let i = 0; i < 40; i++) other.say('list'); await wait(200); assert.ok(other.heard.length - asks <= 7); h.close(); other.close();
});
