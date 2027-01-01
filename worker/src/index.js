import { goals } from "./goals.js";

// Serves each project at joshuamoy.com/<name>/ while it stays hosted where it is.
const PAGES = "https://joshuam0y.github.io";

// GitHub Pages projects. They use relative links, so they work under any path as they are.
const PAGES_SITES = {
  pocketsports: "pocket-sports",
  mlb: "mlb-player-props",
  nfl: "joshua-moy-expert-nfl-picks",
  lyfe: "gameoflyfe",
  sustainability: "sustainability-network",
  "sustainability-news": "sustainable-ai-weekly-monitor",
  mbta: "MBTA-Line-Recovery",
  climatejobs: "conservation-climate-jobs",
  costcalculator: "lcca-calculator",
};

// Vercel apps. They expect to be at the top of a domain, so `roots` lists the
// top-level paths they use, which get the app's name put in front.
// `extra` is for the few places that need their own fix.
const APPS = {
  nbamantle: {
    from: "https://nba-deployment.vercel.app",
    roots: "assets|api|Basketball\\.svg|photo-credits\\.html",
    extra: (t, at) => t.replaceAll('"player-images.json"', `"${at.slice(1)}/player-images.json"`),
  },
  lyricless: {
    from: "https://lyricless.vercel.app",
    roots: "_next|_vercel|api|favicon\\.ico",
    // Next.js keeps the page's address in "c"; the stats script is listed as "<hex>/script.js"
    extra: (t, at) =>
      t
        .replaceAll('\\"c\\":[\\"\\",\\"\\"]', `\\"c\\":[\\"\\",\\"${at.slice(1)}\\",\\"\\"]`)
        .replace(/"([0-9a-f]{16}\/)/g, `"${at.slice(1)}/$1`),
  },
  budgetball: {
    from: "https://nba-budget-ball.vercel.app",
    roots: "assets|_vercel|vite\\.svg|all_nba_filtered\\.csv|current_nba_filtered\\.csv|[1-4]\\.mp3",
    // Share text says "Play: <address>"
    extra: (t, at) => t.replaceAll('window.location.origin:""', `window.location.origin+"${at}":""`),
  },
  clouttycoon: { from: "https://clout-tycoon.vercel.app", roots: "assets|favicon\\.svg" },
};

// Other names that lead to the same project
const ALIASES = { mantle: "nbamantle", phonesports: "pocketsports" };
const OLD_HOSTS = {
  "mantle.joshuamoy.com": "nbamantle",
  "lyricless.joshuamoy.com": "lyricless",
  "budgetball.joshuamoy.com": "budgetball",
  "clouttycoon.joshuamoy.com": "clouttycoon",
};
const SITE = "https://joshuamoy.com";
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : null);

export function route(url) {
  const old = own(OLD_HOSTS, url.hostname);
  if (old) return { redirect: `${SITE}/${old}${url.pathname}${url.search}` };
  const [, name = "", rest] = url.pathname.match(/^\/([^/]+)(\/.*)?$/) || [];
  const alias = own(ALIASES, name);
  if (alias) return { redirect: `${url.origin}/${alias}${rest || "/"}${url.search}` };
  const app = own(APPS, name);
  const repo = own(PAGES_SITES, name);
  if (!app && !repo) return null;
  if (!rest) return { redirect: `${url.origin}/${name}/${url.search}` };
  return { from: app ? app.from : `${PAGES}/${repo}`, at: `/${name}`, rest, app };
}

export function rewrite(text, app, at) {
  // A quote, backtick, bracket or template value, then /<root> as a whole path segment
  const out = text.replace(new RegExp(`(["'\`(}])/(?=(?:${app.roots})(?:[/"'\`?)\\\\]|$))`, "g"), `$1${at}/`);
  return app.extra ? app.extra(out, at) : out;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const g = url.pathname.match(/^\/goaltracker\/api\/([a-z]+)$/);
    if (g) return goals(req, env, g[1]);
    const r = route(url);
    if (!r) return fetch(req); // everything else is the normal site
    if (r.redirect) return new Response(null, { status: 302, headers: { Location: r.redirect } });

    const target = r.from + r.rest + url.search;
    const out = new Request(target, req);
    out.headers.delete("Cookie");
    if (r.app) out.headers.delete("If-None-Match");
    // The apps should see a request from their own address
    if (out.headers.get("Origin") === url.origin) out.headers.set("Origin", new URL(target).origin);
    let res = await fetch(out, { redirect: "manual" });
    // While the project moves to its new name, use the old one
    if (res.status === 404 && r.at === "/pocketsports" && /^(GET|HEAD)$/.test(req.method))
      res = await fetch(new Request(target.replace("/pocket-sports/", "/phone-sports/"), out), { redirect: "manual" });

    const headers = new Headers(res.headers);
    const loc = headers.get("Location");
    if (loc) {
      const abs = new URL(loc, target).href;
      if (abs.startsWith(r.from)) headers.set("Location", url.origin + r.at + abs.slice(r.from.length));
    }
    const type = headers.get("Content-Type") || "";
    if (type.includes("text/html")) headers.append("Link", `<${url.origin}${r.at}${r.rest}>; rel="canonical"`);
    const init = { status: res.status, statusText: res.statusText, headers };
    if (!r.app || req.method !== "GET" || !res.ok || !/html|javascript|css|x-component/.test(type)) return new Response(res.body, init);
    for (const h of ["Content-Length", "Content-Encoding", "ETag"]) headers.delete(h);
    return new Response(rewrite(await res.text(), r.app, r.at), init);
  },
};
