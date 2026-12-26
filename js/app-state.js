// Cash Portfolio page: state, saving and loading (split from app.js).
import { keepPosition } from "/shared/js/keep-position.mjs";
import { hub, hubGameItems, hubOnline, hubUrl } from "/shared/js/hub.mjs";
import { startLoad } from "/shared/js/loader.mjs";
import { toast } from "/shared/js/feedback.mjs";
import { html, draw, nothing } from "/shared/js/view.mjs";
import { loadInto } from "/shared/js/lazy-section.mjs";
import { itemIcon } from "/shared/js/item-icon.mjs";
import { createHistory } from "/shared/js/history.mjs";
import { CURRENCIES, crateLabel, mergeStacks, priceOn, dateForPrice, parseMeso, mesoRateSnapshots, cratesOf, crateStart } from "./core.js";
import { mountInvCapture } from "./inv-capture.js";
import { addHolding, cur } from "./app-portfolio.js";
import { profileDialog } from "./app-market.js";
import { renderAll } from "./app-actions.js";

/** @param {string} id @returns {any} */
export const $ = (id) => document.getElementById(id);
const HEAD = { "Content-Type": "application/json", "x-cash-app": "1" };
const BASE = location.pathname.startsWith("/nx-portfolio/") ? "/nx-portfolio" : "";   // opened through the hub (127.0.0.1:8770/nx-portfolio/) or on its own port
export const ITEM_TYPE = "application/x-cash-item";

export const state = {
  catalog: null, snapshots: [], holdings: [], equipped: [], settings: { currency: "USD", nx_per_usd: 1000 },
  profile: null, profiles: [], rankPeriod: "total", rev: 0,
  view: "inventory", sort: { column: null, dir: 1 }, group: false, open: new Set(), pfFilter: "",
  mkSort: { column: "price", dir: -1 }, mkFilter: "", mkCrate: "all", hist: "meso", crateSort: { column: "ev", dir: -1 },
};

// ---------- formatting ----------
export const meso = (n) => {
  if (n == null || Number.isNaN(n)) return "—";
  const a = Math.abs(n);
  const s = a >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : a >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : a >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : Math.round(n).toLocaleString("en-US");
  return s.replace(/\.0+([KMB])$/, "$1").replace(/(\.\d*?)0+([KMB])$/, "$1$2");
};
export const full = (n) => (n == null ? "" : `${Math.round(n).toLocaleString("en-US")} meso`);
export const money = (n, cur = state.settings.currency) => (n == null ? "—" : `${n < 0 ? "−" : ""}${CURRENCIES[cur]}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const pct = (x, d = 1) => (x == null ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(d)}%`);
export const tone = (x) => (x == null || x === 0 ? "" : x > 0 ? "is-up" : "is-down");
export const signed = (n, f) => (n == null ? "—" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${f(Math.abs(n))}`);
export const today = () => new Date().toISOString().slice(0, 10);
export const when = (iso) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** "Wednesday, October 21 (Start of Grand Launch) - Wednesday, November 4 7:59 AM" -> "Oct 21 – Nov 4" (full text in the tooltip) */
export const shortWindow = (w) => (w || "").split(/\s+-\s+/).map((p) => p.replace(/^[A-Za-z]+day,\s*/, "").replace(/\s*\(.*?\)/g, "").replace(/\s+\d{1,2}:\d{2}\s*[AP]M/i, "").replace(/,\s*\d{4}/, "")
  .replace(/^([A-Z][a-z]{2})[a-z]*/, "$1")).join(" – ");
// Item icons at 100 %: the shared .pixel-icon box (--icon-box) fits the largest game icon, nothing is scaled.
export const iconImg = (item) => itemIcon(item, { size: 32, cls: "pixel-icon" });
/** Cash Shop: the game's own Cash Shop button (UI/StatusBar3.img), kept locally. */
export const SHOP = html`<img loading="lazy" decoding="async" class="shop-ico" src="assets/ui/cash-shop.png" alt="" width="28" height="28">`;
/** A crate as its icon (name in the tooltip and for screen readers); Cash Shop items get a coin. */
export const crateIcon = (c, size = 28) => (c
  ? html`<span class="crate-ico" title=${crateLabel(c)}>${c.icon ? itemIcon({ icon: c.icon, name: crateLabel(c) }, { size }) : html`<span>${crateLabel(c).slice(0, 2)}</span>`}</span>`
  : html`<span class="crate-ico crate-ico--shop" title="Cash Shop (not from a crate)" role="img" aria-label="Cash Shop">${SHOP}</span>`);
export const TRASH = html`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/></svg>`;
export const CHEV = html`<span class="chev" aria-hidden="true"><svg viewBox="0 0 16 16" focusable="false"><path d="M6 3.5 10.5 8 6 12.5"/></svg></span>`;
export const TT_CHEV = html`<span class="tt-chev" aria-hidden="true"><svg viewBox="0 0 16 16" focusable="false"><path d="M6 3.5 10.5 8 6 12.5"/></svg></span>`;

// ---------- server ----------
export async function api(path, body, { keepalive = false } = {}) {
  const json = body ? JSON.stringify(body) : "";
  // keepalive lets a save made while the page closes still arrive (browsers allow it for bodies under 64 KB)
  const r = await fetch(BASE + path, body ? { method: "POST", headers: HEAD, body: json, keepalive: keepalive && new Blob([json]).size < 60000 } : { headers: HEAD });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Server answered ${r.status}`);
  return data;
}
// this tab's name and save counter: the server refuses a save over a newer one from another tab
const WRITER = Math.random().toString(36).slice(2, 12);
let saveSeq = 0;
async function savePortfolio(closing = false) {
  const profile = state.profile;
  if (!profile) return;
  const r = await api("/api/portfolio", { profile, holdings: state.holdings, equipped: state.equipped, rev: state.rev, writer: WRITER, seq: ++saveSeq }, { keepalive: closing });
  if (state.profile === profile) state.rev = Math.max(state.rev, r.rev || 0);
}
export const me = () => state.profiles.find((p) => p.id === state.profile) || null;
export const prefs = () => ({ show_money: true, view: "list", grid_sort: "value", add_date: "today", ...(me()?.prefs || {}) });
export function setPref(patch) {
  const p = me();
  if (!p) return;
  p.prefs = { ...prefs(), ...patch };
  api("/api/profiles", { action: "prefs", id: p.id, prefs: patch }).catch((e) => toast(`Setting not saved: ${e.message}`, { tone: "bad" }));
}
export const showMoney = () => prefs().show_money;
const avatarUrl = (p) => (p?.avatar ? `${BASE}/api/avatar/${encodeURIComponent(p.id)}/${p.avatar}` : null);
export const avatarView = (p, size = 28) => {
  const u = avatarUrl(p);
  return u ? html`<img loading="lazy" decoding="async" class="avatar__img" src=${u} alt="" width=${size} height=${size}>` : html`<span class="avatar__letter">${(p?.name || "?").slice(0, 1).toUpperCase()}</span>`;
};
/** A money rate is entered and shown per 1,000 meso (e.g. €0.0266); it is kept as meso per 1 unit. */
export const per1k = (mesoPerUnit) => (mesoPerUnit ? 1000 / mesoPerUnit : null);
export const fmtPer1k = (mesoPerUnit, c = cur()) => (mesoPerUnit ? `${CURRENCIES[c]}${per1k(mesoPerUnit).toPrecision(4)} per 1K meso` : "—");
const saveNow = (closing) => savePortfolio(closing).catch((e) => toast(`Not saved: ${e.message}`, { tone: "bad" }));
// saving is off the critical path: the screen is drawn first, the write follows once the changes pause (and when the tab hides)
/** @type {ReturnType<typeof setTimeout> | 0} */ let saveTimer = 0;
const saveQuiet = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { saveTimer = 0; saveNow(); }, 350); };
const flushSave = () => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; saveNow(true); } };
addEventListener("pagehide", flushSave);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushSave(); });

// every change to your inventory can be undone and redone, several steps back and forth
export const history = createHistory({
  limit: 60,
  get: () => ({ holdings: state.holdings, equipped: state.equipped }),
  set: (v) => { state.holdings = v.holdings; state.equipped = v.equipped; saveQuiet(); renderAfterChange(); },
});
/** Record, change, save, redraw: the one way the inventory changes. */
export function change(label, fn, key) {
  if (!state.profile) {   // without a profile nothing can be saved: ask for one instead of pretending
    toast("Make a profile to save your items.", { tone: "warn" });
    profileDialog({ create: true });
    return false;
  }
  // the edit and its redraw run at once inside keepPosition (it calls them synchronously), which then puts the row
  // or the focused box back at the same spot in the viewport after the render settles
  void keepPosition(document.body, () => {
    history.record(label);
    fn();
    // the same item, bought for the same price on the same date, is kept as one stack
    state.holdings = mergeStacks(state.holdings);
    saveQuiet();
    renderAfterChange();
  }, { key });
  return true;
}
// Only the view on screen is drawn (renderAll); a hidden one is drawn when it is opened.
/** @type {ReturnType<typeof setTimeout> | 0} */ let ledgerTimer = 0;
function renderAfterChange() {
  if (!state.catalog) return;
  renderAll();
  clearTimeout(ledgerTimer);
  ledgerTimer = setTimeout(loadLedger, 800);   // the hub's ledger line follows the holdings
}
// the background answers arrive one by one: they share one redraw
/** @type {ReturnType<typeof setTimeout> | 0} */ let drawTimer = 0;
export function renderSoon() {
  if (!drawTimer) drawTimer = setTimeout(() => { drawTimer = 0; renderAll(); }, 30);
}
export const saveSettings = () => api("/api/settings", state.settings);

// The money rates: every meso price read the hub holds, as price-less imports.
let MESO = [], mesoKey = "";
export function setMesoRates(history) {
  const list = mesoRateSnapshots(history), key = JSON.stringify(list.map((s) => [s.taken_at, s.rates]));
  if (key === mesoKey) return;
  mesoKey = key; MESO = list; marketMemo = null; renderSoon();
}
// Price history from the hub (cozy.markets sales and snapshots, meso.watch sold lists), as one synthetic import a day. Never saved with your imports.
let HISTORY = [], marketMemo = null;
export const market = () => {
  if (!HISTORY.length && !MESO.length) return state.snapshots;
  const key = state.snapshots.length + ":" + HISTORY.length + ":" + MESO.length;
  if (marketMemo?.key !== key || marketMemo.from !== state.snapshots) marketMemo = { key, from: state.snapshots, list: [...state.snapshots, ...HISTORY, ...MESO].sort((a, b) => a.taken_at.localeCompare(b.taken_at)) };
  return marketMemo.list;
};
// The hub (nexon.com sale and rates pages) is the authority on when each crate ran and what it can give, and at what rate.
async function applyHubCrates() {
  try {
    const r = await fetch("/api/crate-index");
    if (!r.ok) return;
    const idx = await r.json();
    for (const run of idx.crates) {
      const c = state.catalog.crates.find((x) => x.id === run.catalog_id); if (!c) continue;
      c.start_iso = (run.start || "").slice(0, 10) || c.start_iso; c.end_iso = (run.end || "").slice(0, 10) || null; c.hub = { rates_url: run.rates_url, sale_url: run.url };
      for (const it of run.items) { const m = c.items.find((x) => x.name.toLowerCase().replace(/[^a-z0-9]+/g, "") === it.name.toLowerCase().replace(/[^a-z0-9]+/g, "")); if (m && it.rate != null) { m.rate = it.rate * 100; m.rate_source = it.rate_source || "nexon"; } }
    }
    renderSoon();
  } catch { /* hub off: the catalog's own dates stay */ }
}
/** Drift the hub measured (per day), as a lookup from a time to the index level; null until the hub answers. */
export let INFL = null;
export const inflAt = (ms) => { if (!INFL?.days?.length) return null; const t = new Date(ms).toISOString().slice(0, 10); let v = INFL.days[0].index; for (const d of INFL.days) { if (d.t > t) break; v = d.index; } return v; };
async function loadInflation() {
  try { const r = await fetch("/api/inflation?best=1"); if (!r.ok) return; const j = await r.json(); if (j.best) { INFL = j.best; renderSoon(); } } catch { /* hub off: no inflation line */ }
}
/** Per item from the hub: worn (ClassicRank), sold ever, volume, NX rate, 30-day forecast and buy / hold / sell. */
export let INS = new Map(), INS_META = null;
async function loadInsights() {
  try { const r = await fetch("/api/cash-insights"); if (!r.ok) return; const j = await r.json(); INS = new Map(j.items.map((x) => [x.name, x])); FC = new Map(j.items.filter((x) => x.look).map((x) => [String(x.name).toLowerCase(), x.look])); INS_META = j; renderSoon(); } catch { /* hub off: no insight columns */ }
}
export const ins = (name) => INS.get(name) || null;
// the look-alike forecast for every item (hub /api/forecast, the same as the Market page)
// D4 NX Ledger: your holdings valued per stored day by the hub (POST /api/ledger/value); the maths stays on the server
export let LEDGER = null;
// the day a line counts from: when it was bought, and never before its crate came out (no price can exist then)
const sinceOf = (h) => [/^\d{4}-\d{2}-\d{2}$/.test(h.bought_at || "") ? h.bought_at : "", crateStart(cratesOf(state.catalog, h.name)[0] || {}) || ""].sort().at(-1) || null;
async function loadLedger() {
  const hs = state.holdings.filter((h) => h.name && Number(h.qty) > 0).slice(0, 300);
  if (!hs.length) { LEDGER = null; renderSoon(); return; }
  try {
    const r = await fetch("/api/ledger/value", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ holdings: hs.map((h) => ({ name: String(h.name).slice(0, 200), qty: Number(h.qty), ...(sinceOf(h) ? { since: sinceOf(h) } : {}) })) }) });
    if (!r.ok) return;
    LEDGER = await r.json(); renderSoon();
  } catch { /* hub off: only your imports are charted */ }
}
let FC = new Map();
export const fc = (name) => FC.get(String(name).toLowerCase()) || null;
export const num0 = (n) => (n == null ? "—" : Math.round(n).toLocaleString("en-US"));
export function adviceView(x) {
  if (!x?.action) return html`<span class="muted small">—</span>`;
  const tip = `Score ${x.score}/100 against the average Cash Shop item. Forecast 30 days: ${x.predict_pct > 0 ? "+" : ""}${x.predict_pct}% (${meso(x.predict_30d)}). Worn ${num0(x.worn)} (7 days ${num0(x.worn_7d)}), ever listed ${num0(x.listed_now)}, sold ${num0(x.sold_total)}.`;
  return html`<span class=${`badge badge--delta ${x.action === "buy" ? "up" : x.action === "sell" ? "down" : ""}`} title=${tip}>${x.action} · ${x.predict_pct > 0 ? "+" : ""}${x.predict_pct}%</span>`;
}
async function loadHubHistory() {
  loadInflation(); loadInsights(); loadLedger();
  try {
    const names = [...new Set(state.holdings.map((h) => h.name))];
    if (!names.length) return;
    const r = await fetch("/api/history-batch?names=" + encodeURIComponent(names.join("|")));
    if (!r.ok) return;
    const { series } = await r.json(), days = new Map();
    for (const [name, pts] of Object.entries(series || {})) for (const p of pts) { if (!days.has(p.t)) days.set(p.t, []); days.get(p.t).push({ name, typical: p.price }); }
    HISTORY = [...days.entries()].map(([d, items]) => ({ taken_at: d + "T12:00:00.000Z", source: "hub-history", synthetic: true, items, rates: {} }));
    marketMemo = null; renderSoon();
  } catch { /* hub off: only your imports are used */ }
}
/** Cash item names and icons from the game client (hub game items, cash only): the client's spelling and its icon, matched by name. */
async function withGameCash(catalog) {
  catalog.gameApplied = true;
  let game; try { game = await hubGameItems({ cash: 1, full: 0 }); } catch { return; }
  const byName = new Map(game.filter((g) => g.name).map((g) => [String(g.name).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), g]));
  let n = 0;
  // a crate is a Cash item too: its icon is the game icon of the item with the same name (new crates resolve the same way)
  for (const c of catalog.crates || []) { const g = byName.get(String(c.name).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()); if (g?.icon) { c.icon = hubUrl(g.icon); n++; } }
  for (const it of catalog.items || []) {
    const g = byName.get(String(it.name).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()); if (!g) continue;
    it.game_id = g.game_id; it.game_name = g.name; if (g.icon) { it.icon = hubUrl(g.icon); n++; }
  }
  if (n) { marketMemo = null; renderSoon(); }
}
export async function load(profileId = null) {
  // the portfolio comes lean (small, draws at once); the MB-sized import history rides in parallel and is cached by ETag
  const L = startLoad({ label: "Loading NX Portfolio" });
  let n = 0; const total = 3;
  const track = (msg, p) => { L.step(`${msg}…`, n, total); return p.then((v) => { n++; L.step(`${msg}: done (${n} of ${total})`, n, total); return v; }); };
  let catalog, s, snaps;
  try {
    [catalog, s, snaps] = await Promise.all([
      state.catalog || track("Loading item catalog", fetch("data/catalog.json").then((r) => r.json())),
      track("Loading portfolio", api(`/api/state?lean=1${profileId ? `&profile=${encodeURIComponent(profileId)}` : ""}`)),
      track("Loading price history", api("/api/snapshots")),
    ]);
  } catch (e) { L.fail(e); throw e; }
  s.snapshots = snaps.snapshots;
  state.catalog = catalog; queueMicrotask(mountCapture); if (!catalog.gameApplied) withGameCash(catalog);
  state.snapshots = s.snapshots;
  state.profiles = s.profiles || [];
  state.profile = s.profile;
  state.holdings = mergeStacks(s.holdings);
  state.equipped = s.equipped || [];
  state.rev = s.rev || 0;
  // lines saved before stacking existed are combined once (amounts added up, nothing lost)
  if (state.holdings.length !== s.holdings.length) saveQuiet();
  Object.assign(state.settings, s.settings || {});
  state.open = new Set(catalog.crates.map((c) => c.id).concat("shop"));
  L.done();   // the page can draw now; the rest loads after the first paint
  loadBackground();
}
/** The rest of the page (price history, crate rates, the forecast from the same read) loads after the first paint, with its own line: what is read, percent, time left. */
let bgLoad = /** @type {ReturnType<typeof loadInto> | null} */ (null);
function loadBackground() {
  bgLoad?.destroy();
  const host = document.getElementById("nx-bg") || Object.assign(document.createElement("div"), { id: "nx-bg", className: "ui-lazy-status" }); host.hidden = false;
  if (!host.isConnected) document.getElementById("source-bar")?.after(host);
  bgLoad = loadInto(host, { label: "Loading price history, crate rates and forecast", load: async ({ progress }) => {
    let n = 0; const t = (what, p) => p.then(() => progress(++n / 2, `Read ${what} (${n} of 2)`));
    progress(0.02, "Asking the hub");
    await Promise.all([t("price history", loadHubHistory()), t("crate rates", applyHubCrates())]);
    if (!(await hubOnline())) throw new Error("the hub is off, so history, crate rates and the forecast are missing (your own imports still work)");
    return true;
  }, render: (_, el) => { draw(nothing, el); el.hidden = true; } });
}

// ---------- shared bits ----------
// Read the in-game Cash Inventory (js/inv-capture.js): adds what the game shows and the portfolio misses
function mountCapture() {
  const host = $("inv-capture"); if (!host || host.dataset.on) return; host.dataset.on = "1";
  /** @type {any} */ (window).__invCapture = mountInvCapture(host, {
    items: state.catalog.items, holdings: () => state.holdings, moreItems: async () => { try { const j = await hub("/api/items?site_category=Cash&limit=20000&fields=name,site_category,site_sub,icon_url"); return (j.items || j).filter((x) => x.site_category === "Cash" && x.icon_url).map((x) => ({ name: x.name, icon: x.icon_url, pet: x.site_sub === "Pet" })); } catch { return []; } },
    priceOn: (n, d) => priceOn(market(), n, d), dateForPrice: (n, p) => dateForPrice(market(), n, p),
    onAdd: ({ name, qty, price, date }) => {
      const paid = parseMeso(price || "");
      if (paid == null && String(price || "").trim()) { toast(`"${price}" is not a meso amount. Type it like 9.5M or 250K.`, { tone: "warn" }); return; }
      change(`add ${qty} ${name} from the game`, () => {
        const day = date || (paid != null ? dateForPrice(market(), name, paid) : null) || today();
        addHolding({ name, qty, buy_price: paid ?? priceOn(market(), name, day) ?? null, bought_at: day, price_set: paid != null, date_set: !!date });
      });
    },
  });
}
