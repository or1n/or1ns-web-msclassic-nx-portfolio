// MSClassic Cash Portfolio: page wiring. Logic lives in core.js (pure, tested); shared UI comes from /shared/.
import { initTheme, initTabs, initPanels } from "/shared/js/ui.mjs";
import { initShell } from "/shared/js/shell.mjs";
import { keepPosition } from "/shared/js/keep-position.mjs";
import { mountSourceBar } from "/shared/js/source-bar.mjs";
import { hubPriceList, hub, hubGameItems, hubUrl, GAME_SOURCE } from "/shared/js/hub.mjs";
import { nxPer1k } from "/shared/js/bento.mjs";
import { loadForecast, forecastView, forecastSortValue, FORECAST_TITLE } from "/shared/js/forecast.mjs";
import { trimImage } from "/shared/js/image.mjs";
import { startLoad } from "/shared/js/loader.mjs";
import { initCursor, bindCursorSize } from "/shared/js/cursor.mjs";
import { initTooltips } from "/shared/js/tooltip.mjs";
import { initFeedback, toast, withBusy, flash } from "/shared/js/feedback.mjs";
import { ask } from "/shared/js/dialog.mjs";
import { treeTableView } from "/shared/js/tree-table.mjs";
import { tableView } from "/shared/js/table-view.mjs";
import { html, render, fresh, draw, nothing, sty } from "/shared/js/view.mjs";
import { renderSeriesChart, pointsTable, seriesColor, COLORS as CHART_COLORS } from "/shared/js/chart.mjs";
import { addMathPanel, mathPanelView } from "/shared/js/math-logic.mjs";
import { emptyState, errorBanner } from "/shared/js/data-states.mjs";
import { initReorder, initDropZone } from "/shared/js/drag.mjs";
import { createHistory } from "/shared/js/history.mjs";
import { readCashCsv } from "./csv.js";
import {
  CURRENCIES, latestPrices, valueRows, totals, byCrate, crateStats, chanceAtLeast, portfolioSeries, purchaseHistory,
  sortHoldingRows, moveHolding, buildSnapshot, crateLabel, cratesOf, newestRate, itemSeries, crateStart, releaseLabel, mergeStacks, performance, priceOn, dateForPrice,
} from "./core.js";
import { mountInvCapture } from "./inv-capture.js";

/** @param {string} id @returns {any} */
const $ = (id) => document.getElementById(id);
const HEAD = { "Content-Type": "application/json", "x-cash-app": "1" };
const BASE = location.pathname.startsWith("/nx-portfolio/") ? "/nx-portfolio" : "";   // opened through the hub (127.0.0.1:8770/nx-portfolio/) or on its own port
const ITEM_TYPE = "application/x-cash-item";

const state = {
  catalog: null, snapshots: [], holdings: [], settings: { currency: "USD", nx_per_usd: 1000 },
  profile: null, profiles: [], rankPeriod: "total",
  view: "inventory", sort: { column: null, dir: 1 }, group: false, open: new Set(), pfFilter: "",
  mkSort: { column: "price", dir: -1 }, mkFilter: "", mkCrate: "all", hist: "meso", crateSort: { column: "ev", dir: -1 },
};

// ---------- formatting ----------
const meso = (n) => {
  if (n == null || Number.isNaN(n)) return "—";
  const a = Math.abs(n);
  const s = a >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : a >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : a >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : Math.round(n).toLocaleString("en-US");
  return s.replace(/\.0+([KMB])$/, "$1").replace(/(\.\d*?)0+([KMB])$/, "$1$2");
};
const full = (n) => (n == null ? "" : `${Math.round(n).toLocaleString("en-US")} meso`);
const money = (n, cur = state.settings.currency) => (n == null ? "—" : `${n < 0 ? "−" : ""}${CURRENCIES[cur]}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const pct = (x, d = 1) => (x == null ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(d)}%`);
const tone = (x) => (x == null || x === 0 ? "" : x > 0 ? "is-up" : "is-down");
const signed = (n, f) => (n == null ? "—" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${f(Math.abs(n))}`);
const today = () => new Date().toISOString().slice(0, 10);
const when = (iso) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** "Wednesday, October 21 (Start of Grand Launch) - Wednesday, November 4 7:59 AM" -> "Oct 21 – Nov 4" (full text in the tooltip) */
const shortWindow = (w) => (w || "").split(/\s+-\s+/).map((p) => p.replace(/^[A-Za-z]+day,\s*/, "").replace(/\s*\(.*?\)/g, "").replace(/\s+\d{1,2}:\d{2}\s*[AP]M/i, "").replace(/,\s*\d{4}/, "")
  .replace(/^([A-Z][a-z]{2})[a-z]*/, "$1")).join(" – ");
// Item icons at 100 %: the shared .pixel-icon box (--icon-box) fits the largest game icon, nothing is scaled.
const iconImg = (item) => (item?.icon
  ? html`<img class="pixel-icon item-icon" src=${item.icon} alt="" loading="lazy">`
  : html`<span class="pixel-icon item-icon item-icon--none" aria-hidden="true">?</span>`);
/** Cash Shop: the game's own Cash Shop button (UI/StatusBar3.img), kept locally. */
const SHOP = html`<img loading="lazy" decoding="async" class="shop-ico" src="assets/ui/cash-shop.png" alt="" width="28" height="28">`;
/** A crate as its icon (name in the tooltip and for screen readers); Cash Shop items get a coin. */
const crateIcon = (c, size = 28) => (c
  ? html`<span class="crate-ico" title=${crateLabel(c)}>${c.icon ? html`<img src=${c.icon} alt=${crateLabel(c)} width=${size} height=${size} loading="lazy">` : html`<span>${crateLabel(c).slice(0, 2)}</span>`}</span>`
  : html`<span class="crate-ico crate-ico--shop" title="Cash Shop (not from a crate)" aria-label="Cash Shop">${SHOP}</span>`);
const TRASH = html`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/></svg>`;
const CHEV = html`<span class="chev" aria-hidden="true"><svg viewBox="0 0 16 16" focusable="false"><path d="M6 3.5 10.5 8 6 12.5"/></svg></span>`;
const TT_CHEV = html`<span class="tt-chev" aria-hidden="true"><svg viewBox="0 0 16 16" focusable="false"><path d="M6 3.5 10.5 8 6 12.5"/></svg></span>`;

// ---------- server ----------
async function api(path, body) {
  const r = await fetch(BASE + path, body ? { method: "POST", headers: HEAD, body: JSON.stringify(body) } : { headers: HEAD });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Server answered ${r.status}`);
  return data;
}
const savePortfolio = () => (state.profile ? api("/api/portfolio", { profile: state.profile, holdings: state.holdings }) : Promise.resolve());
const me = () => state.profiles.find((p) => p.id === state.profile) || null;
const prefs = () => ({ show_money: true, view: "list", grid_sort: "value", add_date: "today", ...(me()?.prefs || {}) });
function setPref(patch) {
  const p = me();
  if (!p) return;
  p.prefs = { ...prefs(), ...patch };
  api("/api/profiles", { action: "prefs", id: p.id, prefs: patch }).catch(() => {});
}
const showMoney = () => prefs().show_money;
const avatarUrl = (p) => (p?.avatar ? `${BASE}/api/avatar/${encodeURIComponent(p.id)}/${p.avatar}` : null);
const avatarView = (p, size = 28) => {
  const u = avatarUrl(p);
  return u ? html`<img loading="lazy" decoding="async" class="avatar__img" src=${u} alt="" width=${size} height=${size}>` : html`<span class="avatar__letter">${(p?.name || "?").slice(0, 1).toUpperCase()}</span>`;
};
/** A money rate is entered and shown per 1,000 meso (e.g. €0.0266); it is kept as meso per 1 unit. */
const per1k = (mesoPerUnit) => (mesoPerUnit ? 1000 / mesoPerUnit : null);
const fmtPer1k = (mesoPerUnit, c = cur()) => (mesoPerUnit ? `${CURRENCIES[c]}${per1k(mesoPerUnit).toPrecision(4)} per 1K meso` : "—");
const saveNow = () => savePortfolio().catch((e) => toast(`Not saved: ${e.message}`, { tone: "bad" }));
// saving is off the critical path: the screen is drawn first, the write follows once the changes pause (and when the tab hides)
/** @type {ReturnType<typeof setTimeout> | 0} */ let saveTimer = 0;
const saveQuiet = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { saveTimer = 0; saveNow(); }, 350); };
const flushSave = () => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; saveNow(); } };
addEventListener("pagehide", flushSave);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushSave(); });

// every change to your inventory can be undone and redone, several steps back and forth
const history = createHistory({
  limit: 60,
  get: () => state.holdings,
  set: (v) => { state.holdings = v; saveQuiet(); renderAfterChange(); },
});
/** Record, change, save, redraw: the one way the inventory changes. */
function change(label, fn, key) {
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
}
// After an inventory change only the inventory and its totals are redrawn at once; the market table just updates its "You own" cells
// (a full redraw of ~1000 rows cost most of a second), and the crate and history views follow when the browser is idle.
/** @type {ReturnType<typeof setTimeout> | 0} */ let lateTimer = 0;
function renderAfterChange() {
  if (!state.catalog) return;
  renderPortfolio();
  if (state.mkSort.column === "owned" || !patchOwned()) renderMarket();
  clearTimeout(lateTimer);
  lateTimer = setTimeout(() => {
    const run = () => { renderCrates(); renderHistory(); if (state.view === "ranking") renderRanking(); };
    typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 800 }) : run();
  }, 60);
}
const saveSettings = () => api("/api/settings", state.settings);

// Price history from the hub (cozy.markets sales and snapshots, meso.watch sold lists), as one synthetic import a day. Never saved with your imports.
let HISTORY = [], marketMemo = null;
const market = () => {
  if (!HISTORY.length) return state.snapshots;
  const key = state.snapshots.length + ":" + HISTORY.length;
  if (marketMemo?.key !== key) marketMemo = { key, list: [...state.snapshots, ...HISTORY].sort((a, b) => a.taken_at.localeCompare(b.taken_at)) };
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
    renderAll();
  } catch { /* hub off: the catalog's own dates stay */ }
}
/** Drift the hub measured (per day), as a lookup from a time to the index level; null until the hub answers. */
let INFL = null;
const inflAt = (ms) => { if (!INFL?.days?.length) return null; const t = new Date(ms).toISOString().slice(0, 10); let v = INFL.days[0].index; for (const d of INFL.days) { if (d.t > t) break; v = d.index; } return v; };
async function loadInflation() {
  try { const r = await fetch("/api/inflation?best=1"); if (!r.ok) return; const j = await r.json(); if (j.best) { INFL = j.best; renderAll(); } } catch { /* hub off: no inflation line */ }
}
/** Per item from the hub: worn (ClassicRank), sold ever, volume, NX rate, 30-day forecast and buy / hold / sell. */
let INS = new Map(), INS_META = null;
async function loadInsights() {
  try { const r = await fetch("/api/cash-insights"); if (!r.ok) return; const j = await r.json(); INS = new Map(j.items.map((x) => [x.name, x])); INS_META = j; renderAll(); } catch { /* hub off: no insight columns */ }
}
const ins = (name) => INS.get(name) || null;
// the look-alike forecast for every item (hub /api/forecast, the same as the Market page)
// D4 NX Ledger: your holdings valued per stored day by the hub (POST /api/ledger/value); the maths stays on the server
let LEDGER = null;
async function loadLedger() {
  const hs = state.holdings.filter((h) => h.name && Number(h.qty) > 0).slice(0, 300);
  if (!hs.length) { LEDGER = null; return; }
  try {
    const r = await fetch("/api/ledger/value", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ holdings: hs.map((h) => ({ name: String(h.name).slice(0, 200), qty: Number(h.qty), ...(/^\d{4}-\d{2}-\d{2}$/.test(h.bought_at || "") ? { since: h.bought_at } : {}) })) }) });
    if (!r.ok) return;
    LEDGER = await r.json(); renderAll();
  } catch { /* hub off: only your imports are charted */ }
}
let FC = new Map();
/** Forecast for every item: heavy, so it loads after the first paint and never blocks the loader. */
function loadAllForecast() { return loadForecast({ all: true }, "").then((m) => { FC = m; renderAll(); }).catch(() => { /* hub off: no forecast column */ }); }
const fc = (name) => FC.get(String(name).toLowerCase()) || null;
const num0 = (n) => (n == null ? "—" : Math.round(n).toLocaleString("en-US"));
function adviceView(x) {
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
    for (const [name, pts] of Object.entries(series || {})) for (const p of pts) { if (!days.has(p.t)) days.set(p.t, []); days.get(p.t).push({ name, typical: p.price, sales: p.n }); }
    HISTORY = [...days.entries()].map(([d, items]) => ({ taken_at: d + "T12:00:00.000Z", source: "hub-history", synthetic: true, items, rates: {} }));
    marketMemo = null; renderAll();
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
  if (n) { marketMemo = null; renderAll(); }
}
async function load(profileId = null) {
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
  // lines saved before stacking existed are combined once (amounts added up, nothing lost)
  if (state.holdings.length !== s.holdings.length) saveQuiet();
  Object.assign(state.settings, s.settings || {});
  state.open = new Set(catalog.crates.map((c) => c.id).concat("shop"));
  L.done();   // the page can draw now; the rest loads after the first paint
  loadHubHistory(); applyHubCrates(); loadAllForecast();
}

// ---------- shared bits ----------
// Read the in-game Cash Inventory (js/inv-capture.js): adds what the game shows and the portfolio misses
function mountCapture() {
  const host = $("inv-capture"); if (!host || host.dataset.on) return; host.dataset.on = "1";
  /** @type {any} */ (window).__invCapture = mountInvCapture(host, {
    items: state.catalog.items, holdings: () => state.holdings, moreItems: async () => { try { const j = await hub("/api/items?site_category=Cash&limit=20000&fields=name,site_category,site_sub,icon_url"); return (j.items || j).filter((x) => x.site_category === "Cash" && x.icon_url).map((x) => ({ name: x.name, icon: x.icon_url, pet: x.site_sub === "Pet" })); } catch { return []; } },
    priceOn: (n, d) => priceOn(market(), n, d), dateForPrice: (n, p) => dateForPrice(market(), n, p),
    onAdd: ({ name, qty, price, date }) => change(`add ${qty} ${name} from the game`, () => {
      const paid = parseMeso(price || ""), day = date || (paid != null ? dateForPrice(market(), name, paid) : null) || today();
      const id = addHolding({ name, qty, buy_price: paid ?? priceOn(market(), name, day) ?? null, bought_at: day });
      const h = state.holdings.find((x) => x.id === id); if (h) { h.price_set = paid != null; h.date_set = !!date; }
    }),
  });
}
function itemByName(name) { return state.catalog.items.find((i) => i.name === name); }
// the release date is its own parameter (shown as a tag), so a date in brackets is dropped from the name: "Mystery Fashion Crate (Nov 18)" -> "Mystery Fashion Crate"
function crateText(c) { return crateLabel(c).replace(/ *[(][A-Za-z]+[.]? [0-9]{1,2}[)]/, "").replace(/, *[A-Za-z]+[.]? [0-9]{1,2}[)]/, ")").trim(); }
const cur = () => state.settings.currency;
const nxPer = () => (cur() === "EUR" ? state.settings.nx_per_eur || eurNxFromUsd() : state.settings.nx_per_usd || 1000);
function eurNxFromUsd() {
  // without your own NX-per-euro figure, use the dollar figure and your two meso rates
  const u = newestRate(state.snapshots, "USD"), e = newestRate(state.snapshots, "EUR");
  return u && e ? (state.settings.nx_per_usd || 1000) * (e.rate / u.rate) : null;
}

function renderInfo() {
  const last = state.snapshots[state.snapshots.length - 1];
  const prices = latestPrices(market());
  $("last-import").textContent = last
    ? `Last import ${when(last.taken_at)} · ${prices.size} items priced (${last.source || "meso.watch"})`
    : "No CSV imported yet. Export the Cash Shop list on meso.watch and press Import CSV.";
  const r = newestRate(state.snapshots, cur());
  $("rate-text").textContent = r
    ? `${fmtPer1k(r.rate)} (set ${when(r.taken_at)})`
    : `No ${cur()} rate yet: set one to see real money.`;
  $("rate-btn").hidden = !last;
  // real money on or off: the numbers stay, only hidden
  document.body.classList.toggle("no-money", !showMoney());
  document.querySelectorAll(".cur-btn").forEach((x) => { const on = showMoney() ? /** @type {any} */ (x).dataset.cur === cur() : /** @type {any} */ (x).dataset.cur === "off"; x.classList.toggle("is-active", on); x.setAttribute("aria-pressed", String(on)); });
  const p = me();
  $("profile-name").textContent = p ? p.name : "Make a profile";
  $("profile-sub").textContent = p ? [p.real_name, p.discord ? `@${p.discord}` : ""].filter(Boolean).join(" · ") : "";
  fresh(p ? avatarView(p, 48) : "+", $("profile-avatar"));
}

// ---------- portfolio ----------
const PF_COLS = [
  { key: "name", label: "Item", width: "230px", tip: "The item. Drag a row by its handle to set your own order. Click the name for its price history." },
  { key: "crate", label: "Crate", width: "52px", tip: "The crate it comes from (hover the icon for its name)." },
  { key: "qty", label: "Qty", width: "84px", cls: "num", tip: "How many you have. Scroll over it, or use − and +." },
  { key: "cost", label: "Paid", width: "86px", cls: "num", tip: "What you paid for one, in meso. Edit it; 9.5M and 250K work." },
  { key: "costTotal", label: "Total", width: "80px", cls: "num", tip: "Paid each × amount." },
  { key: "bought", label: "Bought", width: "128px", tip: "Release (the crate's first day) or a date; it picks the money rate for what you paid." },
  { key: "price", label: "Price", width: "80px", cls: "num", tip: "The typical market price now, each. Hover for its 24-hour change." },
  { key: "value", label: "Worth", width: "88px", cls: "num", tip: "Price now × amount." },
  { key: "pl", label: "Gain", width: "92px", cls: "num", tip: "Worth minus what you paid, in meso." },
  { key: "plPct", label: "Gain %", width: "76px", cls: "num", tip: "Gain as a share of what you paid: sort on it to see your best investments." },
  { key: "worn", label: "Worn", width: "84px", cls: "num", tip: "Characters wearing it (ClassicRank, all time). A worn copy can never be traded again: it is gone from the market." },
  { key: "advice", label: "Advice · 30 d", width: "130px", tip: "buy / hold / sell against the average Cash Shop item with its 30-day forecast, and under it what look-alike items did in 30 days. Hover for the numbers." },
  { key: "valueFx", label: "Worth $", width: "84px", cls: "num", money: true, tip: "Worth in real money at the newest rate." },
  { key: "plFx", label: "Gain $", width: "88px", cls: "num", money: true, tip: "Real money now minus real money then: a meso gain can be a loss once meso lose value." },
  { key: "actions", label: "", width: "44px", cls: "c-act", tip: "" },
];

function pfRows() {
  let rows = valueRows(state.holdings, state.catalog, market(), cur());
  const q = state.pfFilter.trim().toLowerCase();
  if (q) rows = rows.filter((r) => r.item.name.toLowerCase().includes(q) || crateText(r.crate).toLowerCase().includes(q) || (r.h.note || "").toLowerCase().includes(q));
  for (const r of rows) { r.insight = ins(r.item.name); r.forecast = fc(r.item.name); }
  return state.sort.column ? sortHoldingRows(rows, state.sort.column, state.sort.dir) : sortHoldingRows(rows, "order", 1);
}

function renderSummary() {
  const rows = valueRows(state.holdings, state.catalog, market(), cur());
  const t = totals(rows);
  const r = newestRate(state.snapshots, cur());
  const infl = rows.find((x) => x.inflation != null)?.inflation ?? null;
  const oldest = rows.filter((x) => x.buyRate).sort((a, b) => a.buyRate.taken_at.localeCompare(b.buyRate.taken_at))[0];
  const stat = (label, value, note = "", cls = "", tip = "") => html`<div class="stat" title=${tip || nothing}><div class="stat__label">${label}</div><div class=${`stat__value ${cls}`}>${value}</div>${note ? html`<div class="stat__note">${note}</div>` : ""}</div>`;
  const sells = rows.filter((x) => ins(x.item.name)?.action === "sell").length;
  fresh([
    INS_META?.nx_rate ? stat("NX rate", nxPer1k(INS_META.nx_rate), "median of the items bought with NX", "", "Price ÷ NX price over every NX item with 5+ sales") : "",
    INS.size ? stat("To let go", String(sells), "items scoring under the Cash Shop average", sells ? "down" : "", "Advice 'sell': their forecast is under the average Cash Shop item; selling frees mesos for items that rise") : "",
    stat("Worth now", meso(t.value), `${t.count} lines · ${t.qty} items${t.unpriced ? ` · ${t.unpriced} without a price` : ""}`, "", full(t.value)),
    stat("Paid", meso(t.cost), "what you entered", "", full(t.cost)),
    stat("Gain in meso", signed(t.pl, meso), pct(t.plPct), tone(t.pl), full(t.pl)),
    ...(showMoney() ? [
    stat(`Worth in ${cur()}`, money(t.valueFx), r ? fmtPer1k(r.rate) : "set a money rate"),
    stat(`Gain in ${cur()}`, money(t.plFx), t.costFx ? pct(t.plFx / t.costFx) : "needs a rate at buy time", tone(t.plFx),
      "Real money now minus what you paid in real money then."),
    stat("Meso vs money", infl == null ? "—" : pct(infl), oldest ? `since ${oldest.buyRate.taken_at.slice(0, 10)}: ${infl > 0 ? "meso lost value" : infl < 0 ? "meso gained value" : "no change"}` : "needs two rates",
      infl > 0 ? "is-down" : infl < 0 ? "is-up" : "", "How many more meso one unit of money buys now than at your oldest purchase."),
    ] : []),
  ], $("summary"));
}

function pfCell(c, r) {
  const h = r.h;
  switch (c.key) {
    case "name": return html`<div class="item-cell">${state.sort.column ? "" : html`<span class="drag-handle" title="Drag to move (or Alt+↑/↓ on the row)" aria-hidden="true">⠿</span>`}${iconImg(r.item)}<button type="button" class="link-btn strong one-line" data-info=${r.item.name} title=${`${r.item.name}${h.note ? ` · ${h.note}` : ""}: price history`}>${r.item.name}</button>${h.note ? html`<span class="note-dot" title=${h.note} aria-label=${`Note: ${h.note}`}>✎</span>` : ""}</div>`;
    case "crate": return crateIcon(r.crate);
    case "qty": return html`<div class="stepper stepper--sm" data-id=${h.id} title="Scroll over it, or use − and +">
      <button type="button" data-step="-1" aria-label="One less">−</button>
      <input type="text" inputmode="numeric" .value=${String(h.qty ?? "")} data-edit="qty" data-id=${h.id} aria-label=${`Amount of ${r.item.name}`}>
      <button type="button" data-step="1" aria-label="One more">+</button></div>`;
    case "cost": return html`<input class="cell-input input--num" type="text" inputmode="numeric" .value=${h.buy_price == null ? "" : h.buy_price.toLocaleString("en-US")} placeholder="meso" data-edit="buy_price" data-id=${h.id} aria-label=${`Paid each for ${r.item.name}`} title="Meso you paid for one. You can type 9.5M or 250K.">`;
    case "costTotal": return r.cost == null ? "—" : html`<span class=${r.qty > 1 ? "" : "muted"} title=${full(r.cost)}>${meso(r.cost)}</span>`;
    case "bought": {
      const rel = h.bought_at === "release";
      const start = crateStart(r.crate);
      return html`<div class="bought">
        <select class="cell-input" data-edit="bought_mode" data-id=${h.id} aria-label="Bought on release or on a date">
          <option value="release" ?selected=${rel} ?disabled=${!start}>Release${start ? ` · ${new Date(start + "T12:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}</option>
          <option value="date" ?selected=${!rel}>Date</option></select>
        ${rel ? "" : html`<input class="cell-input" type="date" .value=${h.bought_at || ""} data-edit="bought_at" data-id=${h.id} aria-label="Bought on">`}</div>`;
    }
    case "price": return html`<span class=${tone(r.change_24h)} title=${r.priced_at ? `Typical price, import of ${when(r.priced_at)}${r.change_24h ? ` · 24h ${pct(r.change_24h / 100, 0)}` : ""}` : "No price in your imports yet"}>${meso(r.price)}</span>`;
    case "value": return html`<span class="strong" title=${full(r.value)}>${meso(r.value)}</span>`;
    case "pl": return r.pl == null ? "—" : html`<span class=${tone(r.pl)} title=${full(r.pl)}>${signed(r.pl, meso)}</span>`;
    case "plPct": return r.plPct == null ? "—" : html`<span class=${`badge badge--delta ${tone(r.plPct)}`}>${pct(r.plPct)}</span>`;
    case "worn": { const x = ins(r.item.name); return x?.worn == null ? html`<span class="muted">—</span>` : html`<span title=${`7 days ${num0(x.worn_7d)} · 1 day ${num0(x.worn_1d)} · rank ${x.worn_rank ?? "—"}`}>${num0(x.worn)}</span>`; }
    case "advice": return html`${adviceView(ins(r.item.name))}<div class="small">${forecastView(fc(r.item.name))}</div>`;
    case "valueFx": return money(r.valueFx);
    case "plFx": return r.plFx == null ? html`<span class="small muted" title="Needs a money rate at the purchase date and now">—</span>` : html`<span class=${tone(r.plFx)} title=${r.inflation ? `Meso per ${cur()} changed ${pct(r.inflation, 0)} since you bought` : ""}>${money(r.plFx)}</span>`;
    case "actions": return html`<button class="icon-btn icon-btn--danger" type="button" data-remove=${h.id} aria-label=${`Remove ${r.item.name}`} title="Remove from your inventory (Undo brings it back)">${TRASH}</button>`;
    default: return "";
  }
}

function groupCell(c, node, { open }) {
  const t = node.totals;
  switch (c.key) {
    case "name": return html`<button type="button" class="tt-toggle" data-toggle-node=${node.id} aria-expanded=${String(open)} title=${`${open ? "Close" : "Open"} this crate`}>${TT_CHEV}${node.crate?.icon ? html`<img loading="lazy" decoding="async" class="item-icon" src=${node.crate.icon} alt="" width="24" height="24">` : ""}<span class="tt-name">${node.name}</span></button>${releaseLabel(node.crate) ? html` <span class="badge badge--info badge--sm badge--after" title="Release date of this crate">${releaseLabel(node.crate)}</span>` : ""}`;
    case "crate": return html`<span class="small muted">${node.children.length} ${node.children.length === 1 ? "line" : "lines"}</span>`;
    case "qty": return html`<span class="strong">${t.qty}</span>`;
    case "costTotal": return meso(t.cost);
    case "value": return html`<span class="strong" title=${full(t.value)}>${meso(t.value)}</span>`;
    case "pl": return t.pl == null ? "—" : html`<span class=${tone(t.pl)}>${signed(t.pl, meso)}</span>`;
    case "plPct": return t.plPct == null ? "—" : html`<span class=${`badge badge--delta ${tone(t.plPct)}`}>${pct(t.plPct)}</span>`;
    case "valueFx": return money(t.valueFx);
    case "plFx": return t.plFx == null ? "—" : html`<span class=${tone(t.plFx)}>${money(t.plFx)}</span>`;
    default: return "";
  }
}

function renderPortfolio() {
  renderSummary();
  const rows = pfRows();
  const host = $("pf-table");
  if (!state.holdings.length) {
    fresh(html`<div class="empty-state"><p class="strong">Your inventory is empty.</p><p class="small muted">Drag a cash item from the list below onto this window, or press + on its row.</p></div>`, host);
    return;
  }
  if (!rows.length) { fresh(emptyState({ kind: "filtered", what: "items", hint: `Filter: “${state.pfFilter}”` }), host); return; }
  const mode = prefs().view;
  state.group = mode === "crate";
  document.querySelectorAll(".win-tab[data-mode]").forEach((x) => { const on = /** @type {any} */ (x).dataset.mode === mode; x.classList.toggle("is-active", on); x.setAttribute("aria-selected", String(on)); });
  $("grid-sort").hidden = mode !== "grid";
  $("grid-sort").value = prefs().grid_sort;
  if (mode === "grid") { renderGrid(host, rows); return; }
  const cols = PF_COLS.filter((c) => showMoney() || !c.money).map((c) => (c.key === "valueFx" ? { ...c, label: `Worth ${CURRENCIES[cur()]}` } : c.key === "plFx" ? { ...c, label: `Gain ${CURRENCIES[cur()]}` } : c));
  const leaf = (r) => ({ kind: "item", id: r.h.id, item: { ...r, key: r.h.id } });
  const tree = state.group
    ? byCrate(rows).map((g) => ({ kind: "group", id: g.key, name: crateText(g.crate), crate: g.crate, totals: g.totals, children: g.rows.map(leaf) }))
    : rows.map(leaf);
  // draw (not fresh): lit keeps the existing rows and only touches what changed, so one added item adds one row
  draw(treeTableView({ tree, open: state.open, columns: cols, sort: state.sort, cell: pfCell, groupCell, label: "Inventory", tableClass: "pf-table sort-table--rows" }), host);
  // only your own order can be dragged (a sorted list has no place to drop into)
  host.querySelectorAll("tr.tt-row--item").forEach((tr) => { tr.draggable = !state.sort.column; tr.tabIndex = 0; });
  $("pf-hint").hidden = false;
}

/**
 * The in-game look: a framed window with a CASH tab, square slots holding the item icon with its amount at the
 * bottom right (like the MapleStory inventory), and your meso worth at the bottom. Hover for details, click for history.
 */
function renderGrid(host, rows) {
  const key = prefs().grid_sort;
  const dir = key === "name" || key === "crate" || key === "order" ? 1 : -1;
  const sorted = sortHoldingRows(rows, key, dir);
  const t = totals(rows);
  const slots = sorted.map((r) => {
    const tip = [r.item.name, `×${r.qty}`, `Worth ${meso(r.value)}`, r.pl != null ? `Gain ${signed(r.pl, meso)} (${pct(r.plPct)})` : "", crateText(r.crate)].filter(Boolean).join(" · ");
    return html`<button type="button" class="inv-slot" data-info=${r.item.name} title=${tip} aria-label=${tip}>
      ${r.item.icon ? html`<img src=${r.item.icon} alt="" loading="lazy">` : html`<span class="muted">?</span>`}
      ${r.qty > 1 ? html`<span class="inv-slot__qty">${r.qty}</span>` : ""}
      ${key === "plPct" && r.plPct != null ? html`<span class=${`inv-slot__tag ${tone(r.plPct)}`}>${pct(r.plPct, 0)}</span>` : key === "pl" && r.pl != null ? html`<span class=${`inv-slot__tag ${tone(r.pl)}`}>${signed(r.pl, meso)}</span>` : key === "value" && r.value != null ? html`<span class="inv-slot__tag">${meso(r.value)}</span>` : ""}
    </button>`;
  });
  fresh(html`<div class="ms-inv">
    <div class="ms-inv__grid">${slots}</div>
    <div class="ms-inv__foot"><span class="ms-inv__coin" aria-hidden="true"></span><span title=${full(t.value)}>${t.value == null ? "—" : Math.round(t.value).toLocaleString("en-US")}</span>
      <span class=${`small ${tone(t.pl)}`}>${t.pl == null ? "" : `${signed(t.pl, meso)} · ${pct(t.plPct)}`}</span></div>
  </div>`, host);
}

function setHolding(id, field, raw) {
  const h = state.holdings.find((x) => x.id === id);
  if (!h) return;
  const what = { qty: "amount", buy_price: "price paid", bought_at: "date", bought_mode: "date" }[field];
  change(`${what} of ${h.name}`, () => {
    const x = state.holdings.find((y) => y.id === id);
    if (field === "qty") x.qty = Math.max(0, Math.round(Number(raw) || 0));
    else if (field === "bought_mode") x.bought_at = raw === "release" ? "release" : today();
    else if (field === "buy_price") { x.buy_price = parseMeso(raw); x.price_set = x.buy_price != null; if (x.price_set && !x.date_set) { const d = dateForPrice(market(), x.name, x.buy_price); if (d) x.bought_at = d; } }
    else if (field === "bought_at") { x.bought_at = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null; x.date_set = !!x.bought_at; if (x.date_set && !x.price_set) { const v = priceOn(market(), x.name, x.bought_at); if (v != null) x.buy_price = Math.round(v); } }
  }, id);   // you only need to remember one of the two: the price paid gives the day it cost that, the day gives that day's price
}

/** "9.5M", "250k", "1,200,000" -> meso; "" -> null */
export function parseMeso(raw) {
  const s = String(raw ?? "").trim().replace(/,/g, "").replace(/\s*meso$/i, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([kmb])?$/i);
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || "").toLowerCase()] || 1));
}

function addHolding({ name, qty = 1, buy_price = null, bought_at = today(), crate = null, note = "" }) {
  // an item of a crate that is not released yet cannot have been bought
  const cr = crate ? state.catalog.crates.find((c) => c.id === crate) : cratesOf(state.catalog, name)[0];
  const start = cr ? crateStart(cr) : null;
  if (start && start > today()) { toast(`${name} is from ${crateLabel(cr)}, released ${start}: not added yet.`, { tone: "warn" }); return null; }
  const order = state.holdings.reduce((m, h) => Math.max(m, h.order ?? 0), -1) + 1;
  const id = `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  state.holdings.push({ id, name, qty, buy_price, bought_at, crate: crate || cratesOf(state.catalog, name)[0]?.id || null, note, order });
  return id;
}

async function addDialog(preset = "") {
  const prices = latestPrices(market());
  const options = state.catalog.items.map((i) => html`<option value=${i.name}></option>`);
  const ok = await ask({
    title: "Add an item",
    ok: "Add",
    html: html`<div class="stack add-form">
      <label class="field"><span class="field__label">Item</span>
        <input class="input" name="name" list="all-items" value=${preset} placeholder="Type to search" autocomplete="off" required></label>
      <datalist id="all-items">${options}</datalist>
      <div class="add-form__row">
        <label class="field"><span class="field__label">Amount</span><input class="input" name="qty" type="number" min="1" step="1" value="1"></label>
        <label class="field"><span class="field__label">Paid each (meso)</span><input class="input" name="paid" placeholder="e.g. 9.5M" inputmode="numeric"></label>
        <label class="field"><span class="field__label">Bought on</span><input class="input" name="date" type="date" value=${today()}></label>
      </div>
      <label class="field"><span class="field__label">Crate</span><select class="select" name="crate"><option value="">Found from the item</option>${state.catalog.crates.map((c) => html`<option value=${c.id}>${crateText(c)}</option>`)}</select></label>
      <label class="field"><span class="field__label">Note</span><input class="input" name="note" placeholder="Optional"></label>
      <p class="small muted" id="add-price">Leave “Paid” empty to use today's price.</p>
    </div>`,
  });
  const d = document.querySelector("dialog.ask");
  if (!ok) return;
  const v = (n) => /** @type {any} */ (d).querySelector(`[name=${n}]`).value;
  const name = v("name").trim();
  const item = state.catalog.items.find((i) => i.name.toLowerCase() === name.toLowerCase());
  if (!item) { toast(`“${name}” is not in the item list. Pick a name from the suggestions.`, { tone: "warn" }); return; }
  const paid = parseMeso(v("paid"));
  const fields = { name: item.name, qty: Math.max(1, Math.round(Number(v("qty")) || 1)), buy_price: paid ?? prices.get(item.name)?.typical ?? null, bought_at: v("date") || today(), crate: v("crate") || null, note: v("note").trim() };
  let id;
  change(`add ${item.name}`, () => { id = addHolding(fields); });
  flashRow(id);
}

function quickAdd(name) {
  const p = latestPrices(market()).get(name);
  let id;
  const bought = addDateFor(name);
  change(`add ${name}`, () => { id = addHolding({ name, buy_price: p?.typical ?? null, bought_at: bought }); }, name);
  // stacking may have merged it into an existing line: light that one up
  id = state.holdings.find((h) => h.id === id)?.id || state.holdings.find((h) => h.name === name && h.bought_at === bought)?.id;
  flashRow(id);
  toast(`${name} added${p ? ` at ${meso(p.typical)}` : ""}.`, { tone: "good", action: { label: "Undo", run: () => history.undo() } });
}

function removeHolding(id) {
  const h = state.holdings.find((x) => x.id === id);
  if (!h) return;
  change(`remove ${h.name}`, () => { state.holdings = state.holdings.filter((x) => x.id !== id); }, id);
  toast(`${h.name} removed.`, { tone: "good", action: { label: "Undo", run: () => history.undo() } });
}

/** Briefly light up the row of a holding that just arrived. */
function flashRow(id) {
  const tr = $("pf-table").querySelector(`tr[data-key="${CSS.escape(id || "")}"]`);
  if (!tr) return;
  tr.classList.add("is-new");
  setTimeout(() => tr.classList.remove("is-new"), 1600);
}

// ---------- market ----------
const MK_COLS = [
  { key: "add", label: "", width: "48px", sort: false },
  { key: "name", label: "Item", width: "240px", tip: "Item name. Click it for its price history." },
  { key: "owned", label: "You own", width: "76px", cls: "num", tip: "How many you have in your inventory, to check you added the right amount." },
  { key: "crate", label: "Crate", width: "64px", tip: "The crate it comes from (hover the icon), with its drop rate." },
  { key: "price", label: "Price", width: "96px", cls: "num", tip: "Typical market price." },
  { key: "change", label: "24h", width: "80px", cls: "num", tip: "Price change in the last 24 hours." },
  { key: "trend", label: "7 days", width: "90px", cls: "num", tip: "Price trend over 7 days." },
  { key: "sales", label: "Sales", width: "80px", cls: "num", tip: "Sales meso.watch counted: a low count means a less reliable price." },
  { key: "sold", label: "Sold", width: "90px", cls: "num", tip: "Times sold, all time: the highest of cozy.markets and meso.watch (they see mostly the same shops)." },
  { key: "listed", label: "Listed", width: "90px", cls: "num", tip: "Listings cozy.markets has seen, all time." },
  { key: "worn", label: "Worn", width: "80px", cls: "num", tip: "Characters wearing it (ClassicRank, all time): copies that can never be traded again." },
  { key: "volume", label: "Volume", width: "90px", cls: "num", tip: "Mesos that changed hands: the biggest of the sales seen one by one, meso.watch's volume, or sold ever × median sold price." },
  { key: "nx", label: "🪙 per 1K NX", width: "110px", cls: "num", tip: "For items bought with NX: what 1,000 NX of it costs in mesos. Green: fewer mesos than the median NX item (a good buy for mesos); red: more." },
  { key: "advice", label: "Advice · 30 d", width: "130px", tip: "buy / hold / sell against the average Cash Shop item with its 30-day forecast, and under it what look-alike items did in 30 days." },

];

/** Update only the "You own" cells that changed; false when the table is not drawn yet. */
function patchOwned() {
  const host = $("mk-table");
  if (host.querySelector("[data-tt-win]")) return false;   // a windowed table draws the rows in view from the state: redraw it
  const rows = host.querySelectorAll("tr[data-item][data-owned]");
  if (!rows.length) return false;
  const owned = new Map();
  for (const h of state.holdings) owned.set(h.name, (owned.get(h.name) || 0) + (Number(h.qty) || 0));
  for (const tr of /** @type {any} */ (rows)) {
    const n = owned.get(tr.dataset.item) || 0;
    if (String(n) === tr.dataset.owned) continue;
    tr.dataset.owned = String(n);
    tr.classList.toggle("is-owned", n > 0);
    const td = tr.children[2];
    if (td) fresh(ownedCell(n), td);
  }
  return true;
}
const ownedCell = (n) => (n ? html`<span class="badge badge--solid" title=${`You own ${n}`}>×${n}</span>` : html`<span class="muted">—</span>`);

function marketRows() {
  const prices = latestPrices(market());
  const owned = new Map();
  for (const h of state.holdings) owned.set(h.name, (owned.get(h.name) || 0) + (Number(h.qty) || 0));
  return state.catalog.items.map((i) => {
    const p = prices.get(i.name);
    const crates = i.crates.map((id) => state.catalog.crates.find((c) => c.id === id)).filter(Boolean);
    const rate = crates.length ? crates[0].items.find((x) => x.name === i.name)?.rate ?? null : null;
    return { i, p, crates, rate, price: p?.typical ?? null, change: p?.change_24h ?? null, trend: p?.trend_7d ?? null, sales: p?.sales ?? null, owned: owned.get(i.name) || 0 };
  });
}

/** Names of every market row after the filters (the table draws only the rows in view, so "Copy names" reads this). */
let shownNames = /** @type {string[]} */ ([]);
function renderMarket() {
  let rows = marketRows();
  const q = state.mkFilter.trim().toLowerCase();
  if (q) rows = rows.filter((r) => r.i.name.toLowerCase().includes(q));
  if (state.mkCrate === "shop") rows = rows.filter((r) => !r.crates.length);
  else if (state.mkCrate !== "all") rows = rows.filter((r) => r.i.crates.includes(state.mkCrate));
  const { column, dir } = state.mkSort;
  const get = { name: (r) => r.i.name.toLowerCase(), crate: (r) => (r.crates[0] ? crateText(r.crates[0]) : "~"), price: (r) => r.price, change: (r) => r.change, trend: (r) => r.trend, sales: (r) => r.sales, owned: (r) => r.owned, sold: (r) => ins(r.i.name)?.sold_total, listed: (r) => ins(r.i.name)?.listed_now, worn: (r) => ins(r.i.name)?.worn, volume: (r) => ins(r.i.name)?.volume, nx: (r) => { const v = ins(r.i.name)?.nx_rate; return v || null; }, advice: (r) => ins(r.i.name)?.score, fc: (r) => forecastSortValue(fc(r.i.name)) }[column];
  if (get) rows.sort((a, b) => { const x = get(a), y = get(b); if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * dir; });
  $("mk-count").textContent = `${rows.length} items`;
  const head = MK_COLS.map((c) => c.sort === false ? html`<th ${sty(`width:${c.width}`)}></th>` : html`<th class=${c.cls || ""} ${sty(`width:${c.width}`)} aria-sort=${column === c.key ? (dir > 0 ? "ascending" : "descending") : "none"}><button type="button" class="tt-sort" data-mksort=${c.key} title=${`${c.tip} Click to sort.`}>${c.label}</button></th>`);
  const extra = (x, name) => html`<td class="num">${num0(x?.sold_total)}</td><td class="num">${num0(x?.listed_now)}</td><td class="num" title=${x?.worn_7d != null ? `7 days ${num0(x.worn_7d)}` : ""}>${num0(x?.worn)}</td><td class="num" title=${full(x?.volume)}>${meso(x?.volume)}</td><td class="num">${x?.nx_rate ? html`<span class=${x.nx_deal && x.nx_deal !== "fair" ? (x.nx_deal.startsWith("cheap") ? "up" : "down") : ""}>${nxPer1k(x.nx_rate)}</span>` : "—"}</td><td>${adviceView(x)}<div class="small">${forecastView(fc(name))}</div></td>`;
  shownNames = rows.map((r) => r.i.name);
  const rowTpl = (r) => html`<tr data-item=${r.i.name} data-owned=${r.owned} draggable="true" class=${r.owned ? "is-owned" : ""} title="Drag onto Inventory to add it">
      <td><button class="icon-btn icon-btn--soft" type="button" data-add=${r.i.name} aria-label=${`Add ${r.i.name}`} title="Add one at today's price (Shift+click: set amount, price and date first)">+</button></td>
      <td><div class="item-cell"><span class="drag-handle" aria-hidden="true">⠿</span>${iconImg(r.i)}<button type="button" class="link-btn strong one-line" data-info=${r.i.name} title=${`${r.i.name}: price history`}>${r.i.name}</button></div></td>
      <td class="num">${ownedCell(r.owned)}</td>
      <td class="small"><div class="crate-cell">${r.crates.length ? html`${r.crates.map((c) => crateIcon(c, 24))}${r.rate != null ? html` <span class="muted">${r.rate}%</span>` : ""}` : html`${crateIcon(null)}${r.i.nx_price ? html` <span class="muted">${r.i.nx_price.toLocaleString("en-US")} NX</span>` : r.i.on_sale === false ? html` <span class="muted">off sale</span>` : ""}`}</div></td>
      <td class="num strong" title=${full(r.price)}>${meso(r.price)}</td>
      <td class=${`num ${tone(r.change)}`}>${r.change == null ? "—" : pct(r.change / 100, 0)}</td>
      <td class=${`num ${tone(r.trend)}`}>${r.trend == null ? html`<span class="muted small">${r.p?.trend_note || "—"}</span>` : pct(r.trend / 100, 0)}</td>
      <td class=${`num ${r.sales != null && r.sales < 10 ? "muted" : ""}`}>${r.sales ?? "—"}</td>
      ${extra(ins(r.i.name), r.i.name)}</tr>`;
  fresh(rows.length
    ? tableView({ columns: MK_COLS.map((c) => ({ key: c.key, label: c.label })), rows, rowTpl, headTpl: () => head, appSort: true, filters: false, fit: false, tableClass: "sort-table--rows", wrapClass: "mk", label: "Market items" })
    : emptyState({ kind: "filtered", what: "items" }), $("mk-table"));
}

/** Crate filter as a row of crate icons: All, each crate, Cash Shop. */
function renderCrateFilter() {
  const btn = (id, inner, label) => html`<button type="button" class=${`crate-pick__btn${state.mkCrate === id ? " is-active" : ""}`} data-crate=${id} aria-pressed=${String(state.mkCrate === id)} title=${label} aria-label=${label}>${inner}</button>`;
  fresh([btn("all", "All", "All crates and Cash Shop items"),
    ...state.catalog.crates.map((c) => btn(c.id, c.icon ? html`<img loading="lazy" decoding="async" src=${c.icon} alt="" width="28" height="28">` : crateText(c).slice(0, 2), crateText(c))),
    btn("shop", SHOP, "Cash Shop (not from a crate)")], $("mk-crate"));
}

/** One item's price over your imports, with a link to look it up on meso.watch yourself. */
async function itemInfo(name) {
  const item = itemByName(name);
  const series = itemSeries(market(), name);
  const p = latestPrices(market()).get(name);
  const crates = (item?.crates || []).map((id) => state.catalog.crates.find((c) => c.id === id)).filter(Boolean);
  const owned = state.holdings.filter((h) => h.name === name).reduce((s, h) => s + (Number(h.qty) || 0), 0);
  const first = series[0]?.price, last = series[series.length - 1]?.price;
  const stat = (label, value, cls = "") => html`<div class="stat"><div class="stat__label">${label}</div><div class=${`stat__value ${cls}`}>${value}</div></div>`;
  const done = ask({
    title: name,
    ok: owned ? "Add one more" : "Add to inventory",
    cancel: "Close",
    wide: true,
    html: html`<div class="item-info">
      <div class="item-info__head">${iconImg(item)}<div class="small">${crates.length ? crates.map((c, i) => html`${i ? html`<br>` : ""}${crateIcon(c, 22)} ${crateText(c)}`) : "Cash Shop"}${owned ? html`<div class="strong">You own ${owned}</div>` : ""}</div></div>
      <div class="stats stats--compact">
        ${stat("Price now", meso(p?.typical))}
        ${stat("24h", p?.change_24h == null ? "—" : pct(p.change_24h / 100, 0), tone(p?.change_24h))}
        ${stat("7 days", p?.trend_7d == null ? "—" : pct(p.trend_7d / 100, 0), tone(p?.trend_7d))}
        ${stat(`Since ${series[0] ? series[0].t.slice(0, 10) : "first import"}`, first && last ? pct(last / first - 1, 0) : "—", tone(first && last ? last - first : 0))}
      </div>
      <div id="item-chart" class="item-info__chart"></div>
      <p class="small muted">${series.length} ${series.length === 1 ? "import" : "imports"} with a price. Each CSV you import adds a point. <a href="https://meso.watch/" target="_blank" rel="noopener">Look it up on meso.watch</a> for its full sales history, or <a href="https://msclassicfashion.com/en" target="_blank" rel="noopener">try it on at MSClassic Fashion</a>.</p>
    </div>`,
  });
  renderSeriesChart($("item-chart"), [
    { key: "price", name: "Typical price (meso)", cls: "s-worth", points: series.map((s) => ({ t: s.t, y: s.price })) },
  ], { unit: "meso", digits: 0, empty: "No price yet: import a CSV." });
  if (await done) quickAdd(name);
}

// ---------- crates ----------
function crateMoney(stats) {
  // the crate's price in money, and in meso at your rate, so its worth can be compared with what it costs
  const r = newestRate(state.snapshots, cur());
  const c = stats.crate;
  const price = c.price_unit === "NX" && c.price_nx && nxPer() ? c.price_nx / nxPer() : null;
  return { price, mesoCost: price != null && r ? price * r.rate : null, evFx: stats.ev != null && r ? stats.ev / r.rate : null };
}

function renderCrates() {
  const all = crateStats(state.catalog, market(), state.holdings);
  const rows = all.map((s) => ({ s, m: crateMoney(s) }));
  const { column, dir } = state.crateSort;
  const get = { name: (x) => crateText(x.s.crate), ev: (x) => x.s.ev, perNx: (x) => x.s.perNx ?? null, coverage: (x) => x.s.coverage, owned: (x) => x.s.ownedValue, items: (x) => x.s.items.length, top: (x) => x.s.top?.price }[column];
  if (get) rows.sort((a, b) => { const x = get(a), y = get(b); if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * dir; });
  const cols = [["name", "Crate"], ["items", "Items"], ["ev", "Worth of one"], ["perNx", "🪙 per 1K NX"], ["value", `Worth vs price (${cur()})`], ["coverage", "Priced"], ["top", "Best item"], ["owned", "You own"]];
  const head = cols.map(([k, l]) => html`<th class=${k === "name" ? "" : "num"} ${sty(`width:${{ name: "330px", top: "220px" }[k] || "auto"}`)} aria-sort=${column === k ? (dir > 0 ? "ascending" : "descending") : "none"}><button type="button" class="tt-sort" data-crsort=${k} title=${`Sort by ${l}`}>${l}</button></th>`);
  const body = rows.map(({ s, m }) => {
    const c = s.crate;
    const ratio = m.evFx != null && m.price ? m.evFx / m.price : null;
    return html`<tr>
      <td><a class="item-cell" href=${`#crate-${c.id}`}>${c.icon ? html`<img loading="lazy" decoding="async" class="item-icon" src=${c.icon} alt="" width="32" height="32">` : ""}<span><span class="strong">${crateText(c)}</span><br><span class="small muted" title=${c.window ? `UTC: ${c.window}` : ""}>${c.price_nx ? `${c.price_nx.toLocaleString("en-US")} ${c.price_unit}` : ""}${c.window ? ` · ${shortWindow(c.window)}` : ""}</span></span></a></td>
      <td class="num">${s.items.length}</td>
      <td class="num strong" title="Expected meso from opening one: rate × price of every priced item">${meso(s.ev)}</td>
      <td class="num" title="Mesos of expected worth you get for 1,000 NX (worth of one ÷ NX price × 1,000)">${s.perNx == null ? "—" : nxPer1k(s.perNx)}</td>
      <td class="num" title=${m.price != null ? `One crate costs ${money(m.price)} at ${Math.round(nxPer())} NX per ${cur()}` : "Needs a money rate"}>${m.evFx == null ? "—" : html`${money(m.evFx)} <span class="muted">/ ${money(m.price)}</span>${ratio != null ? html`<div class=${`small ${ratio >= 1 ? "is-up" : "is-down"}`}>${pct(ratio - 1, 0)}</div>` : ""}`}</td>
      <td class="num" title="Share of the drop chance that has a market price">${Math.round(s.coverage * 100)}%</td>
      <td class="small">${s.top ? html`${s.top.name}<br><span class="muted">${meso(s.top.price)} · ${s.top.rate}%</span>` : "—"}</td>
      <td class="num">${s.owned ? html`${s.owned}<div class="small muted">${meso(s.ownedValue)}</div>` : ""}</td></tr>`;
  });
  fresh(html`<div class="table-wrap"><table class="sort-table crate-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`, $("crate-table"));
  $("crate-note").textContent = `Worth of one = Σ rate × price over priced items. Money uses ${Math.round(nxPer() || 1000)} NX per ${cur()}${state.settings.nx_per_usd === 1000 ? " (Nexon's list price)" : ""}.`;

  fresh(all.map((s) => {
    const c = s.crate;
    const m = crateMoney(s);
    const better = m.mesoCost != null ? chanceAtLeast(s, m.mesoCost) : null;
    const items = [...s.items].sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
    return html`<details class="tile-surface panel" id=${`crate-${c.id}`}>
      <summary class="tile__head panel__head">${CHEV}<div class="panel__title">${c.icon ? html`<img loading="lazy" decoding="async" class="item-icon" src=${c.icon} alt="" width="28" height="28">` : ""}<span class="strong">${crateText(c)}</span>
        <span class="small muted">${s.items.length} items · worth ${meso(s.ev)}${better != null ? ` · ${pct(better, 0).replace("+", "")} chance of more than its price` : ""}</span></div>
        <div class="panel__tools"><a class="small" href=${c.rates_url || c.source_url || ""} target="_blank" rel="noopener" title="Nexon's post">${c.rates_url ? "Nexon rates" : "Nexon post"}</a>
          <a class="small" href="https://msclassicfashion.com/en/mystery" target="_blank" rel="noopener" title="See the crate items on a character at MSClassic Fashion">Try on</a></div></summary>
      <div class="tile__body">
        <div class="table-wrap"><table class="sort-table"><thead><tr><th>Item</th><th class="num">Rate</th><th class="num">Price</th><th class="num">Rate × price</th><th class="num">Sales</th><th class="num">You own</th><th></th></tr></thead><tbody>
        ${items.map((i) => {
          const it = itemByName(i.name);
          return html`<tr data-item=${i.name} draggable="true"><td><div class="item-cell">${iconImg(it)}<button type="button" class="link-btn" data-info=${i.name}>${i.name}</button></div></td>
            <td class="num" title=${i.rate_source === "nexon" ? "Nexon's published rate" : "meso.watch's rate: Nexon no longer publishes this edition's rates"}>${i.rate == null ? "—" : `${i.rate}%`}${i.rate_source === "meso.watch" ? html` <span class="muted">*</span>` : ""}</td>
            <td class="num">${meso(i.price)}</td>
            <td class="num">${i.price != null && i.rate != null ? meso((i.price * i.rate) / 100) : "—"}</td>
            <td class="num">${i.sales ?? "—"}</td><td class="num">${i.owned || ""}</td>
            <td><button class="icon-btn icon-btn--soft" type="button" data-add=${i.name} aria-label=${`Add ${i.name}`} title="Add one at today's price">+</button></td></tr>`;
        })}</tbody></table></div>
        ${items.some((i) => i.rate_source === "meso.watch") ? html`<p class="small muted">* Rate from meso.watch: Nexon's rate post now shows the newest edition only.</p>` : ""}
      </div></details>`;
  }), $("crate-panels"));
}

// ---------- purchases: every column sorts ----------
const phSort = { key: "bought", dir: -1 };
function drawPurchases() {
  const ph = purchaseHistory(state.holdings, market(), (h) => cratesOf(state.catalog, h.name)[0]);
  const cols = [["name", "Item"], ["qty", "Qty", 1], ["bought", "Bought"], ["paid", "Paid", 1], ["now", "Worth now", 1], ["pl", "Gain", 1], ["pct", "%", 1], ["day", "Day", 1], ["week", "Week", 1], ["month", "Month", 1]];
  ph.sort((a, b) => { const x = a[phSort.key], y = b[phSort.key]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === "string" ? x.localeCompare(y) : x - y) * phSort.dir; });
  const th = ([k, l, n]) => html`<th class=${n ? "num" : ""} aria-sort=${phSort.key === k ? (phSort.dir > 0 ? "ascending" : "descending") : "none"}><button type="button" class="tt-sort" data-ph=${k}>${l}${phSort.key === k ? (phSort.dir > 0 ? " ▲" : " ▼") : ""}</button></th>`;
  fresh(ph.length
    ? html`<div class="table-wrap"><table class="sort-table"><thead><tr>${cols.map(th)}</tr></thead><tbody>
      ${ph.map((r) => html`<tr><td><b>${r.name}</b></td><td class="num">${r.qty}</td><td>${r.bought || "—"}${r.days != null ? html` <span class="small muted">${r.days} d</span>` : ""}</td><td class="num is-meso">${r.paid == null ? "—" : meso(r.paid)}</td><td class="num is-meso">${r.now == null ? "—" : meso(r.now)}</td><td class=${`num ${tone(r.pl)}`}>${signed(r.pl, meso)}</td><td class=${`num ${tone(r.pct)}`}>${pct(r.pct)}</td><td class=${`num ${tone(r.day)}`}>${pct(r.day)}</td><td class=${`num ${tone(r.week)}`}>${pct(r.week)}</td><td class=${`num ${tone(r.month)}`}>${pct(r.month)}</td></tr>`)}
      </tbody></table></div>`
    : emptyState({ kind: "none", what: "purchases" }), $("purchases"));
}
document.addEventListener("click", (e) => { const by = /** @type {any} */ (e.target).closest?.("[data-by]"), rg = /** @type {any} */ (e.target).closest?.("[data-range]"); if (by) { state.histBy = by.dataset.by; renderHistory(); return; } if (rg) { state.histRange = rg.dataset.range; renderHistory(); return; } const b = /** @type {any} */ (e.target).closest?.("[data-ph]"); if (!b) return; const k = b.dataset.ph; phSort.dir = phSort.key === k ? -phSort.dir : (k === "name" || k === "bought" ? 1 : -1); phSort.key = k; drawPurchases(); });

// ---------- history ----------
const RANGES = [["all", "Since release"], ["90d", "3 months"], ["60d", "2 months"], ["30d", "1 month"], ["21d", "3 weeks"], ["14d", "2 weeks"], ["7d", "7 days"], ["3d", "3 days"], ["24h", "24 hours"], ["6h", "6 hours"]];
const rangeMs = (r) => (r === "all" ? Infinity : r.endsWith("h") ? Number.parseInt(r) * 3600e3 : Number.parseInt(r) * 864e5);
const GAME_START = "2026-10-06";   // MapleStory Classic came out on 6 October 2026: nothing earlier belongs to this game
function renderHistory() {
  state.histRange = state.histRange || "all"; state.histBy = state.histBy || "total";
  const moneyMode = state.hist === "money";
  const first = GAME_START;   // the game came out on 6 Oct 2026: every period starts there, never earlier or at your first purchase
  const since = Math.max(Date.parse((first < GAME_START ? GAME_START : first) + "T00:00:00Z"), Number.isFinite(rangeMs(state.histRange)) ? Date.now() - rangeMs(state.histRange) : 0);
  const keep = (pts, from = 0) => pts.filter((p) => p.t >= Math.max(since, from));
  const crateOf = (h) => cratesOf(state.catalog, h.name)[0];
  const releaseOf = (h) => { const c = h ? crateOf(h) : null; const d = c ? crateStart(c) : null; return d ? Date.parse(d + "T00:00:00Z") : 0; };
  let series;
  if (state.histBy === "crate") {
    const groups = new Map(); for (const h of state.holdings) { const c = crateOf(h); const k = c ? crateLabel(c) : "Other"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(h); }
    series = [...groups.entries()].map(([name, hs], i) => ({ key: name, name, color: CHART_COLORS[i % CHART_COLORS.length], points: keep(portfolioSeries(hs, market(), cur()).filter((p) => (moneyMode ? p.valueFx != null : true)).map((p) => ({ t: p.t, y: moneyMode ? p.valueFx : p.value })), releaseOf(hs[0])) })).filter((x) => x.points.length);
  } else if (state.histBy === "items") {
    series = state.holdings.map((h) => {
      const col = seriesColor(state.holdings.indexOf(h));   // one colour per item
      const paid = Number(h.buy_price) || null;
      return { key: h.id, name: h.name, color: col, points: keep(itemSeries(market(), h.name).map((p) => ({ t: Date.parse(p.t), y: p.price, note: paid ? `${p.price >= paid ? "+" : ""}${Math.round((p.price / paid - 1) * 100)}% against the ${meso(paid)} you paid` : "" })), releaseOf(h)) };
    }).filter((x) => x.points.length);
  } else {
    const all = portfolioSeries(state.holdings, market(), cur()).filter((p) => (moneyMode ? p.valueFx != null : true));
    series = [
      { key: "worth", name: moneyMode ? `Worth in ${cur()}` : "Worth (meso)", cls: "s-worth", points: keep(all.map((p) => ({ t: p.t, y: moneyMode ? p.valueFx : p.value }))) },
      ...(moneyMode || !LEDGER?.series?.length ? [] : [{ key: "ledger", name: "Worth by the hub's daily prices (meso)", color: seriesColor(1), points: keep(LEDGER.series.map((d) => ({ t: Date.parse(d.day + "T12:00:00Z"), y: d.value }))) }]),
      ...(moneyMode ? [] : [{ key: "paid", name: "Paid (meso)", cls: "s-paid is-dashed", points: keep(all.map((p) => ({ t: p.t, y: p.cost }))) }]),
      ...(moneyMode || !INFL ? [] : [{ key: "infl", name: "Paid, if it had only kept up with inflation", color: "#ff9f43", cls: "is-dashed", points: keep(all.map((p) => { const a0 = inflAt(all[0].t), a1 = inflAt(p.t); return a0 && a1 ? { t: p.t, y: p.cost * a1 / a0 } : null; }).filter(Boolean)) }]),
    ];
  }
  const segBtn = (attr, k, l, on) => html`<button type="button" class=${`seg__btn${on ? " is-active" : ""}`} data-by=${attr === "by" ? k : nothing} data-range=${attr === "range" ? k : nothing} aria-pressed=${String(on)}>${l}</button>`;
  fresh(html`${INFL ? html`<p class="small muted" title=${`Measured from ${INFL.why}. Confidence: ${INFL.confidence}.`}>Market drift: about ${(INFL.perDay * 100).toFixed(2)}% a day (${(INFL.perMonth * 100).toFixed(0)}% a month), ${INFL.confidence} confidence. An item only really gains if it beats this.</p>` : ""}<div class="seg" role="group" aria-label="Show by">${[["total", "Total"], ["crate", "Per crate"], ["items", "Per item"]].map(([k, l]) => segBtn("by", k, l, state.histBy === k))}</div>
    <div class="seg seg--wrap" role="group" aria-label="Period">${RANGES.map(([k, l]) => segBtn("range", k, l, state.histRange === k))}</div>`, $("hist-controls"));
  const pick = state.histBy === "total" ? null : (key) => { if (state.histBy === "crate") { state.histOff = state.histOff || new Set(); state.histOff.has(key) ? state.histOff.delete(key) : state.histOff.add(key); } else state.histSel = String(state.histSel) === key ? null : key; renderHistory(); };
  renderSeriesChart($("chart"), series, { dense: true, thin: true, onSeriesClick: pick, off: state.histBy === "crate" ? (state.histOff || new Set()) : null, focus: state.histBy === "items" ? state.histSel : null, xMin: since, xMax: Date.now(), unit: moneyMode ? cur() : "meso", digits: moneyMode ? 2 : 0, dots: state.histBy === "items" ? true : undefined, empty: moneyMode ? "Set a money rate on your imports to see this." : "No prices in this period yet. Import a CSV, or let the extension capture prices while you browse." });
  const sel = state.histBy === "items" && state.histSel != null ? series.find((x) => String(x.key) === String(state.histSel)) : null;
  // the points table sits after the chart in the same host (the chart redraws only its own part): one table at a time
  $("chart").querySelector(":scope > .pts-box")?.remove();
  if (sel) { const box = document.createElement("div"); box.className = "pts-box"; $("chart").append(box); render(pointsTable(sel, { format: meso, valueHeader: "Price", noteHeader: "Against what you paid" }), box); }
  drawPurchases();
  fresh(state.snapshots.length
    ? html`<div class="table-wrap"><table class="sort-table"><thead><tr><th>Imported</th><th class="num">Items</th><th class="num">$ per 1K meso</th><th class="num">€ per 1K meso</th><th></th></tr></thead><tbody>
      ${[...state.snapshots].reverse().map((s) => html`<tr><td>${when(s.taken_at)}</td><td class="num">${s.items.length}</td>
        <td class="num">${s.rates?.USD ? `$${per1k(s.rates.USD).toPrecision(4)}` : "—"}</td><td class="num">${s.rates?.EUR ? `€${per1k(s.rates.EUR).toPrecision(4)}` : "—"}</td>
        <td class="cluster"><button class="btn btn--ghost btn--sm" type="button" data-rate=${s.taken_at} title="Set this import's money rates">Rates</button>
        <button class="btn btn--ghost btn--sm" type="button" data-del-import=${s.taken_at} title="Delete this import (asks first)">Delete</button></td></tr>`)}
      </tbody></table></div>`
    : emptyState({ kind: "none", what: "imports", hint: "Export the Cash Shop list on meso.watch and press Import CSV." }), $("imports"));
}

// ---------- profiles ----------

/** Switch, add or edit a profile: in-game name, optional real name and Discord, and a picture. */
async function profileDialog({ create = !state.profile } = {}) {
  const p = create ? null : me();
  const others = state.profiles.filter((x) => x.id !== p?.id);
  const done = ask({
    title: create ? "Make your profile" : "Your profile",
    ok: create ? "Create" : "Save",
    cancel: create && !state.profiles.length ? "Later" : "Close",
    html: html`<div class="stack profile-form">
      ${others.length ? html`<div><p class="small muted">Switch to</p><div class="profile-list">${others.map((x) => html`<button type="button" class="profile-chip" data-switch=${x.id}><span class="avatar">${avatarView(x, 32)}</span>${x.name}</button>`)}
        ${create ? "" : html`<button type="button" class="profile-chip profile-chip--new" data-new>+ New profile</button>`}</div></div>`
        : create ? "" : html`<button type="button" class="profile-chip profile-chip--new" data-new>+ New profile</button>`}
      <div class="profile-edit">
        <label class="avatar avatar--big" title="Upload a picture of your character">${p ? avatarView(p, 96) : html`<span class="avatar__letter">+</span>`}
          <input type="file" name="avatar" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>
        <div class="stack">
          <label class="field"><span class="field__label">In-game name</span><input class="input" name="name" value=${p?.name || ""} maxlength="24" placeholder="e.g. Skid" required></label>
          <div class="add-form__row">
            <label class="field"><span class="field__label">Real name <span class="muted">(optional)</span></span><input class="input" name="real_name" value=${p?.real_name || ""} maxlength="24"></label>
            <label class="field"><span class="field__label">Discord <span class="muted">(optional)</span></span><input class="input" name="discord" value=${p?.discord || ""} maxlength="40" placeholder="name.abc"></label>
          </div>
        </div>
      </div>
      <p class="small muted">Picture: make and export your character on <a href="https://henesys.store/" target="_blank" rel="noopener">henesys.store</a>, then click the circle to upload the PNG (or any avatar, up to 1.5 MB). Each profile keeps its own inventory and settings.</p>
      ${p ? html`<button type="button" class="btn btn--ghost btn--sm profile-del" data-delete>Remove this profile</button>` : ""}
    </div>`,
  });
  const d = /** @type {HTMLDialogElement} */ (document.querySelector("dialog.ask"));
  let picked = null;
  const ac = new AbortController(); // the dialog element is reused: drop these listeners when it closes
  done.finally(() => ac.abort());
  d.addEventListener("change", async (e) => {
    if (/** @type {any} */ (e.target).name !== "avatar") return;
    const f = /** @type {any} */ (e.target).files[0];
    if (!f) return;
    if (f.size > 5e6) { toast("Pick a picture under 5 MB.", { tone: "warn" }); return; }
    // cut away the empty space around the character, so it fills its circle
    try { picked = await trimImage(f, { pad: 2, max: 384 }); } catch (err) { toast(err.message, { tone: "bad" }); return; }
    const label = /** @type {any} */ (e.target).closest("label");
    label.querySelector(".avatar__img, .avatar__letter")?.remove();
    const img = document.createElement("img"); img.className = "avatar__img"; img.src = picked; img.alt = ""; label.prepend(img);
  }, { signal: ac.signal });
  d.addEventListener("click", async (e) => {
    const sw = /** @type {any} */ (e.target).closest("[data-switch]");
    if (sw) { d.close(); await switchProfile(sw.dataset.switch); return; }
    if (/** @type {any} */ (e.target).closest("[data-new]")) { d.close(); setTimeout(() => profileDialog({ create: true }), 50); return; }
    if (/** @type {any} */ (e.target).closest("[data-delete]")) {
      d.close();
      setTimeout(async () => {
        if (!(await ask({ title: `Remove ${p.name}?`, text: "The profile leaves the list. Its files stay in data/profiles/ (renamed), so it can be brought back by hand.", ok: "Remove", tone: "danger" }))) return;
        const r = await api("/api/profiles", { action: "delete", id: p.id });
        await switchProfile(r.active);
      }, 50);
    }
  }, { signal: ac.signal });
  if (!(await done)) return;
  const v = (n) => /** @type {any} */ (d).querySelector(`[name=${n}]`)?.value.trim() || "";
  if (!v("name")) { toast("Enter your in-game name.", { tone: "warn" }); return; }
  try {
    const r = await api("/api/profiles", { action: create ? "create" : "rename", id: p?.id, name: v("name"), real_name: v("real_name"), discord: v("discord") });
    const id = create ? r.active : p.id;
    if (picked) await api("/api/avatar", { id, dataUrl: picked });
    await switchProfile(id);
    toast(create ? `Welcome, ${v("name")}.` : "Profile saved.", { tone: "good" });
  } catch (e) { toast(e.message, { tone: "bad" }); }
}

async function switchProfile(id) {
  if (id) await api("/api/profiles", { action: "select", id });
  await load(id);
  history.reset(); // undo steps belong to the profile you were on
  renderAll();
}

// ---------- ranking ----------
async function renderRanking() {
  const host = $("ranking");
  let players;
  try { players = (await api("/api/ranking")).players; } catch (e) { fresh(errorBanner({ message: e.message }), host); return; }
  const per = state.rankPeriod;
  const rows = players.map((pl) => ({ pl, perf: performance(pl.holdings, market(), per), items: pl.holdings.reduce((s, h) => s + (Number(h.qty) || 0), 0) }));
  const board = (title, tip, get, fmt) => {
    const list = rows.filter((r) => get(r) != null).sort((a, b) => get(b) - get(a));
    return html`<div class="rank-board"><h3 class="rank-board__title" title=${tip}>${title}</h3>
      ${list.length ? html`<ol class="rank-list rank-list--card">${list.map((r, i) => html`<li class=${`rank-item ${r.pl.id === state.profile ? "is-me" : ""}`}>
        <span class=${`rank-pos rank-pos--${i + 1}`}>${i + 1}</span><span class="avatar">${avatarView(r.pl, 144)}</span>
        <span class="rank-who"><span class="strong">${r.pl.name}</span>${r.pl.discord ? html`<span class="small muted">@${r.pl.discord}</span>` : ""}</span>
        <span class="rank-val">${fmt(r)}</span></li>`)}</ol>` : html`<p class="small muted">No data for this period yet.${per !== "total" ? " It needs an import from that long ago." : ""}</p>`}</div>`;
  };
  fresh([
    board("Most % gain", "Change as a share of the starting worth (Total: of what was paid)", (r) => r.perf.pct, (r) => html`<span class=${tone(r.perf.pct)}>${pct(r.perf.pct)}</span>`),
    board("Most meso gain", "Change in meso", (r) => r.perf.change, (r) => html`<span class=${tone(r.perf.change)}>${signed(r.perf.change, meso)}</span>`),
    board("Biggest inventory", "Worth now in meso", (r) => r.perf.value, (r) => html`${meso(r.perf.value)}<span class="small muted"> · ${r.items} items</span>`),
  ], host);
}

// ---------- money rates ----------
async function rateDialog(taken_at, { title = "Money rate", isImport = false } = {}) {
  const snap = state.snapshots.find((s) => s.taken_at === taken_at);
  const last = newestRate(state.snapshots, "USD"), lastE = newestRate(state.snapshots, "EUR");
  // entered per 1,000 meso, the way sellers list it (e.g. 0.02656942 EUR); kept as meso per 1 unit
  const v = (n) => (n ? String(+(1000 / n).toPrecision(7)) : "");
  const ok = await ask({
    title,
    ok: "Save",
    cancel: isImport ? "Skip" : "Cancel",
    text: "What do 1,000 meso sell for right now? Leave a box empty if you don't know. You can change it later under History.",
    html: html`<div class="add-form__row">
      <label class="field"><span class="field__label">$ per 1K meso</span><input class="input" name="usd" inputmode="decimal" value=${v(snap?.rates?.USD || last?.rate)} placeholder="e.g. 0.0285"></label>
      <label class="field"><span class="field__label">€ per 1K meso</span><input class="input" name="eur" inputmode="decimal" value=${v(snap?.rates?.EUR || lastE?.rate)} placeholder="e.g. 0.02656942"></label></div>`,
    note: "Use the price sellers ask for 1,000 meso (G2G and similar). It values what you paid and what your items are worth in real money, so you can see whether meso inflation ate a gain.",
  });
  if (!ok) return null;
  const d = document.querySelector("dialog.ask");
  const read = (n) => { const x = parseFloat(String(/** @type {any} */ (d).querySelector(`[name=${n}]`).value).replace(",", ".").replace(/[^\d.]/g, "")); return x > 0 ? 1000 / x : null; };
  return { USD: read("usd"), EUR: read("eur") };
}

async function setRates(taken_at) {
  const rates = await rateDialog(taken_at);
  if (!rates) return;
  await api("/api/rates", { taken_at, rates });
  state.snapshots.find((s) => s.taken_at === taken_at).rates = Object.fromEntries(Object.entries(rates).filter(([, x]) => x > 0));
  toast("Money rate saved.", { tone: "good" });
  renderAll();
}

// ---------- import ----------
async function importFile(file) {
  const text = await file.text();
  let rows;
  try { rows = readCashCsv(text).rows; } catch (e) { toast(e.message, { tone: "bad" }); return; }
  const known = new Set(state.catalog.items.map((i) => i.name));
  const unknown = rows.filter((r) => !known.has(r.item)).length;
  const snapshot = buildSnapshot(rows, { takenAt: new Date() });
  const rates = await rateDialog(null, { title: "Money rate for this import", isImport: true });
  if (rates) snapshot.rates = buildSnapshot([], { rates }).rates;
  await api("/api/import", { snapshot, csv: text });
  state.snapshots.push(snapshot);
  toast(`Imported ${rows.length} prices${unknown ? ` (${unknown} items are new to the catalog: run npm run catalog to add their icons)` : ""}.`, { tone: "good" });
  renderAll();
}

// ---------- wiring ----------
/** The bought-on date new items get: today, their crate's release (when known), or the date you set. */
function addDateFor(name) {
  const a = prefs().add_date;
  if (a === "release") return crateStart(cratesOf(state.catalog, name)[0]) ? "release" : today();
  return /^\d{4}-\d{2}-\d{2}$/.test(a) ? a : today();
}
function syncAddDate() {
  const a = prefs().add_date;
  const mode = /^\d{4}/.test(a) ? "date" : a;
  document.querySelectorAll(".add-date").forEach((x) => { const on = /** @type {any} */ (x).dataset.addDate === mode; x.classList.toggle("is-active", on); x.setAttribute("aria-pressed", String(on)); });
  // one control: the Date button shows the chosen date; the picker is kept (invisible) and opens from that button
  const pick = $("add-date-pick"); pick.hidden = false; if (mode === "date") pick.value = a;
  const db = document.querySelector(".add-date[data-add-date=\"date\"]"); if (db) db.textContent = mode === "date" ? "Date · " + a : "Date";
}

function setView(view) {
  state.view = view;
  // the Ranking tab sits in its own group at the top: keep both groups' highlight in step
  document.querySelectorAll(".tab[data-view]").forEach((t) => { const on = /** @type {any} */ (t).dataset.view === view; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", String(on)); });
  const hb = document.getElementById("history-btn"); if (hb) { hb.textContent = view === "history" ? "Inventory" : "History"; hb.setAttribute("aria-pressed", String(view === "history")); }
  if (view === "ranking") renderRanking();
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${view}`));
}

function renderAll() {
  if (!state.catalog) return;   // the hub answers (insights, forecast) can come before the catalog: draw once it is there
  renderInfo();
  renderPortfolio();
  renderMarket();
  renderCrates();
  renderHistory();
  syncAddDate();
  if (state.view === "ranking") renderRanking();
}

function bind() {
  initTheme({ button: $("theme-btn"), icon: $("theme-icon") });
  initTabs($("tabs"), setView);
  document.getElementById("history-btn")?.addEventListener("click", () => setView(state.view === "history" ? "inventory" : "history"));
  initTooltips();
  initFeedback();
  initPanels("cash-panels");

  $("csv").addEventListener("change", async (e) => {
    const f = /** @type {any} */ (e.target).files[0];
    /** @type {any} */ (e.target).value = "";
    if (f) await importFile(f).catch((err) => toast(`Import failed: ${err.message}`, { tone: "bad" }));
  });
  $("rate-btn").addEventListener("click", () => { const last = state.snapshots[state.snapshots.length - 1]; if (last) setRates(last.taken_at); });
  document.querySelectorAll(".cur-btn").forEach((b) => b.addEventListener("click", () => {
    // "Meso" hides real money (the rates and numbers stay); $ or € shows it in that currency
    if (/** @type {any} */ (b).dataset.cur === "off") setPref({ show_money: false });
    else {
      setPref({ show_money: true });
      state.settings.currency = /** @type {any} */ (b).dataset.cur;
      saveSettings().catch(() => {});
    }
    renderAll();
  }));
  document.querySelectorAll(".hist-btn").forEach((b) => b.addEventListener("click", () => {
    state.hist = /** @type {any} */ (b).dataset.hist;
    document.querySelectorAll(".hist-btn").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    renderHistory();
  }));

  // portfolio
  $("pf-search").addEventListener("input", (e) => { state.pfFilter = /** @type {any} */ (e.target).value; renderPortfolio(); });
  document.querySelectorAll(".win-tab[data-mode]").forEach((b) => b.addEventListener("click", () => { setPref({ view: /** @type {any} */ (b).dataset.mode }); renderPortfolio(); }));
  $("grid-sort").addEventListener("change", (e) => { setPref({ grid_sort: /** @type {any} */ (e.target).value }); renderPortfolio(); });
  $("profile-btn").addEventListener("click", () => profileDialog());
  document.querySelectorAll(".add-date").forEach((b) => b.addEventListener("click", () => {
    const m = /** @type {any} */ (b).dataset.addDate;
    setPref({ add_date: m === "date" ? ($("add-date-pick").value || today()) : m });
    syncAddDate();
    if (m === "date") $("add-date-pick").showPicker?.();
  }));
  $("add-date-pick").addEventListener("change", (e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(/** @type {any} */ (e.target).value)) { setPref({ add_date: /** @type {any} */ (e.target).value }); syncAddDate(); } });
  initCursor({ theme: "maplestory" });
  bindCursorSize(document.getElementById("cursor-size"), document.getElementById("cursor-size-out"));
  $("rank-tab").addEventListener("click", () => setView("ranking"));
  document.querySelectorAll(".win-tab[data-period]").forEach((b) => b.addEventListener("click", () => {
    state.rankPeriod = /** @type {any} */ (b).dataset.period;
    document.querySelectorAll(".win-tab[data-period]").forEach((x) => x.classList.toggle("is-active", x === b));
    renderRanking();
  }));
  // amount: − and + buttons, and the mouse wheel over the box (saved once you stop scrolling)
  let wheelTimer = null;
  $("pf-table").addEventListener("click", (e) => {
    const s = /** @type {any} */ (e.target).closest("[data-step]");
    if (!s) return;
    const box = s.closest(".stepper"), input = box.querySelector("input");
    setHolding(box.dataset.id, "qty", Math.max(0, (Number(input.value) || 0) + Number(s.dataset.step)));
  });
  $("pf-table").addEventListener("wheel", (e) => {
    const box = /** @type {any} */ (e.target).closest(".stepper");
    if (!box) return;
    e.preventDefault();
    const input = box.querySelector("input");
    input.value = Math.max(0, (Number(input.value) || 0) + (e.deltaY < 0 ? 1 : -1));
    box.classList.add("is-changing");
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => setHolding(box.dataset.id, "qty", input.value), 450);
  }, { passive: false });
  // Add item: go to Cash items and start typing
  $("add-btn").addEventListener("click", () => {
    const s = $("mk-search");
    s.closest(".ms-window").scrollIntoView({ behavior: "smooth", block: "start" });
    s.focus({ preventScroll: true });
    s.select();
  });
  history.bindButtons($("undo-btn"), $("redo-btn"));
  history.bindKeys();
  // item names open their price history, wherever they are
  document.addEventListener("click", (e) => { const b = /** @type {any} */ (e.target).closest("[data-info]"); if (b) { e.preventDefault(); itemInfo(b.dataset.info); } });
  const pf = $("pf-table");
  pf.addEventListener("click", async (e) => {
    const s = /** @type {any} */ (e.target).closest("[data-sort]");
    if (s) {
      const k = s.dataset.sort;
      if (k === "order" || k === "actions") return;
      // ascending → descending → your own order
      if (state.sort.column !== k) state.sort = { column: k, dir: k === "name" || k === "crate" || k === "bought" ? 1 : -1 };
      else if (state.sort.dir === (k === "name" || k === "crate" || k === "bought" ? 1 : -1)) state.sort.dir *= -1;
      else state.sort = { column: null, dir: 1 };
      renderPortfolio();
      return;
    }
    const t = /** @type {any} */ (e.target).closest("[data-toggle-node]");
    if (t) { const id = t.dataset.toggleNode; state.open.has(id) ? state.open.delete(id) : state.open.add(id); renderPortfolio(); return; }
    const rm = /** @type {any} */ (e.target).closest("[data-remove]");
    if (rm) removeHolding(rm.dataset.remove);
  });
  pf.addEventListener("change", (e) => { const i = /** @type {any} */ (e.target).closest("[data-edit]"); if (i) setHolding(i.dataset.id, i.dataset.edit, i.value); });
  initReorder(pf, {
    row: "tr.tt-row--item", key: "key", enabled: () => !state.sort.column,
    onMove: (id, beforeId) => {
      const name = state.holdings.find((h) => h.id === id)?.name || "item";
      change(`move ${name}`, () => {
        const order = moveHolding(state.holdings.sort((a, b) => a.order - b.order).map((h) => h.id), id, beforeId);
        order.forEach((hid, i) => { state.holdings.find((h) => h.id === hid).order = i; });
      });
    },
  });

  // cash items and crates: + buttons (Shift+click for the full form), drag onto Inventory
  for (const host of [$("mk-table"), $("crate-panels")]) {
    host.addEventListener("click", (e) => { const a = /** @type {any} */ (e.target).closest("[data-add]"); if (a) { e.preventDefault(); e.shiftKey ? addDialog(a.dataset.add) : quickAdd(a.dataset.add); } });
    host.addEventListener("dragstart", (e) => {
      const tr = /** @type {any} */ (e.target).closest("tr[data-item]");
      if (!tr) return;
      e.dataTransfer.setData(ITEM_TYPE, tr.dataset.item);
      e.dataTransfer.setData("text/plain", tr.dataset.item);
      e.dataTransfer.effectAllowed = "copy";
      tr.classList.add("is-dragging");
    });
    host.addEventListener("dragend", (e) => /** @type {any} */ (e.target).closest?.("tr")?.classList.remove("is-dragging"));
  }
  // the whole Inventory window takes drops, and so does its tab (from Crates)
  initDropZone($("drop"), { type: ITEM_TYPE, onDrop: (name) => quickAdd(name) });
  initDropZone(document.querySelector('[data-view="inventory"]'), { type: ITEM_TYPE, onDrop: (name) => quickAdd(name) });
  $("copy-names").addEventListener("click", async (e) => {
    const names = shownNames;
    try { await navigator.clipboard.writeText(names.join("\n")); flash(e.currentTarget, `Copied ${names.length}`); }
    catch { toast("The browser did not allow copying.", { tone: "warn" }); }
  });
  $("mk-search").addEventListener("input", (e) => { state.mkFilter = /** @type {any} */ (e.target).value; renderMarket(); });
  $("mk-search").addEventListener("keydown", (e) => {
    // Enter adds the first match
    if (e.key !== "Enter") return;
    if (shownNames[0]) { e.preventDefault(); quickAdd(shownNames[0]); }
  });
  $("mk-crate").addEventListener("click", (e) => {
    const b = /** @type {any} */ (e.target).closest("[data-crate]");
    if (!b) return;
    state.mkCrate = state.mkCrate === b.dataset.crate ? "all" : b.dataset.crate;
    renderCrateFilter();
    renderMarket();
  });
  $("mk-table").addEventListener("click", (e) => {
    const s = /** @type {any} */ (e.target).closest("[data-mksort]");
    if (!s) return;
    const k = s.dataset.mksort;
    state.mkSort = state.mkSort.column === k ? { column: k, dir: -state.mkSort.dir } : { column: k, dir: k === "name" || k === "crate" ? 1 : -1 };
    renderMarket();
  });
  $("crate-table").addEventListener("click", (e) => {
    const s = /** @type {any} */ (e.target).closest("[data-crsort]");
    if (s) {
      const k = s.dataset.crsort;
      state.crateSort = state.crateSort.column === k ? { column: k, dir: -state.crateSort.dir } : { column: k, dir: k === "name" ? 1 : -1 };
      renderCrates();
      return;
    }
    const a = /** @type {any} */ (e.target).closest('a[href^="#crate-"]');
    if (a) { const d = document.querySelector(a.getAttribute("href")); if (d) { d.open = true; } }
  });

  // history
  $("imports").addEventListener("click", async (e) => {
    const r = /** @type {any} */ (e.target).closest("[data-rate]");
    if (r) return setRates(r.dataset.rate);
    const d = /** @type {any} */ (e.target).closest("[data-del-import]");
    if (d) {
      if (!(await ask({ title: "Delete this import?", text: `The prices and money rate of ${when(d.dataset.delImport)} are removed. Your portfolio stays.`, ok: "Delete import", tone: "danger" }))) return;
      await api("/api/delete-import", { taken_at: d.dataset.delImport });
      state.snapshots = state.snapshots.filter((s) => s.taken_at !== d.dataset.delImport);
      toast("Import deleted.", { tone: "good" });
      renderAll();
    }
  });
  $("export").addEventListener("click", (e) => {
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), holdings: state.holdings, snapshots: state.snapshots, settings: state.settings }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cash-portfolio-${today()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    flash(e.currentTarget, "Downloaded");
  });
}

// ---------- prices from the hub: the newest cozy.markets list of Cash items becomes an import ----------
const normName = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Makes a snapshot from the hub's newest Cash price list (only items this app's catalog knows). force: even if a recent one exists. */
async function pullFromHub(force) {
  let pl;
  try { pl = await hubPriceList({ category: "Cash" }); } catch { return false; }
  if (!pl.count || !state.catalog) return false;
  const known = new Map(state.catalog.items.map((i) => [normName(i.name), i.name]));
  const items = [];
  for (const it of pl.items) {
    const name = known.get(normName(it.name));
    if (!name || it.usual == null) continue;
    items.push({ name, typical: it.usual, change_24h: null, trend_7d: it.trend_pct, sales: it.sold, volume: null, rate: null, nx_price: null, on_sale: null });
  }
  if (!items.length) return false;
  const taken = new Date(pl.newest).toISOString();
  const lastHub = state.snapshots.filter((s) => s.source === "cozy.markets").pop();
  if (lastHub && (lastHub.taken_at === taken || (!force && Date.parse(pl.newest) - Date.parse(lastHub.taken_at) < 30 * 60000))) return false;
  const snapshot = { taken_at: taken, source: "cozy.markets", rates: {}, items };
  await api("/api/import", { snapshot, csv: "" });
  state.snapshots.push({ ...snapshot });
  state.snapshots.sort((a, b) => a.taken_at.localeCompare(b.taken_at));
  return true;
}

const G2G_URL = "https://www.g2g.com/categories/maplestory-classic-world-mesos?q=windia&sort=lowest_price";
function mountMesoBar() {
  let host = document.getElementById("meso-bar");
  if (!host) { host = document.createElement("div"); host.id = "meso-bar"; $("source-bar").after(host); }
  mountSourceBar(host, {
    label: "Meso price",
    source: { name: "g2g.com · Windia (cheapest)", url: G2G_URL },
    job: { kind: "meso-price", params: { url: G2G_URL } },
    getLabel: "Get meso price",
    thresholds: { freshH: 6, agingH: 48 },
    load: async () => {
      const r = await hub("/api/meso-prices", { ttl: 0 });
      const rows = r.latest || [];
      const note = rows.length ? rows.map((x) => "1000 mesos = " + x.per_1k + " " + x.currency).join(" · ") : "";
      return { capturedAt: rows.map((x) => x.captured_at).sort().pop() || null, count: null, note };
    },
  });
}
function mountSource() {
  mountMesoBar();
  mountSourceBar($("source-bar"), {
    label: "Prices",
    source: { name: "cozy.markets · Cash items", url: "https://cozy.markets/items?sort=level&cat=Cash" },
    job: { kind: "list-prices", params: { url: "https://cozy.markets/items?sort=level&cat=Cash", crates: true } },
    getLabel: "Get new prices",
    thresholds: { freshH: 6, agingH: 48 },
    load: async () => {
      const pl = await hubPriceList({ category: "Cash" });
      const mine = state.catalog ? pl.items.filter((it) => state.catalog.items.some((c) => normName(c.name) === normName(it.name)) && it.usual != null).length : 0;
      const partial = pl.newest && pl.newest !== pl.complete_newest && (!pl.complete_newest || pl.newest > pl.complete_newest) ? ` · some items updated while you browsed (${Math.round((Date.now() - Date.parse(pl.newest)) / 60000)} min ago), not a full read` : "";
      return { capturedAt: pl.complete_newest || null, count: pl.count, note: (mine ? `${mine} of your catalog items priced` : "") + partial + (pl.complete_newest ? "" : "no full read yet: press Get new prices") };
    },
    onUpdated: async () => { await pullFromHub(true); renderAll(); },
  });
}

(async () => {
  bind();
  initShell({ appId: "nx", arrange: ["#view-inventory", "#view-history"], theme: false, cursor: false, themeKey: "theme", footer: {
    about: "What your Cash Shop and crate items are worth, in meso and in real money. Prices come from cozy.markets (read by the Chrome extension) or from a meso.watch CSV you import.",
    sources: [
      { name: "cozy.markets", url: "https://cozy.markets/items?sort=level&cat=Cash", used: "usual prices of every Cash item, read by the Chrome extension", ageFrom: "cozy" },
      { name: "Nexon", url: "https://www.nexon.com/maplestory/news/all?gameVersion=mscw", used: "crate contents, dates, NX prices and official rates" },
      { name: "MesoWatch", url: "https://meso.watch/", used: "Cash Shop CSV export (you import it)" },
      { ...GAME_SOURCE, used: "Cash item names and icons. " + GAME_SOURCE.used },
    ],
    note: "MapleStory and all its art, sprites, icons and game data are by Nexon (originally Wizet). Not affiliated with Nexon. Money values use the rates you enter and are estimates.",
  } });
  try {
    await load();
    await pullFromHub(false);
    mountSource();
    document.querySelectorAll(".cur-btn").forEach((x) => { const on = /** @type {any} */ (x).dataset.cur === cur(); x.classList.toggle("is-active", on); x.setAttribute("aria-pressed", String(on)); });
    renderCrateFilter();
    renderAll();
    if (!state.profile) profileDialog({ create: true });
  } catch (e) {
    toast(`Could not load: ${e.message}. Is the server running (npm start)?`, { tone: "bad", timeout: 0 });
  }
  addMathPanel({ render: () => mathPanelView("nx") });   // computed by the hub; the panel shows an error line when it is off
})();
