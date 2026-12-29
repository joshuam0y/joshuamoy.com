const PAGES = "https://joshuam0y.github.io";
// joshuamoy.com/<path>/ -> GitHub Pages project
export const PATHS = {
  pocketsports: "phone-sports",
  mlb: "mlb-player-props",
  nfl: "joshua-moy-expert-nfl-picks",
  lyfe: "gameoflyfe",
  sustainability: "sustainability-network",
  "sustainability-news": "sustainable-ai-weekly-monitor",
};
// <name>.joshuamoy.com -> Vercel app
export const HOSTS = {
  "mantle.joshuamoy.com": "https://nba-deployment.vercel.app",
  "lyricless.joshuamoy.com": "https://lyricless.vercel.app",
  "budgetball.joshuamoy.com": "https://nba-budget-ball.vercel.app",
  "clouttycoon.joshuamoy.com": "https://clout-tycoon.vercel.app",
};

export function route(url) {
  if (HOSTS[url.hostname]) return { from: HOSTS[url.hostname], to: url.origin, rest: url.pathname };
  const [, name, rest] = url.pathname.match(/^\/([^/]+)(\/.*)?$/) || [];
  const repo = Object.hasOwn(PATHS, name || "") ? PATHS[name] : null;
  if (!repo) return null;
  if (!rest) return { redirect: `${url.origin}/${name}/${url.search}` };
  return { from: `${PAGES}/${repo}`, to: `${url.origin}/${name}`, rest };
}

export default {
  async fetch(req) {
    const url = new URL(req.url);
    const r = route(url);
    if (!r) return fetch(req); // everything else is the normal site
    if (r.redirect) return Response.redirect(r.redirect, 301);

    const target = r.from + r.rest + url.search;
    const out = new Request(target, req);
    out.headers.delete("Cookie");
    // The apps should see a request from their own address
    if (out.headers.get("Origin") === url.origin) out.headers.set("Origin", new URL(target).origin);
    const res = await fetch(out, { redirect: "manual" });

    const headers = new Headers(res.headers);
    const loc = headers.get("Location");
    if (loc) {
      const abs = new URL(loc, target).href;
      if (abs.startsWith(r.from)) headers.set("Location", r.to + abs.slice(r.from.length));
    }
    if ((headers.get("Content-Type") || "").includes("text/html")) headers.append("Link", `<${r.to}${r.rest}>; rel="canonical"`);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  },
};
