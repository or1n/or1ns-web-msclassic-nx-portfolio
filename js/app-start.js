// Cash Portfolio page: pulling from the hub and start (split from app.js).
import "./app-bind.js";
import { initShell } from "/shared/js/shell.mjs";
import { mountSourceBar } from "/shared/js/source-bar.mjs";
import { hubPriceList, hub, GAME_SOURCE } from "/shared/js/hub.mjs";
import { MESOWATCH_CREDIT } from "/shared/js/source-credit.mjs";
import { toast } from "/shared/js/feedback.mjs";
import { draw } from "/shared/js/view.mjs";
import { errorBanner } from "/shared/js/data-states.mjs";
import { addMathPanel, mathPanelView } from "/shared/js/math-logic.mjs";
import { $, api, load, market, setMesoRates, state } from "./app-state.js";
import { latestPrices } from "./core.js";
import { cur } from "./app-portfolio.js";
import { profileDialog, renderCrateFilter } from "./app-market.js";
import { renderAll } from "./app-actions.js";
import { bind, normName } from "./app-bind.js";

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
  const held = latestPrices(market()), unseen = items.some((i) => !held.has(i.name));
  if (lastHub && !unseen && (lastHub.taken_at === taken || (!force && Date.parse(pl.newest) - Date.parse(lastHub.taken_at) < 30 * 60000))) return false;
  const snapshot = { taken_at: taken, source: "cozy.markets", rates: {}, items };
  await api("/api/import", { snapshot });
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
      setMesoRates(r.history);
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
    about: "What your Cash Shop and crate items are worth, in meso and in real money. Prices come from cozy.markets (read by the Chrome extension).",
    sources: [
      { name: "cozy.markets", url: "https://cozy.markets/items?sort=level&cat=Cash", used: "usual prices of every Cash item, read by the Chrome extension", ageFrom: "cozy" },
      { name: "Nexon", url: "https://www.nexon.com/maplestory/news/all?gameVersion=mscw", used: "crate contents, dates, NX prices and official rates" },
      { ...MESOWATCH_CREDIT, used: "price history and older price snapshots" },
      { ...GAME_SOURCE, used: "Cash item names and icons. " + GAME_SOURCE.used },
    ],
    note: "MapleStory and all its art, sprites, icons and game data are by Nexon (originally Wizet). Not affiliated with Nexon. Money values use the rates you enter and are estimates.",
  } });
  try {
    await load();
    document.querySelectorAll(".cur-btn").forEach((x) => { const on = /** @type {any} */ (x).dataset.cur === cur(); x.classList.toggle("is-active", on); x.setAttribute("aria-pressed", String(on)); });
    renderCrateFilter();
    renderAll();
    if (!state.profile) profileDialog({ create: true });
    mountSource();
    // drawn first; the newest hub price list is saved after, and its failure does not take the page down
    pullFromHub(false).then((added) => { if (added) renderAll(); }).catch((e) => toast(`New prices not saved: ${e.message}`, { tone: "bad" }));
  } catch (e) {
    toast(`Could not load: ${e.message}. Is the MSClassic hub running?`, { tone: "bad", timeout: 0 });
    const host = document.getElementById("source-bar"); if (host) draw(errorBanner({ message: "Could not load the portfolio", error: e, onRetry: () => location.reload() }), host);
  }
  addMathPanel({ render: () => mathPanelView("nx") });   // computed by the hub; the panel shows an error line when it is off
})();
