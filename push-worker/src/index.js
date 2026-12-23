/* planner reminders: a tiny postman.
   The planner app seals each reminder on the device (Web Push encryption, RFC 8291) and hands this Worker
   only the sealed bytes and the minute to send them. The Worker cannot read them: it never gets the device's keys.
   Stored here: the device's push address, a random token chosen by the device, send times, sealed bytes. Nothing else. */
const ORIGINS = ["https://mffeldman2.github.io"];
const SUBJECT = "https://mffeldman2.github.io/planner/";
const PUSH_HOST = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const MAX_ITEMS = 80, MAX_DEVICES = 300, MAX_BODY = 4000, KEEP_LATE = 43200, AHEAD = 400 * 86400;

const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const enc = s => new TextEncoder().encode(s);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");

let ready = false, keys = null;
const jwts = new Map();

async function init(db) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS cfg(k TEXT PRIMARY KEY, v TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS dev(id TEXT PRIMARY KEY, endpoint TEXT NOT NULL, token TEXT NOT NULL, seen INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS msg(dev TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS msg_at ON msg(at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS msg_dev ON msg(dev)")
  ]);
  ready = true;
}

/* the signing key is made here on first use and never leaves this database */
async function vapid(db) {
  if (keys) return keys;
  let row = await db.prepare("SELECT v FROM cfg WHERE k='vapid'").first();
  if (!row) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const v = JSON.stringify({ priv: await crypto.subtle.exportKey("jwk", kp.privateKey), pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)) });
    await db.prepare("INSERT OR IGNORE INTO cfg(k,v) VALUES('vapid',?)").bind(v).run();
    row = await db.prepare("SELECT v FROM cfg WHERE k='vapid'").first();
  }
  const o = JSON.parse(row.v);
  keys = { pub: o.pub, key: await crypto.subtle.importKey("jwk", o.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]) };
  return keys;
}

async function jwtFor(db, aud) {
  const now = Math.floor(Date.now() / 1000), hit = jwts.get(aud);
  if (hit && hit.exp - now > 3600) return hit.t;
  const k = await vapid(db), exp = now + 12 * 3600;
  const head = b64u(enc(JSON.stringify({ typ: "JWT", alg: "ES256" }))), body = b64u(enc(JSON.stringify({ aud, exp, sub: SUBJECT })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.key, enc(head + "." + body));
  const t = head + "." + body + "." + b64u(sig);
  jwts.set(aud, { t, exp });
  return t;
}

function cors(origin) {
  return { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", "Vary": "Origin", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
}
const reply = (o, status, origin) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...cors(origin) } });

function goodEndpoint(u) {
  if (typeof u !== "string" || u.length > 1000) return false;
  try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.port && PUSH_HOST.test(x.hostname); } catch (e) { return false; }
}

async function onRequest(req, env) {
  const origin = req.headers.get("Origin") || "", path = new URL(req.url).pathname;
  if (!ORIGINS.includes(origin)) return new Response("planner reminders", { status: path === "/" && req.method === "GET" ? 200 : 403, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  const db = env.DB;
  await init(db);
  if (req.method === "GET" && path === "/key") return reply({ key: (await vapid(db)).pub }, 200, origin);
  if (req.method !== "POST" || (path !== "/set" && path !== "/off" && path !== "/test")) return reply({ error: "not found" }, 404, origin);
  const raw = await req.text();
  if (raw.length > 400000) return reply({ error: "too large" }, 413, origin);
  let o; try { o = JSON.parse(raw); } catch (e) { return reply({ error: "bad json" }, 400, origin); }
  if (!o || !goodEndpoint(o.endpoint) || typeof o.token !== "string" || !/^[A-Za-z0-9_-]{20,80}$/.test(o.token)) return reply({ error: "bad request" }, 400, origin);
  const id = hex(await crypto.subtle.digest("SHA-256", enc(o.endpoint))), now = Math.floor(Date.now() / 1000);
  const dev = await db.prepare("SELECT token FROM dev WHERE id=?").bind(id).first();
  if (dev && dev.token !== o.token) return reply({ error: "forbidden" }, 403, origin);
  if (path === "/off") {
    await db.batch([db.prepare("DELETE FROM msg WHERE dev=?").bind(id), db.prepare("DELETE FROM dev WHERE id=?").bind(id), db.prepare("DELETE FROM cfg WHERE k=?").bind("last:" + id)]);
    return reply({ ok: true }, 200, origin);
  }
  if (path === "/test") {
    /* sends one sealed message right now, for a device that is already registered, and reports what the push service said */
    if (!dev) return reply({ error: "unknown device" }, 403, origin);
    if (typeof o.body !== "string" || o.body.length < 100 || o.body.length > MAX_BODY || !/^[A-Za-z0-9_-]+$/.test(o.body)) return reply({ error: "bad item" }, 400, origin);
    let r; try { r = await send(db, o.endpoint, o.body); } catch (e) { r = { status: 0, text: "could not reach the push service" }; }
    await note(db, id, { at: now, status: r.status, text: r.text, how: "test" }).run();
    return reply({ ok: true, sent: r, ...(await info(db, id)) }, 200, origin);
  }
  if (!Array.isArray(o.items) || o.items.length > MAX_ITEMS) return reply({ error: "bad items" }, 400, origin);
  const items = [];
  for (const it of o.items) {
    if (!it || !Number.isInteger(it.at) || it.at < now - 300 || it.at > now + AHEAD || typeof it.body !== "string" || it.body.length < 100 || it.body.length > MAX_BODY || !/^[A-Za-z0-9_-]+$/.test(it.body)) return reply({ error: "bad item" }, 400, origin);
    items.push({ at: it.at, body: it.body });
  }
  if (!dev) { const n = await db.prepare("SELECT COUNT(*) AS n FROM dev").first(); if (n && n.n >= MAX_DEVICES) return reply({ error: "full" }, 429, origin); }
  await db.batch([
    db.prepare("INSERT INTO dev(id,endpoint,token,seen) VALUES(?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET seen=?4").bind(id, o.endpoint, o.token, now),
    db.prepare("DELETE FROM msg WHERE dev=?").bind(id),
    db.prepare("INSERT INTO msg(dev,at,body) SELECT ?1, json_extract(value,'$.at'), json_extract(value,'$.body') FROM json_each(?2)").bind(id, JSON.stringify(items))
  ]);
  return reply({ ok: true, n: items.length, ...(await info(db, id)) }, 200, origin);
}

async function send(db, endpoint, body64) {
  const k = await vapid(db);
  const r = await fetch(endpoint, { method: "POST", body: unb64u(body64), headers: {
    "Authorization": "vapid t=" + await jwtFor(db, new URL(endpoint).origin) + ", k=" + k.pub,
    "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", "TTL": "43200", "Urgency": "high" } });
  let text = ""; if (r.status >= 300) { try { text = (await r.text()).slice(0, 160); } catch (e) {} }
  return { status: r.status, text };
}
const note = (db, id, o) => db.prepare("INSERT INTO cfg(k,v) VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2").bind("last:" + id, JSON.stringify(o));
async function info(db, id) {
  const now = Math.floor(Date.now() / 1000);
  const t = await db.prepare("SELECT v FROM cfg WHERE k='tick'").first(), l = await db.prepare("SELECT v FROM cfg WHERE k=?").bind("last:" + id).first();
  let last = null; try { last = l ? JSON.parse(l.v) : null; } catch (e) {}
  return { tick: t ? now - (+t.v || 0) : null, last };
}

async function onTick(env) {
  const db = env.DB, now = Math.floor(Date.now() / 1000);
  await init(db);
  const due = (await db.prepare("SELECT m.rowid AS rid, m.dev AS dev, m.at AS at, m.body AS body, d.endpoint AS endpoint FROM msg m JOIN dev d ON d.id=m.dev WHERE m.at<=? ORDER BY m.at LIMIT 30").bind(now).all()).results || [];
  const done = [], dead = [], notes = [];
  if (due.length) {
    for (const m of due) {
      if (m.at < now - KEEP_LATE || !goodEndpoint(m.endpoint)) { done.push(m.rid); continue; }
      if (dead.includes(m.dev)) continue;
      try {
        const r = await send(db, m.endpoint, m.body);
        notes.push(note(db, m.dev, { at: now, status: r.status, text: r.text, how: "timer" }));
        if (r.status === 404 || r.status === 410) dead.push(m.dev);           /* the device turned reminders off or was reset */
        else if (r.status < 300 || (r.status >= 400 && r.status < 500 && r.status !== 429)) done.push(m.rid);
        /* 429 and 5xx stay and are tried again next minute */
      } catch (e) { /* network trouble: try again next minute */ }
    }
  }
  const st = [db.prepare("INSERT INTO cfg(k,v) VALUES('tick',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(String(now)), db.prepare("DELETE FROM msg WHERE at<?").bind(now - KEEP_LATE)].concat(notes);
  if (done.length) st.push(db.prepare("DELETE FROM msg WHERE rowid IN (SELECT value FROM json_each(?))").bind(JSON.stringify(done)));
  for (const d of dead) { st.push(db.prepare("DELETE FROM msg WHERE dev=?").bind(d)); st.push(db.prepare("DELETE FROM dev WHERE id=?").bind(d)); st.push(db.prepare("DELETE FROM cfg WHERE k=?").bind("last:" + d)); }
  if (now % 86400 < 60) st.push(db.prepare("DELETE FROM dev WHERE seen<? AND id NOT IN (SELECT dev FROM msg)").bind(now - 120 * 86400));
  await db.batch(st);
}

export default {
  async fetch(req, env) { try { return await onRequest(req, env); } catch (e) {
    const origin = req.headers.get("Origin") || "";
    /* the reason goes back to the planner so a setup problem (for example no database attached) can be seen on the phone */
    return new Response(JSON.stringify({ error: "server", why: (env && env.DB ? "" : "no database attached. ") + String(e && e.message || e).slice(0, 160) }), { status: 500, headers: ORIGINS.includes(origin) ? { "Content-Type": "application/json", ...cors(origin) } : { "Cache-Control": "no-store" } }); } },
  async scheduled(ev, env, ctx) { ctx.waitUntil(onTick(env)); }
};
