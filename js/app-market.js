// Cash Portfolio page: market, crates and history (split from app.js).
import "./app-portfolio.js";
import { nxPer1k } from "/shared/js/bento.mjs";
import { forecastView, forecastSortValue } from "/shared/js/forecast.mjs";
import { trimImage } from "/shared/js/image.mjs";
import { toast } from "/shared/js/feedback.mjs";
import { ask } from "/shared/js/dialog.mjs";
import { tableView } from "/shared/js/table-view.mjs";
import { html, render, draw, fresh, nothing, sty } from "/shared/js/view.mjs";
import { renderSeriesChart, pointsTable, seriesColor, COLORS as CHART_COLORS } from "/shared/js/chart.mjs";
import { emptyState } from "/shared/js/data-states.mjs";
import { itemIcon } from "/shared/js/item-icon.mjs";
import { latestPrices, crateStats, chanceAtLeast, portfolioSeries, purchaseHistory, crateLabel, cratesOf, newestRate, itemSeries, crateStart, boughtDate, netSale } from "./core.js";
import { $, CHEV, INFL, LEDGER, SHOP, adviceView, api, avatarView, crateIcon, fc, full, iconImg, inflAt, ins, market, me, meso, money, num0, pct, per1k, shortWindow, signed, state, tone, when } from "./app-state.js";
import { MK_COLS, crateText, cur, itemByName, nxPer, quickAdd } from "./app-portfolio.js";
import { switchProfile } from "./app-actions.js";

export const ownedCell = (n) => (n ? html`<span class="badge badge--solid" title=${`You own ${n}`}>×${n}</span>` : html`<span class="muted">—</span>`);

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

/** Names of every market row after the filters (the table draws only the rows in view; Enter in the search adds the first). */
export let shownNames = /** @type {string[]} */ ([]);
export function renderMarket() {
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
  const extra = (x, name) => html`<td class="num">${num0(x?.sold_total)}</td><td class="num">${num0(x?.listed_total)}</td><td class="num" title=${x?.worn_7d != null ? `7 days ${num0(x.worn_7d)}` : ""}>${num0(x?.worn)}</td><td class="num" title=${full(x?.volume)}>${meso(x?.volume)}</td><td class="num">${x?.nx_rate ? html`<span class=${x.nx_deal && x.nx_deal !== "fair" ? (x.nx_deal.startsWith("cheap") ? "up" : "down") : ""}>${nxPer1k(x.nx_rate)}</span>` : "—"}</td><td>${adviceView(x)}<div class="small">${forecastView(fc(name))}</div></td>`;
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
  // draw, not fresh: the windowed table keeps its scroll place when holdings or background answers change
  draw(rows.length
    ? tableView({ columns: MK_COLS.map((c) => ({ key: c.key, label: c.label })), rows, rowTpl, headTpl: () => head, appSort: true, filters: false, fit: false, tableClass: "sort-table--rows", wrapClass: "mk", label: "Market items" })
    : emptyState({ kind: "filtered", what: "items" }), $("mk-table"));
}

/** Crate filter as a row of crate icons: All, each crate, Cash Shop. */
export function renderCrateFilter() {
  const btn = (id, inner, label) => html`<button type="button" class=${`crate-pick__btn${state.mkCrate === id ? " is-active" : ""}`} data-crate=${id} aria-pressed=${String(state.mkCrate === id)} title=${label} aria-label=${label}>${inner}</button>`;
  fresh([btn("all", "All", "All crates and Cash Shop items"),
    ...state.catalog.crates.map((c) => btn(c.id, c.icon ? itemIcon({ icon: c.icon, name: crateText(c) }, { size: 28 }) : crateText(c).slice(0, 2), crateText(c))),
    btn("shop", SHOP, "Cash Shop (not from a crate)")], $("mk-crate"));
}

/** One item's price over your imports, with a link to look it up on meso.watch yourself. */
export async function itemInfo(name) {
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
      <p class="small muted">${series.length} ${series.length === 1 ? "import" : "imports"} with a price. Each price read adds a point. <a href="https://meso.watch/" target="_blank" rel="noopener">Look it up on meso.watch</a> for its full sales history, or <a href="https://msclassicfashion.com/en" target="_blank" rel="noopener">try it on at MSClassic Fashion</a>.</p>
    </div>`,
  });
  renderSeriesChart($("item-chart"), [
    { key: "price", name: "Typical price (meso)", cls: "s-worth", points: series.map((s) => ({ t: s.t, y: s.price })) },
  ], { unit: "meso", digits: 0, empty: "No price yet: let the extension read the Cash Shop list." });
  if (await done) quickAdd(name);
}

// ---------- crates ----------
function crateMoney(stats) {
  // the crate's price in money, and in meso at your rate, so its worth can be compared with what it costs
  const r = newestRate(market(), cur());
  const c = stats.crate;
  const price = c.price_unit === "NX" && c.price_nx && nxPer() ? c.price_nx / nxPer() : null;
  return { price, mesoCost: price != null && r ? price * r.rate : null, evFx: stats.ev != null && r ? stats.ev / r.rate : null };
}

export function renderCrates() {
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
      <td><a class="item-cell" href=${`#crate-${c.id}`}>${c.icon ? itemIcon({ icon: c.icon, name: crateText(c) }, { size: 32 }) : ""}<span><span class="strong">${crateText(c)}</span><br><span class="small muted" title=${c.window ? `UTC: ${c.window}` : ""}>${c.price_nx ? `${c.price_nx.toLocaleString("en-US")} ${c.price_unit}` : ""}${c.window ? ` · ${shortWindow(c.window)}` : ""}</span></span></a></td>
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
      <summary class="tile__head panel__head">${CHEV}<div class="cluster">${c.icon ? itemIcon({ icon: c.icon, name: crateText(c) }, { size: 28 }) : ""}<span class="strong">${crateText(c)}</span>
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
export function renderHistory() {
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
      return { key: h.id, name: h.name, color: col, points: keep(itemSeries(market(), h.name).map((p) => ({ t: Date.parse(p.t), y: p.price, note: paid ? `${netSale(p.price) >= paid ? "+" : ""}${Math.round((netSale(p.price) / paid - 1) * 100)}% after tax against the ${meso(paid)} you paid` : "" })), releaseOf(h)) };
    }).filter((x) => x.points.length);
  } else {
    const all = portfolioSeries(state.holdings, market(), cur(), { index: INFL ? inflAt : null, boughtOn: (h) => boughtDate(h, crateOf(h)) }).filter((p) => (moneyMode ? p.valueFx != null : true));
    series = [
      { key: "worth", name: moneyMode ? `Worth in ${cur()}` : "Worth (meso)", cls: "s-worth", points: keep(all.map((p) => ({ t: p.t, y: moneyMode ? p.valueFx : p.value }))) },
      ...(moneyMode || !LEDGER?.series?.length ? [] : [{ key: "ledger", name: "Worth by the hub's daily prices (meso)", color: seriesColor(1), points: keep(LEDGER.series.filter((d) => !d.held || d.items >= d.held * 0.9).map((d) => ({ t: Date.parse(d.day + "T12:00:00Z"), y: d.value }))) }]),
      ...(moneyMode ? [] : [{ key: "paid", name: "Paid (meso)", cls: "s-paid is-dashed", points: keep(all.map((p) => ({ t: p.t, y: p.cost }))) }]),
      ...(moneyMode || !INFL ? [] : [{ key: "infl", name: "Paid, if it had only kept up with inflation", color: "#ff9f43", cls: "is-dashed", points: keep(all.map((p) => ({ t: p.t, y: p.adj }))) }]),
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
        <td class="cluster"><button class="btn btn--ghost btn--sm" type="button" data-del-import=${s.taken_at} title="Delete this import (asks first)">Delete</button></td></tr>`)}
      </tbody></table></div>`
    : emptyState({ kind: "none", what: "imports", hint: "The Chrome extension reads the Cash Shop list from meso.watch into the hub." }), $("imports"));
}

// ---------- profiles ----------

/** Switch, add or edit a profile: in-game name, optional real name and Discord, and a picture. */
export async function profileDialog({ create = !state.profile } = {}) {
  const p = create ? null : me();
  const others = state.profiles.filter((x) => x.id !== p?.id);
  const done = ask({
    title: create ? "Make your profile" : "Your profile",
    ok: create ? "Create" : "Save",
    cancel: create && !state.profiles.length ? "Later" : "Close",
    html: html`<div class="stack profile-form">
      ${others.length ? html`<div><p class="small muted">Switch to</p><div class="cluster">${others.map((x) => html`<button type="button" class="profile-chip" data-switch=${x.id}><span class="avatar">${avatarView(x, 32)}</span>${x.name}</button>`)}
        ${create ? "" : html`<button type="button" class="profile-chip profile-chip--new" data-new>+ New profile</button>`}</div></div>`
        : create ? "" : html`<button type="button" class="profile-chip profile-chip--new" data-new>+ New profile</button>`}
      <div class="profile-edit">
        <label class="avatar avatar--big" title="Upload a picture of your character">${p ? avatarView(p, 96) : html`<span class="avatar__letter">+</span>`}
          <input type="file" name="avatar" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>
        <div class="stack">
          <label class="field"><span class="field__label">In-game name</span><input class="input" name="name" value=${p?.name || ""} maxlength="24" placeholder="e.g. Your character" required></label>
          <div class="ui-auto-grid ui-auto-grid--narrow">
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
    if (sw) { d.close(); try { await switchProfile(sw.dataset.switch); } catch (err) { toast(`Profile not switched: ${err.message}`, { tone: "bad" }); } return; }
    if (/** @type {any} */ (e.target).closest("[data-new]")) { d.close(); setTimeout(() => profileDialog({ create: true }), 50); return; }
    if (/** @type {any} */ (e.target).closest("[data-delete]")) {
      d.close();
      setTimeout(async () => {
        if (!(await ask({ title: `Remove ${p.name}?`, text: "The profile leaves the list. Its files stay in data/profiles/ (renamed), so it can be brought back by hand.", ok: "Remove", tone: "danger" }))) return;
        try { const r = await api("/api/profiles", { action: "delete", id: p.id }); await switchProfile(r.active); } catch (err) { toast(`Profile not removed: ${err.message}`, { tone: "bad" }); }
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
