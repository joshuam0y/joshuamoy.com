// One Room per game code. A big screen ("host") and its phones each open a WebSocket, and the room passes text between them.
// To the host, every line starts with the phone's number: "+3|{about}" joined, "-3" left, "3|text" said something.
// From the host, "3|text" goes to phone 3 and "-3" hangs up on it. Phones just send and get text.
import { DurableObject } from "cloudflare:workers";

const HOMES = /^https:\/\/(joshuamoy\.com|joshuam0y\.github\.io)$|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
const MOST_GUESTS = 24;
const MOST_TEXT = 65536;

export default {
  async fetch(req, env) {
    const code = new URL(req.url).pathname.match(/^\/relay\/pocket\/([A-Z0-9]{4,12})$/)?.[1];
    if (!code) return new Response("Not found", { status: 404 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("WebSocket only", { status: 426 });
    if (!HOMES.test(req.headers.get("Origin") ?? "")) return new Response("Not allowed", { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Answered without waking the room, so quiet connections stay open for free.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  live(tag) { return this.ctx.getWebSockets(tag).filter((ws) => ws.readyState === 1); }

  async fetch(req) {
    const q = new URL(req.url).searchParams;
    const [client, server] = Object.values(new WebSocketPair());
    const refuse = (code, why) => { server.accept(); server.close(code, why); return new Response(null, { status: 101, webSocket: client }); };
    const key = q.get("host");
    if (key !== null) {
      if (!/^[a-z0-9]{16,64}$/.test(key)) return refuse(4400, "key");
      const old = this.live("host");
      if (old.some((ws) => ws.deserializeAttachment().key !== key)) return refuse(4409, "taken");
      for (const ws of [...old, ...this.live("guest")]) ws.close(4410, "replaced"); // the phones come back by themselves
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment({ key });
    } else {
      const [host] = this.live("host");
      const about = q.get("about") ?? "{}";
      if (!host) return refuse(4404, "no host");
      if (about.length > 500 || this.live("guest").length >= MOST_GUESTS) return refuse(4429, "full");
      const n = 1 + Math.floor(Math.random() * 1e9);
      this.ctx.acceptWebSocket(server, ["guest", `n${n}`]);
      server.serializeAttachment({ n });
      host.send(`+${n}|${about}`);
      server.send("open");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, text) {
    if (typeof text !== "string" || text.length > MOST_TEXT) return;
    const { n } = ws.deserializeAttachment();
    if (n) { this.live("host")[0]?.send(`${n}|${text}`); return; }
    const [, bye, to, , body] = text.match(/^(-?)(\d+)(\|([\s\S]*))?$/) ?? [];
    const guest = to && this.live(`n${to}`)[0];
    if (!guest) return;
    if (bye) guest.close(4000, "closed");
    else guest.send(body ?? "");
  }

  webSocketClose(ws) {
    try { ws.close(); } catch { /* already closed */ }
    const { n } = ws.deserializeAttachment();
    if (n) this.live("host")[0]?.send(`-${n}`);
    else if (!this.live("host").length) for (const g of this.live("guest")) g.close(4410, "host left");
  }

  webSocketError(ws) { this.webSocketClose(ws); }
}
