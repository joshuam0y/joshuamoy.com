// The data behind joshuamoy.com/goaltracker/. The page is public and empty; everything in it comes from here, after the right code.
// The code itself is not in this repository: GOALS_CODE is a keyed hash of it, made with GOALS_KEY. Both are Worker secrets.
const PATH = /^(goals|entries|asks|meta)\/[A-Za-z0-9_-]{1,40}$/;
const HOURS = 12, PER_PERSON = 8, PER_DAY = 100; // wrong codes: in 15 minutes from one address, and in a day from everybody
const text = new TextEncoder(), hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

async function keyed(env, words) {
  const key = await crypto.subtle.importKey("raw", text.encode(env.GOALS_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, text.encode(words)));
}
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/** null when the code is right, otherwise the answer to send. */
async function wrongCode(req, env, code) {
  const now = Date.now(), who = await keyed(env, `address ${req.headers.get("CF-Connecting-IP") || ""}`), db = env.GOALS;
  await db.prepare("DELETE FROM tries WHERE at < ?").bind(now - 864e5).run();
  const { mine, all } = await db.prepare("SELECT COALESCE(SUM(who = ? AND at > ?), 0) AS mine, COUNT(*) AS \"all\" FROM tries").bind(who, now - 9e5).first();
  if (mine >= PER_PERSON || all >= PER_DAY) return reply({ error: "Too many wrong codes. Try again later." }, 429);
  if (typeof code === "string" && code.length < 100 && same(await keyed(env, `code ${code.trim().toLowerCase()}`), env.GOALS_CODE)) return null;
  await db.prepare("INSERT INTO tries (who, at) VALUES (?, ?)").bind(who, now).run();
  return reply({ error: "That is not the code." }, 403);
}
async function docs(db) {
  const { results } = await db.prepare("SELECT path, body FROM docs").all();
  return Object.fromEntries(results.map((r) => [r.path, JSON.parse(r.body)]));
}

const dayOf = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(ms);
/** Time in social apps, from the phone saying "opened" and "closed". Going straight from one app to another can send
 * the new app's "opened" before the old one's "closed", so a close right after an open only counts if nothing else follows it. */
export function timed(goal, event, now) {
  const g = { ...goal, minutes: { ...goal.minutes } }, { from = 0, maybe = 0 } = goal.timer || {};
  const add = (to) => { const d = dayOf(from); g.minutes[d] = Math.round(((g.minutes[d] || 0) + Math.min(60, Math.max(0, to - from) / 6e4)) * 100) / 100; };
  if (event === "opened") { if (from) add(maybe || now); g.timer = { from: now, maybe: 0 }; }
  else if (from && !maybe && now - from < 4000) g.timer = { from, maybe: now };
  else { if (from) add(now); g.timer = { from: 0, maybe: 0 }; }
  return g;
}

export async function goals(req, env, name) {
  const db = env.GOALS, now = Date.now();
  if (!db || !env.GOALS_KEY || !env.GOALS_CODE) return reply({ error: "Not set up." }, 503);
  let body = {};
  if (req.method === "POST") {
    const raw = await req.text(); if (raw.length > 200000) return reply({ error: "Too long." }, 413);
    try { body = JSON.parse(raw); } catch { return reply({ error: "Not readable." }, 400); }
    if (!body || typeof body !== "object") return reply({ error: "Not readable." }, 400);
  } else if (!(req.method === "GET" && name === "docs")) return reply({ error: "Not here." }, 405);

  if (name === "open") {
    const no = await wrongCode(req, env, body.code); if (no) return no;
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    await db.batch([db.prepare("DELETE FROM visits WHERE until < ?").bind(now), db.prepare("INSERT INTO visits (token, until) VALUES (?, ?)").bind(await keyed(env, `visit ${token}`), now + HOURS * 36e5)]);
    return reply({ token, docs: await docs(db) });
  }
  if (name === "miles") { // from the phone, once a day: the total since January 1
    const no = await wrongCode(req, env, body.code); if (no) return no;
    const miles = Math.round(parseFloat(String(body.miles).replace(/,/g, "")) * 100) / 100;
    if (!(miles >= 0 && miles < 20000)) return reply({ error: "That is not a number of miles." }, 400);
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);
    const done = await db.prepare("UPDATE docs SET body = json_patch(body, ?) WHERE path = 'goals/g7'").bind(JSON.stringify({ readings: { [day]: miles } })).run();
    return done.meta.changes ? reply({ ok: true, miles: miles.toFixed(2) }) : // as text: the iPhone writes the number 0.2 as 0.20000000000000001
      reply({ error: "There is no goal for miles." }, 404);
  }
  if (name === "opened" || name === "closed") { // from the phone, when a social app opens or closes
    const no = await wrongCode(req, env, body.code); if (no) return no;
    for (let i = 0; i < 6; i++) { // two can arrive together, so only save over what was read
      const row = await db.prepare("SELECT body FROM docs WHERE path = 'goals/g13'").first();
      if (!row) return reply({ error: "There is no goal for social media." }, 404);
      const next = timed(JSON.parse(row.body), name, now);
      const done = await db.prepare("UPDATE docs SET body = ? WHERE path = 'goals/g13' AND body = ?").bind(JSON.stringify(next), row.body).run();
      if (done.meta.changes) return reply({ ok: true, message: `${Math.round(next.minutes[dayOf(now)] || 0)} of ${next.target} minutes today` });
    }
    return reply({ error: "Busy. Try again." }, 503);
  }
  if (name === "person") { // from a button on the phone: one more new person today
    const no = await wrongCode(req, env, body.code); if (no) return no;
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now), at = `$.marks."${day}"`;
    const row = await db.prepare("UPDATE docs SET body = json_set(body, ?1, COALESCE(json_extract(body, ?1), 0) + 1) WHERE path = 'goals/g12' RETURNING body").bind(at).first();
    if (!row) return reply({ error: "There is no goal for new people." }, 404);
    const { marks, target } = JSON.parse(row.body), d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // back to Monday
    let week = 0; for (let i = 0; i < 7; i++) { week += Math.max(0, marks[d.toISOString().slice(0, 10)] || 0); d.setUTCDate(d.getUTCDate() + 1); }
    return reply({ ok: true, message: `${marks[day]} today, ${week} of ${target} this week` });
  }

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer /, "");
  if (!/^[0-9a-f]{64}$/.test(token) || !(await db.prepare("SELECT 1 FROM visits WHERE token = ? AND until > ?").bind(await keyed(env, `visit ${token}`), now).first())) return reply({ error: "Enter the code again." }, 401);
  if (name === "docs") return reply({ docs: await docs(db) });
  if (name === "write") {
    const ops = Array.isArray(body.ops) ? body.ops : [];
    if (!ops.length || ops.length > 20 || ops.some((o) => !PATH.test(o?.path) || !["set", "merge", "delete"].includes(o.op) || (o.op !== "delete" && (!o.data || typeof o.data !== "object" || Array.isArray(o.data))))) return reply({ error: "Not readable." }, 400);
    await db.batch(ops.map((o) => o.op === "delete" ? db.prepare("DELETE FROM docs WHERE path = ?").bind(o.path)
      : o.op === "set" ? db.prepare("INSERT INTO docs (path, body) VALUES (?1, ?2) ON CONFLICT (path) DO UPDATE SET body = ?2").bind(o.path, JSON.stringify(o.data))
      : db.prepare("UPDATE docs SET body = json_patch(body, ?) WHERE path = ?").bind(JSON.stringify(o.data), o.path)));
    return reply({ ok: true });
  }
  return reply({ error: "Not here." }, 404);
}
