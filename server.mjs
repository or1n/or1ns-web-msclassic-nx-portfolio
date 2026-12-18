// Local server for MSClassic Cash Portfolio. Node built-ins and the shared helpers only.
// Keeps your data in data/: imports (history.json, raw CSVs in imports/), your portfolio (portfolio.json) and
// settings (settings.json). It answers only on this PC and only to this app's own page (shared guard).
//
// Served by the MSClassic hub only: http://localhost:8770/nx-portfolio/
import { createServer } from "node:http";
import { shield } from "../../../shared/node/guard.mjs";
import { userDataDir, startMirror, storageRoutes } from "../../../shared/node/userdir.mjs";
import { mkdir, writeFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { send, sendFast, readJson, serveFile, guard, isSharedAsset } from "../../../shared/node/http.mjs";
import { writeAtomic, readJsonFile } from "../../../shared/node/files.mjs";
import { createBuildToken } from "../../../shared/node/build-token.mjs";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const SHARED = resolve(ROOT, "..", "..", "..", "shared");
const DATA = resolve(ROOT, "..", "hub", "data", "cash-portfolio-market");
const FILES = { history: join(DATA, "history.json"), portfolio: join(DATA, "portfolio.json"), settings: join(DATA, "settings.json") };
const PORT = Number(process.env.SUITE_PORT || process.env.PORT) || 8770;   // inside the hub: the hub's port (its guard checks the Host)
const HEADER = "x-cash-app";

const num = (v, { min = 0, max = 1e15 } = {}) => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const str = (v, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function cleanRates(r) {
  const out = {};
  for (const k of ["USD", "EUR"]) { const n = num(r?.[k], { min: 0.000001 }); if (n) out[k] = n; }
  return out;
}

function cleanHolding(h, i) {
  return {
    id: str(h.id, 40) || `h${Date.now().toString(36)}${i}`,
    name: str(h.name),
    qty: num(h.qty, { min: 0, max: 1e7 }) ?? 1,
    buy_price: num(h.buy_price),
    bought_at: h.bought_at === "release" || DATE.test(h.bought_at) ? h.bought_at : null,
    crate: str(h.crate, 40) || null,
    note: str(h.note, 500),
    order: num(h.order, { min: 0, max: 1e7 }) ?? i,
  };
}

// ---------- profiles: one portfolio per in-game name, each with an optional picture ----------
// Your portfolios: one copy, in the shared user data folder (work-files/userdata/MSClassicSuite/nx-portfolio). The hub reads the same files;
// the market data (prices, history, settings) is the hub's own (hub/data/cash-portfolio-market). Nothing is kept twice.
const UDIR = userDataDir({ suite: "MSClassicSuite", app: "nx-portfolio" });
const STORE = { suite: "MSClassicSuite", app: "nx-portfolio", dir: UDIR }; startMirror(STORE);
const PROFILES = join(UDIR, "profiles.json");
const PDIR = join(UDIR, "profiles");
const AVATAR_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const slugId = (name) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
const cleanName = (v) => str(v, 24).replace(/[\u0000-\u001f<>]/g, "").trim();
const portfolioFile = (id) => join(PDIR, id, "portfolio.json");

async function readProfiles() {
  let db = await readJsonFile(PROFILES, null);
  if (!db) {
    // first start with profiles: the portfolio you already had becomes the first profile
    const old = await readJsonFile(FILES.portfolio, null);
    db = { active: null, profiles: [] };
    if (old?.holdings?.length) {
      const p = { id: "skid", name: "Skid", real_name: "Orin", discord: "orin.abc", avatar: null, created: new Date().toISOString(), prefs: {} };
      db.profiles.push(p);
      db.active = p.id;
      await mkdir(join(PDIR, p.id), { recursive: true });
      await writeAtomic(portfolioFile(p.id), JSON.stringify(old, null, 2) + "\n");
    }
    await writeAtomic(PROFILES, JSON.stringify(db, null, 2) + "\n");
  }
  db.profiles ||= [];
  return db;
}
const saveProfiles = (db) => writeAtomic(PROFILES, JSON.stringify(db, null, 2) + "\n");
const cleanPrefs = (p = {}) => ({
  show_money: p.show_money !== false,
  view: ["list", "crate", "grid"].includes(p.view) ? p.view : "list",
  grid_sort: str(p.grid_sort, 20) || "value",
  add_date: p.add_date === "release" || DATE.test(p.add_date) ? p.add_date : "today",
});

async function readHistory() {
  const db = await readJsonFile(FILES.history, { snapshots: [] });
  return { snapshots: Array.isArray(db.snapshots) ? db.snapshots : [] };
}

const SNAP = { stamp: null, body: "", pre: null };
async function api(req, res, url) {
  const { pathname: p } = url;
  // The imported snapshots are the heavy part (MBs): sent apart, gzip made once per file change, ETag so a reload costs a 304.
  if (req.method === "GET" && p === "/api/snapshots") {
    const st = await stat(FILES.history).catch(() => null);
    const stamp = st ? `${st.mtimeMs}:${st.size}` : "none";
    if (SNAP.stamp !== stamp) { const h = await readHistory(); SNAP.stamp = stamp; SNAP.body = JSON.stringify({ snapshots: h.snapshots }); SNAP.pre = { tag: `"snap-${stamp}"` }; }
    return sendFast(req, res, 200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-cache" }, SNAP.body, SNAP.pre);
  }
  if (req.method === "GET" && p === "/api/state") {
    const db = await readProfiles();
    const want = url.searchParams.get("profile");
    const prof = db.profiles.find((x) => x.id === want) || db.profiles.find((x) => x.id === db.active) || null;
    const lean = url.searchParams.get("lean") === "1";
    const [history, portfolio, settings] = await Promise.all([
      lean ? { snapshots: [] } : readHistory(), prof ? readJsonFile(portfolioFile(prof.id), { holdings: [] }) : { holdings: [] }, readJsonFile(FILES.settings, {}),
    ]);
    return send(res, 200, { snapshots: history.snapshots, holdings: portfolio.holdings || [], settings, profiles: db.profiles, profile: prof?.id || null });
  }
  if (req.method === "POST" && p === "/api/profiles") {
    const body = await readJson(req);
    const db = await readProfiles();
    const find = (id) => db.profiles.find((x) => x.id === id);
    if (body.action === "create" || body.action === "rename") {
      const name = cleanName(body.name);
      if (!name) return send(res, 400, { error: "Enter an in-game name" });
      if (db.profiles.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== body.id)) return send(res, 409, { error: `${name} already has a profile` });
      // optional: your real name and Discord tag, shown with your character
      const extra = { real_name: cleanName(body.real_name), discord: str(body.discord, 40).replace(/[^\w.#-]/g, "") };
      if (body.action === "rename") { const x = find(body.id); if (!x) return send(res, 404, { error: "No such profile" }); Object.assign(x, { name }, extra); }
      else {
        let id = slugId(name) || "player", n = 2;
        while (find(id)) id = `${slugId(name) || "player"}-${n++}`;
        db.profiles.push({ id, name, ...extra, avatar: null, created: new Date().toISOString(), prefs: cleanPrefs() });
        await mkdir(join(PDIR, id), { recursive: true });
        await writeAtomic(portfolioFile(id), JSON.stringify({ holdings: [] }, null, 2) + "\n");
        db.active = id;
      }
    } else if (body.action === "select") {
      if (!find(body.id)) return send(res, 404, { error: "No such profile" });
      db.active = body.id;
    } else if (body.action === "prefs") {
      const x = find(body.id);
      if (!x) return send(res, 404, { error: "No such profile" });
      x.prefs = cleanPrefs({ ...x.prefs, ...body.prefs });
    } else if (body.action === "delete") {
      // the profile leaves the list; its folder is kept on disk (renamed), so nothing is lost by a mistake
      const x = find(body.id);
      if (!x) return send(res, 404, { error: "No such profile" });
      db.profiles = db.profiles.filter((y) => y !== x);
      if (db.active === x.id) db.active = db.profiles[0]?.id || null;
      const { rename } = await import("node:fs/promises");
      await rename(join(PDIR, x.id), join(PDIR, `_removed-${x.id}-${Date.now()}`)).catch(() => {});
    } else return send(res, 400, { error: "Unknown action" });
    await saveProfiles(db);
    return send(res, 200, { ok: true, profiles: db.profiles, active: db.active });
  }
  if (req.method === "POST" && p === "/api/avatar") {
    const body = await readJson(req);
    const db = await readProfiles();
    const x = db.profiles.find((y) => y.id === body.id);
    if (!x) return send(res, 404, { error: "No such profile" });
    const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl || ""));
    if (!m) return send(res, 400, { error: "Use a PNG, JPG, WebP or GIF picture" });
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > 1_500_000) return send(res, 413, { error: "Picture is too big (max 1.5 MB)" });
    const file = `avatar.${AVATAR_TYPES[m[1]]}`;
    await mkdir(join(PDIR, x.id), { recursive: true });
    await writeFile(join(PDIR, x.id, file), buf);
    x.avatar = `${file}?v=${Date.now().toString(36)}`;
    await saveProfiles(db);
    return send(res, 200, { ok: true, avatar: x.avatar });
  }
  if (req.method === "GET" && p.startsWith("/api/avatar/")) {
    const [id, file] = p.slice("/api/avatar/".length).split("/");
    if (!/^[a-z0-9-]+$/.test(id) || !/^avatar\.(png|jpg|webp|gif)$/.test(file || "")) return send(res, 404, { error: "Not found" });
    return await serveFile(res, join(PDIR, id), file);
  }
  if (req.method === "GET" && p === "/api/ranking") {
    // every profile's holdings, for the ranking (all local)
    const db = await readProfiles();
    const players = await Promise.all(db.profiles.map(async (x) => ({ id: x.id, name: x.name, real_name: x.real_name, discord: x.discord, avatar: x.avatar, holdings: (await readJsonFile(portfolioFile(x.id), { holdings: [] })).holdings || [] })));
    return send(res, 200, { players });
  }
  if (req.method === "POST" && p === "/api/import") {
    const body = await readJson(req);
    const s = body.snapshot;
    if (!s || !Array.isArray(s.items) || typeof s.taken_at !== "string") return send(res, 400, { error: "Bad snapshot" });
    const snap = { taken_at: s.taken_at, source: ["meso.watch", "cozy.markets"].includes(s.source) ? s.source : "meso.watch", rates: cleanRates(s.rates), items: s.items.slice(0, 5000) };
    const db = await readHistory();
    db.snapshots = db.snapshots.filter((x) => x.taken_at !== snap.taken_at).concat(snap).sort((a, b) => a.taken_at.localeCompare(b.taken_at));
    await writeAtomic(FILES.history, JSON.stringify(db, null, 2) + "\n");
    if (typeof body.csv === "string" && body.csv) {
      await mkdir(join(DATA, "imports"), { recursive: true });
      await writeFile(join(DATA, "imports", `meso-watch-cash-${snap.taken_at.replace(/[:.]/g, "-")}.csv`), body.csv, "utf8");
    }
    return send(res, 200, { ok: true, count: db.snapshots.length });
  }
  if (req.method === "POST" && p === "/api/rates") {
    // set or change the money rates of one import afterwards
    const body = await readJson(req);
    const db = await readHistory();
    const s = db.snapshots.find((x) => x.taken_at === body.taken_at);
    if (!s) return send(res, 404, { error: "No import at that time" });
    s.rates = cleanRates(body.rates);
    await writeAtomic(FILES.history, JSON.stringify(db, null, 2) + "\n");
    return send(res, 200, { ok: true });
  }
  if (req.method === "POST" && p === "/api/delete-import") {
    const body = await readJson(req);
    const db = await readHistory();
    const before = db.snapshots.length;
    db.snapshots = db.snapshots.filter((x) => x.taken_at !== body.taken_at);
    await writeAtomic(FILES.history, JSON.stringify(db, null, 2) + "\n");
    return send(res, 200, { ok: true, removed: before - db.snapshots.length });
  }
  if (req.method === "POST" && p === "/api/portfolio") {
    const body = await readJson(req);
    if (!Array.isArray(body.holdings)) return send(res, 400, { error: "Bad portfolio" });
    const db = await readProfiles();
    if (!db.profiles.some((x) => x.id === body.profile)) return send(res, 400, { error: "Pick or create a profile first" });
    const holdings = body.holdings.slice(0, 5000).map(cleanHolding).filter((h) => h.name);
    await writeAtomic(portfolioFile(body.profile), JSON.stringify({ holdings }, null, 2) + "\n");
    return send(res, 200, { ok: true, count: holdings.length });
  }
  if (req.method === "POST" && p === "/api/settings") {
    const body = await readJson(req);
    const settings = {
      currency: body.currency === "EUR" ? "EUR" : "USD",
      nx_per_usd: num(body.nx_per_usd, { min: 1, max: 1e6 }) ?? 1000,
      nx_per_eur: num(body.nx_per_eur, { min: 1, max: 1e6 }),
    };
    await writeAtomic(FILES.settings, JSON.stringify(settings, null, 2) + "\n");
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: "Not found" });
}

const buildToken = createBuildToken([ROOT, SHARED]);
// mounted by the hub under /nx-portfolio/ (one server for every MSClassic app); `node server.mjs` alone still works for testing
export const handler = async (req, res) => {
  if (shield(req, res)) return;   // privacy headers, robots.txt, no scrapers, human-pace limit for anyone but this PC
  try {
    const blocked = guard(req, { port: PORT, header: HEADER });
    if (blocked) return send(res, 403, { error: blocked });
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/__build") { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); return res.end(JSON.stringify({ token: await buildToken() })); }
    if (url.pathname === "/__pid") { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ pid: process.pid, name: "cash" })); }
    if (url.pathname.startsWith("/api/storage") && await storageRoutes(req, res, url.pathname, STORE, { send: (r, st, b) => send(r, st, b), readJson })) return;
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (url.pathname.startsWith("/data/")) { return await serveFile(res, DATA, decodeURIComponent(url.pathname.slice(6))); }
    if (url.pathname.startsWith("/shared/")) {
      const rel = decodeURIComponent(url.pathname.slice("/shared/".length));
      if (!isSharedAsset(rel) && rel !== "apps.json") return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
      return await serveFile(res, SHARED, rel);
    }
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    if (/^data\/(history|portfolio|settings|profiles)\.json$|^data\/(imports|logs|raw|profiles)\//.test(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return await serveFile(res, ROOT, rel);
  } catch (err) {
    if (err.code === "ENOENT") return send(res, 404, "Not found", "text/plain; charset=utf-8");
    if (req.suite) req.suite.log.error(`nx-portfolio ${req.method} ${req.url} failed`, { err }); else console.error(err);
    send(res, err.status || 500, { error: err.message });
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log("NX Portfolio runs inside the MSClassic hub: start apps/hub/Start MSClassic Hub.cmd, then open http://localhost:8770/nx-portfolio/");
  process.exit(1);
}
