// Local server for MSClassic Cash Portfolio. Node built-ins and the shared helpers only.
// Keeps your data in data/: imports (history.json, raw CSVs in imports/), your portfolio (portfolio.json) and
// settings (settings.json). It answers only on this PC and only to this app's own page (shared guard).
//
// Run:   node server.mjs      then open http://localhost:8766
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { send, readJson, serveFile, guard } from "../../shared/node/http.mjs";
import { writeAtomic, readJsonFile } from "../../shared/node/files.mjs";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const SHARED = resolve(ROOT, "..", "..", "shared");
const DATA = join(ROOT, "data");
const FILES = { history: join(DATA, "history.json"), portfolio: join(DATA, "portfolio.json"), settings: join(DATA, "settings.json") };
const PORT = Number(process.env.PORT) || 8766;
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

async function readHistory() {
  const db = await readJsonFile(FILES.history, { snapshots: [] });
  return { snapshots: Array.isArray(db.snapshots) ? db.snapshots : [] };
}

async function api(req, res, url) {
  const { pathname: p } = url;
  if (req.method === "GET" && p === "/api/state") {
    const [history, portfolio, settings] = await Promise.all([
      readHistory(), readJsonFile(FILES.portfolio, { holdings: [] }), readJsonFile(FILES.settings, {}),
    ]);
    return send(res, 200, { snapshots: history.snapshots, holdings: portfolio.holdings || [], settings });
  }
  if (req.method === "POST" && p === "/api/import") {
    const body = await readJson(req);
    const s = body.snapshot;
    if (!s || !Array.isArray(s.items) || typeof s.taken_at !== "string") return send(res, 400, { error: "Bad snapshot" });
    const snap = { taken_at: s.taken_at, source: "meso.watch", rates: cleanRates(s.rates), items: s.items.slice(0, 5000) };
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
    const holdings = body.holdings.slice(0, 5000).map(cleanHolding).filter((h) => h.name);
    await writeAtomic(FILES.portfolio, JSON.stringify({ holdings }, null, 2) + "\n");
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

const server = createServer(async (req, res) => {
  try {
    const blocked = guard(req, { port: PORT, header: HEADER });
    if (blocked) return send(res, 403, { error: blocked });
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (url.pathname.startsWith("/shared/")) {
      const rel = decodeURIComponent(url.pathname.slice("/shared/".length));
      if (!/^(design|js)\//.test(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
      return await serveFile(res, SHARED, rel);
    }
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    if (/^data\/(history|portfolio|settings)\.json$|^data\/(imports|logs|raw)\//.test(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return await serveFile(res, ROOT, rel);
  } catch (err) {
    if (err.code === "ENOENT") return send(res, 404, "Not found", "text/plain; charset=utf-8");
    console.error(err);
    send(res, err.status || 500, { error: err.message });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`MSClassic Cash Portfolio: http://localhost:${PORT}`);
  console.log(`Data folder: ${DATA}`);
});
