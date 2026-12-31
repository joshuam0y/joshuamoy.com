// One Room per game code. A big screen ("host") and its phones each open a WebSocket, and the room passes text between them.
// To the host, every line starts with the phone's number: "+3|{about}" joined, "-3" left, "3|text" said something.
// From the host, "3|text" goes to phone 3 and "-3" hangs up on it. Phones just send and get text.
// Open rooms: a host that asks "open?" hears "open!". It may then say 'open {"on":true,"game":"karts","people":3}', and "list" for the
// rooms others opened. The list never shows a room's code, only a made-up id. Whoever comes in by that id (/relay/pocket/open/{id}) is
// marked as a stranger here, where they cannot change it; the host decides about them.
import { DurableObject } from "cloudflare:workers";

const HOMES = /^https:\/\/(joshuamoy\.com|joshuam0y\.github\.io)$|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
const MOST_GUESTS = 24;
const MOST_TEXT = 65536;
const MOST_STRANGERS = 8, MOST_OPEN = 40, MOST_EACH = 3, SHOWN = 12; // in one room; rooms in the list; of one address; told at once
const FRESH = 150000; // ms: a host says every minute that its room is still there

/** So often in a row, and then again every so many ms. In memory only. */
class Limits {
  all = new Map();
  ok(key, burst, every, now = Date.now()) {
    if (this.all.size > 5000) this.all.clear();
    const l = this.all.get(key) ?? { left: burst, at: now };
    l.left = Math.min(burst, l.left + (now - l.at) / every); l.at = now; this.all.set(key, l);
    if (l.left < 1) return false;
    l.left--; return true;
  }
}
const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => (b % 36).toString(36)).join("").slice(0, 16);
/** Somebody's address, never kept as it is. IPv6: the first half, the rest changes all the time. */
const whoIs = (req) => { const ip = req.headers.get("CF-Connecting-IP") ?? ""; return hash(`pocket ${ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip}`); };
const refuse = (code, why) => { const [client, server] = Object.values(new WebSocketPair()); server.accept(); server.close(code, why); return new Response(null, { status: 101, webSocket: client }); };

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname, id = path.match(/^\/relay\/pocket\/open\/([a-z0-9]{16})$/)?.[1];
    let code = path.match(/^\/relay\/pocket\/([A-Z0-9]{4,12})$/)?.[1];
    if (!code && !id) return new Response("Not found", { status: 404 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("WebSocket only", { status: 426 });
    if (!HOMES.test(req.headers.get("Origin") ?? "")) return new Response("Not allowed", { status: 403 });
    const who = await whoIs(req), headers = new Headers(req.headers);
    headers.set("X-Who", who); headers.set("X-Stranger", id ? "1" : "0");
    if (id) {
      const found = await env.LOBBY.get(env.LOBBY.idFromName("all")).where(id, who);
      if (!found.code) return refuse(found.busy ? 4429 : 4404, found.busy ? "too often" : "not open");
      code = found.code;
    }
    headers.set("X-Code", code);
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(req, { headers }));
  },
};

/** The one list of open rooms. Entries go when their host goes, and by themselves when nothing is heard. */
export class Lobby extends DurableObject {
  limits = new Limits();
  async rooms() {
    const all = await this.ctx.storage.list({ prefix: "room:" }), old = [...all].filter(([, r]) => Date.now() - r.at > FRESH).map(([k]) => k);
    if (old.length) await this.ctx.storage.delete(old);
    return [...all.values()].filter((r) => Date.now() - r.at <= FRESH);
  }
  async set(room) {
    const others = (await this.rooms()).filter((r) => r.id !== room.id);
    if (room.on && (others.length >= MOST_OPEN || others.filter((r) => r.who === room.who).length >= MOST_EACH)) return false;
    await this.ctx.storage.put(`room:${room.id}`, { ...room, at: Date.now() });
    return true;
  }
  async remove(id) { await this.ctx.storage.delete(`room:${id}`); }
  async list(id, who) {
    if (!this.limits.ok(`list ${who}`, 10, 3000)) return null;
    return (await this.rooms()).filter((r) => r.on && r.id !== id && r.people < 8).sort((a, b) => b.at - a.at).slice(0, SHOWN).map((r) => ({ id: r.id, game: r.game, people: r.people }));
  }
  async where(id, who) {
    if (!this.limits.ok(`join ${who}`, 12, 5000)) return { busy: true };
    return { code: (await this.rooms()).find((r) => r.id === id)?.code ?? null };
  }
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.limits = new Limits();
    // Answered without waking the room, so quiet connections stay open for free.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  live(tag) { return this.ctx.getWebSockets(tag).filter((ws) => ws.readyState === 1); }

  async fetch(req) {
    const q = new URL(req.url).searchParams;
    const [client, server] = Object.values(new WebSocketPair());
    const key = q.get("host"), stranger = req.headers.get("X-Stranger") === "1", code = req.headers.get("X-Code");
    if (stranger && key !== null) return refuse(4400, "key");
    if (key !== null) {
      if (!/^[a-z0-9]{16,64}$/.test(key)) return refuse(4400, "key");
      const old = this.live("host");
      if (old.some((ws) => ws.deserializeAttachment().key !== key)) return refuse(4409, "taken");
      for (const ws of [...old, ...this.live("guest")]) ws.close(4410, "replaced"); // the phones come back by themselves
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment({ key, code, who: req.headers.get("X-Who"), id: await hash(`${code} ${key}`) }); // the same id when this host comes back
    } else {
      const [host] = this.live("host");
      let about = q.get("about") ?? "{}";
      if (!host) return refuse(4404, "no host");
      if (about.length > 500 || this.live("guest").length >= MOST_GUESTS) return refuse(4429, "full");
      if (stranger) {
        if (this.live("stranger").length >= MOST_STRANGERS) return refuse(4429, "full");
        try { const a = JSON.parse(about); about = JSON.stringify({ ...(a && typeof a === "object" && !Array.isArray(a) && a), stranger: true }); } catch { return refuse(4400, "about"); }
      }
      const n = 1 + Math.floor(Math.random() * 1e9);
      this.ctx.acceptWebSocket(server, ["guest", `n${n}`, ...(stranger ? ["stranger"] : [])]);
      server.serializeAttachment({ n, ...(stranger && { stranger }) });
      host.send(`+${n}|${about}`);
      server.send("open");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, text) {
    if (typeof text !== "string" || text.length > MOST_TEXT) return;
    const { n, stranger, ...host } = ws.deserializeAttachment();
    if (stranger && (text.length > 4096 || !this.limits.ok(n, 300, 10))) { ws.close(4429, "too much"); return; }
    if (!n && /^(open|list)/.test(text)) return this.lobby(ws, host, text);
    if (n) { this.live("host")[0]?.send(`${n}|${text}`); return; }
    const [, bye, to, , body] = text.match(/^(-?)(\d+)(\|([\s\S]*))?$/) ?? [];
    const guest = to && this.live(`n${to}`)[0];
    if (!guest) return;
    if (bye) guest.close(4000, "closed");
    else guest.send(body ?? "");
  }

  /** What a host says about open rooms. */
  async lobby(ws, { id, code, who }, text) {
    if (text === "open?") return ws.send("open!");
    if (!id || !this.limits.ok("lobby", 6, 1500)) return; // a host from before this was here comes back with an id
    const all = this.env.LOBBY.get(this.env.LOBBY.idFromName("all"));
    if (text === "list") { const rooms = await all.list(id, who); if (rooms) ws.send(`rooms ${JSON.stringify(rooms)}`); return; }
    let r; try { r = JSON.parse(text.slice(5)); } catch { return; }
    if (typeof r?.on !== "boolean" || !/^[a-z]{2,16}$/.test(r.game) || !Number.isInteger(r.people) || r.people < 0 || r.people > 8) return;
    const on = await all.set({ id, code, who, on: r.on, game: r.game, people: r.people });
    if (!this.live("host").includes(ws)) return all.remove(id); // gone in the meantime
    ws.send(on ? "open ok" : "open no");
  }

  async webSocketClose(ws) {
    try { ws.close(); } catch { /* already closed */ }
    const { n } = ws.deserializeAttachment();
    if (n) this.live("host")[0]?.send(`-${n}`);
    else if (!this.live("host").length) {
      for (const g of this.live("guest")) g.close(4410, "host left");
      const { id } = ws.deserializeAttachment(); if (id) await this.env.LOBBY.get(this.env.LOBBY.idFromName("all")).remove(id);
    }
  }

  webSocketError(ws) { return this.webSocketClose(ws); }
}
