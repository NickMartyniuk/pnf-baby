import { DurableObject } from "cloudflare:workers";

const VARIANTS = ["a", "b", "c"];

const BOT_RE =
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|applebot|googlebot|bingbot|gptbot|claudebot|anthropic|perplexity|curl|wget|python-requests|httpie|scrapy/i;

const appStoreLink = (variant) =>
  `https://apps.apple.com/app/apple-store/id6843338609?pt=128320774&ct=web_v_${variant}&mt=8`;

const isVariant = (value) => VARIANTS.includes(value);
const isBot = (request) => BOT_RE.test(request.headers.get("user-agent") || "");

// Anonymous totals per homepage version. Nothing about the visitor is stored.
export class AbCounts extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS ab_counts (variant TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0, cta_clicks INTEGER NOT NULL DEFAULT 0)"
    );
    for (const variant of VARIANTS) {
      ctx.storage.sql.exec("INSERT OR IGNORE INTO ab_counts (variant) VALUES (?)", variant);
    }
  }

  increment(variant, field) {
    if (!isVariant(variant)) return;
    if (field === "views") {
      this.ctx.storage.sql.exec("UPDATE ab_counts SET views = views + 1 WHERE variant = ?", variant);
    } else if (field === "cta_clicks") {
      this.ctx.storage.sql.exec("UPDATE ab_counts SET cta_clicks = cta_clicks + 1 WHERE variant = ?", variant);
    }
  }

  stats() {
    const variants = {};
    for (const row of this.ctx.storage.sql.exec("SELECT variant, views, cta_clicks FROM ab_counts ORDER BY variant")) {
      variants[row.variant] = {
        views: row.views,
        cta_clicks: row.cta_clicks,
        ctr_percent: row.views === 0 ? 0 : Number(((row.cta_clicks / row.views) * 100).toFixed(2))
      };
    }
    return { variants, preview: { a: "/?v=a", b: "/?v=b", c: "/?v=c" } };
  }
}

const counts = (env) => env.AB_COUNTS.get(env.AB_COUNTS.idFromName("homepage"));

// The page must load even when the counter doesn't answer.
const count = (env, ctx, variant, field) =>
  ctx.waitUntil(
    counts(env)
      .increment(variant, field)
      .catch((error) => console.error("count failed", error))
  );

const asset = (env, url, path) => env.ASSETS.fetch(new URL(path, url));

function cookieVariant(request) {
  const match = /(?:^|;\s*)pnf_ab=([abc])(?:;|$)/.exec(request.headers.get("cookie") || "");
  return match ? match[1] : null;
}

function html(request, body, headers = {}) {
  return new Response(request.method === "HEAD" ? null : body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers
    }
  });
}

async function home(request, env, ctx, url) {
  const preview = url.searchParams.get("v");
  const bot = isBot(request);
  const saved = cookieVariant(request);
  let variant = "a";
  let remember = false;
  let countView = false;

  if (isVariant(preview)) {
    variant = preview;
    remember = url.searchParams.get("pin") === "1" && !bot;
  } else if (!bot) {
    variant = saved || VARIANTS[Math.floor(Math.random() * VARIANTS.length)];
    remember = !saved;
    countView = request.method === "GET";
  }

  const page = await asset(env, url, `/variants/${variant}`);
  if (!page.ok) return new Response("Homepage unavailable", { status: 500 });
  if (countView) count(env, ctx, variant, "views");

  const snippet =
    `<script>window.PNF_AB=${JSON.stringify({ variant, count: countView })};</script>\n` +
    `  <script src="/track.js"></script>`;
  const body = (await page.text()).replace("<!--PNF_AB-->", snippet);
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return html(
    request,
    body,
    remember ? { "Set-Cookie": `pnf_ab=${variant}; Path=/; Max-Age=2592000; SameSite=Lax${secure}` } : {}
  );
}

async function statsPage(request, env, url) {
  const { variants } = await counts(env).stats();
  const cards = VARIANTS.map((key) => {
    const data = variants[key];
    const label = key.toUpperCase();
    return (
      '<article class="card stats-card">' +
      `<h2>Variant ${label}</h2>` +
      `<p>Views<br><strong>${data.views}</strong></p>` +
      `<p>App Store CTA clicks<br><strong>${data.cta_clicks}</strong></p>` +
      `<p>CTR<br><strong>${data.ctr_percent}%</strong></p>` +
      `<p><a href="/?v=${key}">Preview variant ${label}</a></p>` +
      "</article>"
    );
  }).join("");
  const page = await asset(env, url, "/ab-stats");
  return html(request, (await page.text()).replace("<!--STATS-->", cards), {
    "X-Robots-Tag": "noindex, nofollow"
  });
}

async function clickEvent(request, env, ctx) {
  const done = new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  if (isBot(request)) return done;
  const raw = await request.text();
  if (raw.length > 2048) return new Response("Too large", { status: 413 });
  let payload;
  try {
    payload = JSON.parse(raw || "{}");
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  if (payload?.event === "cta_click" && isVariant(payload.variant) && payload.count !== false) {
    count(env, ctx, payload.variant, "cta_clicks");
  }
  return done;
}

async function notFound(env, url) {
  const page = await asset(env, url, "/404");
  return new Response(page.body, {
    status: 404,
    headers: { "Content-Type": "text/html; charset=utf-8" }
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, "") : url.pathname;

    if (path === "/api/ab-event" && request.method === "POST") return clickEvent(request, env, ctx);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }
    if (path === "/" || path === "/index.html") return home(request, env, ctx, url);
    if (path === "/ab-stats" || path === "/ab-stats.html") return statsPage(request, env, url);
    if (path === "/api/ab-stats") {
      return Response.json(await counts(env).stats(), {
        headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" }
      });
    }
    if (path === "/go/app-store") {
      const variant = url.searchParams.get("v");
      if (!isVariant(variant)) return new Response("Unknown variant", { status: 400 });
      if (url.searchParams.get("count") !== "0" && !isBot(request)) count(env, ctx, variant, "cta_clicks");
      return new Response(null, {
        status: 302,
        headers: { Location: appStoreLink(variant), "Cache-Control": "no-store" }
      });
    }
    return notFound(env, url);
  }
};
