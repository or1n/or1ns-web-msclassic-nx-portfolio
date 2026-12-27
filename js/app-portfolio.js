// Cash Portfolio page: summary, portfolio table and holdings (split from app.js).
import "./app-state.js";
import { nxPer1k } from "/shared/js/bento.mjs";
import { forecastView } from "/shared/js/forecast.mjs";
import { toast } from "/shared/js/feedback.mjs";
import { ask } from "/shared/js/dialog.mjs";
import { treeTableView } from "/shared/js/tree-table.mjs";
import { html, fresh, draw, nothing } from "/shared/js/view.mjs";
import { itemIcon } from "/shared/js/item-icon.mjs";
import { emptyState } from "/shared/js/data-states.mjs";
import { CURRENCIES, latestPrices, valueRows, totals, byCrate, sortHoldingRows, crateLabel, cratesOf, newestRate, crateStart, releaseLabel, priceOn, dateForPrice, parseMeso, addedLine, mesoVsMoney } from "./core.js";
import { $, INS, INS_META, TRASH, TT_CHEV, adviceView, avatarView, change, crateIcon, fc, fmtPer1k, full, history, iconImg, ins, market, me, meso, money, num0, pct, prefs, showMoney, signed, state, today, tone, when } from "./app-state.js";
import { addDateFor } from "./app-actions.js";

export function itemByName(name) { return state.catalog.items.find((i) => i.name === name); }
// the release date is its own parameter (shown as a tag), so a date in brackets is dropped from the name: "Mystery Fashion Crate (Nov 18)" -> "Mystery Fashion Crate"
export function crateText(c) { return crateLabel(c).replace(/ *[(][A-Za-z]+[.]? [0-9]{1,2}[)]/, "").replace(/, *[A-Za-z]+[.]? [0-9]{1,2}[)]/, ")").trim(); }
export const cur = () => state.settings.currency;
export { parseMeso };
export const nxPer = () => (cur() === "EUR" ? state.settings.nx_per_eur || eurNxFromUsd() : state.settings.nx_per_usd || 1000);
function eurNxFromUsd() {
  // without your own NX-per-euro figure, use the dollar figure and your two meso rates
  const u = newestRate(market(), "USD"), e = newestRate(market(), "EUR");
  return u && e ? (state.settings.nx_per_usd || 1000) * (e.rate / u.rate) : null;
}

export function renderInfo() {
  const last = state.snapshots[state.snapshots.length - 1];
  const prices = latestPrices(market());
  $("last-import").textContent = last
    ? `Last import ${when(last.taken_at)} · ${prices.size} items priced (${last.source || "meso.watch"})`
    : "No prices yet. The Chrome extension reads the Cash Shop list from meso.watch into the hub; press Get meso price after a read.";
  const r = newestRate(market(), cur());
  $("rate-text").textContent = r
    ? `${fmtPer1k(r.rate)} (from ${when(r.taken_at)})`
    : `No ${cur()} rate yet: press Get meso price to see real money.`;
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
  { key: "pl", label: "Gain", width: "92px", cls: "num", tip: "Worth after the 3% market tax, minus what you paid, in meso." },
  { key: "plPct", label: "Gain %", width: "76px", cls: "num", tip: "Gain as a share of what you paid: sort on it to see your best investments." },
  { key: "worn", label: "Worn", width: "84px", cls: "num", tip: "Characters wearing it (ClassicRank, all time). A worn copy can never be traded again: it is gone from the market." },
  { key: "advice", label: "Advice · 30 d", width: "130px", tip: "buy / hold / sell from the 30-day forecast, and under it what look-alike items did in 30 days. Hover for the numbers." },
  { key: "valueFx", label: "Worth $", width: "84px", cls: "num", money: true, tip: "Worth in real money at the newest rate." },
  { key: "plFx", label: "Gain $", width: "88px", cls: "num", money: true, tip: "Real money now minus real money then: a meso gain can be a loss once meso lose value." },
  { key: "actions", label: "", width: "116px", cls: "c-act", tip: "" },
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
  const r = newestRate(market(), cur());
  const vs = mesoVsMoney(rows), infl = vs?.inflation ?? null;
  const stat = (label, value, note = "", cls = "", tip = "") => html`<div class="stat" title=${tip || nothing}><div class="stat__label">${label}</div><div class=${`stat__value ${cls}`}>${value}</div>${note ? html`<div class="stat__note">${note}</div>` : ""}</div>`;
  const sells = new Set(rows.filter((x) => ins(x.item.name)?.action === "sell").map((x) => x.item.name)).size;
  fresh([
    INS_META?.nx_rate ? stat("NX rate", nxPer1k(INS_META.nx_rate), "median of the items bought with NX", "", "Price ÷ NX price over every NX item with 5+ sales") : "",
    INS.size ? stat("To let go", String(sells), "items the advice says to sell", sells ? "down" : "", "Advice 'sell': the 30-day forecast (look-alike items, or the trend when there are too few) says selling is better than holding") : "",
    stat("Worth now", meso(t.value), `${t.count} lines · ${t.qty} items${t.unpriced ? ` · ${t.unpriced} without a price` : ""}`, "", full(t.value)),
    stat("Paid", meso(t.cost), "what you entered", "", full(t.cost)),
    stat("Gain in meso", signed(t.pl, meso), t.plPct == null ? "after 3% tax" : `${pct(t.plPct)} after 3% tax`, tone(t.pl), full(t.pl)),
    ...(showMoney() ? [
    stat(`Worth in ${cur()}`, money(t.valueFx), r ? fmtPer1k(r.rate) : "press Get meso price"),
    stat(`Gain in ${cur()}`, money(t.plFx), t.plFxPct != null ? pct(t.plFxPct) : "needs a rate at buy time", tone(t.plFx),
      "Real money a sale now would leave (after the 3% tax) minus what you paid in real money then."),
    stat("Meso vs money", infl == null ? "—" : pct(infl), vs ? `since ${vs.since}: ${infl > 0 ? "meso lost value" : infl < 0 ? "meso gained value" : "no change"}` : "needs two rates",
      infl > 0 ? "is-down" : infl < 0 ? "is-up" : "", "How many more meso one unit of money buys now than at your oldest purchase."),
    ] : []),
  ], $("summary"));
}

function pfCell(c, r) {
  const h = r.h;
  switch (c.key) {
    case "name": return html`<div class="item-cell">${state.sort.column ? "" : html`<span class="drag-handle" title="Drag to move (or Alt+↑/↓ on the row)" aria-hidden="true">⠿</span>`}${iconImg(r.item)}<button type="button" class="link-btn strong one-line" data-info=${r.item.name} title=${`${r.item.name}${h.note ? ` · ${h.note}` : ""}: price history`}>${r.item.name}</button>${h.dyes ? html`<span class="badge badge--info badge--sm badge--after" title="Dye cost is added to what you paid">Dyed${h.dyes > 1 ? ` ×${h.dyes}` : ""}</span>` : ""}${h.note ? html`<span class="note-dot" title=${h.note} aria-label=${`Note: ${h.note}`}>✎</span>` : ""}</div>`;
    case "crate": return crateIcon(r.crate);
    case "qty": return html`<div class="stepper stepper--sm" data-id=${h.id} title="Scroll over it, or use − and +">
      <button type="button" data-step="-1" aria-label="One less">−</button>
      <input type="text" inputmode="numeric" .value=${String(h.qty ?? "")} data-edit="qty" data-id=${h.id} aria-label=${`Amount of ${r.item.name}`}>
      <button type="button" data-step="1" aria-label="One more">+</button></div>`;
    case "cost": return html`<input class="cell-input input--num" type="text" inputmode="numeric" .value=${h.buy_price == null ? "" : h.buy_price.toLocaleString("en-US")} placeholder="meso" data-edit="buy_price" data-id=${h.id} aria-label=${`Paid each for ${r.item.name}`} title="Meso you paid for one. You can type 9.5M or 250K.">`;
    case "costTotal": return r.cost == null ? "—" : html`<span class=${r.qty > 1 || r.dyeCost ? "" : "muted"} title=${full(r.cost)}>${meso(r.cost)}</span>${r.dyeCost ? html` <span class="badge badge--warn badge--sm" title="Of which dye: 5 of the cheapest crate item per dye">+${meso(r.dyeCost)} dye</span>` : ""}`;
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
    case "actions": return html`<button class="btn btn--sm" type="button" data-equip=${h.id} aria-label=${`Equip one ${r.item.name}`} title="Move one into your current fit: it can never be traded again">Equip</button><button class="icon-btn icon-btn--danger" type="button" data-remove=${h.id} aria-label=${`Remove ${r.item.name}`} title="Remove from your inventory (Undo brings it back)">${TRASH}</button>`;
    default: return "";
  }
}

function groupCell(c, node, { open }) {
  const t = node.totals;
  switch (c.key) {
    case "name": return html`<button type="button" class="tt-toggle" data-toggle-node=${node.id} aria-expanded=${String(open)} title=${`${open ? "Close" : "Open"} this crate`}>${TT_CHEV}${node.crate?.icon ? itemIcon({ icon: node.crate.icon, name: crateLabel(node.crate) }, { size: 24 }) : ""}<span class="tt-name">${node.name}</span></button>${releaseLabel(node.crate) ? html` <span class="badge badge--info badge--sm badge--after" title="Release date of this crate">${releaseLabel(node.crate)}</span>` : ""}`;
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

export function renderPortfolio() {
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
      ${itemIcon(r.item, { size: 32 })}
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

/** false when the value was refused and nothing changed */
export function setHolding(id, field, raw) {
  const h = state.holdings.find((x) => x.id === id);
  if (!h) return false;
  if (field === "buy_price" && String(raw).trim() && parseMeso(raw) == null) { toast(`"${raw}" is not a meso amount. Type it like 9.5M or 250K.`, { tone: "warn" }); return false; }
  if (field === "qty" && !Number.isFinite(Number(raw))) { toast(`"${raw}" is not an amount.`, { tone: "warn" }); return false; }
  const what = { qty: "amount", buy_price: "price paid", bought_at: "date", bought_mode: "date" }[field];
  return change(`${what} of ${h.name}`, () => {
    const x = state.holdings.find((y) => y.id === id);
    if (field === "qty") x.qty = Math.max(0, Math.round(Number(raw) || 0));
    else if (field === "bought_mode") { x.bought_at = raw === "release" ? "release" : today(); x.date_set = raw === "release"; x.price_set ??= x.buy_price != null; }
    else if (field === "buy_price") { x.buy_price = parseMeso(raw); x.price_set = x.buy_price != null; x.date_set ??= x.bought_at != null;   // older lines: what is there counts as typed
      if (x.price_set && !x.date_set) { const d = dateForPrice(market(), x.name, x.buy_price); if (d) { x.bought_at = d; toast(`Bought set to ${d}, the day the price was closest to that.`, { tone: "info" }); } } }
    else if (field === "bought_at") { x.bought_at = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null; x.date_set = !!x.bought_at; x.price_set ??= x.buy_price != null; if (x.date_set && !x.price_set) { const v = priceOn(market(), x.name, x.bought_at); if (v != null) { x.buy_price = Math.round(v); toast(`Paid set to that day's market price, ${meso(x.buy_price)}. Change it if you paid something else.`, { tone: "info" }); } } }
  }, id);   // you only need to remember one of the two: the price paid gives the day it cost that, the day gives that day's price
}

/** An item of a crate that is not released yet cannot have been bought: says so and returns true. */
function unreleased(name, crate) {
  const cr = crate ? state.catalog.crates.find((c) => c.id === crate) : cratesOf(state.catalog, name)[0];
  const start = cr ? crateStart(cr) : null;
  if (!start || start <= today()) return false;
  toast(`${name} is from ${crateLabel(cr)}, released ${start}: not added yet.`, { tone: "warn" });
  return true;
}

export function addHolding({ name, qty = 1, buy_price = null, bought_at = today(), crate = null, note = "", price_set = false, date_set = false }) {
  if (unreleased(name, crate)) return null;
  const order = state.holdings.reduce((m, h) => Math.max(m, h.order ?? 0), -1) + 1;
  const id = `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  state.holdings.push({ id, name, qty, buy_price, bought_at, crate: crate || cratesOf(state.catalog, name)[0]?.id || null, note, order, price_set, date_set });
  return id;
}

export async function addDialog(preset = "") {
  const options = state.catalog.items.map((i) => html`<option value=${i.name}></option>`);
  const ok = await ask({
    title: "Add an item",
    ok: "Add",
    html: html`<div class="stack add-form">
      <label class="field"><span class="field__label">Item</span>
        <input class="input" name="name" list="all-items" value=${preset} placeholder="Type to search" autocomplete="off" required></label>
      <datalist id="all-items">${options}</datalist>
      <div class="ui-auto-grid ui-auto-grid--narrow">
        <label class="field"><span class="field__label">Amount</span><input class="input" name="qty" type="number" min="1" step="1" value="1"></label>
        <label class="field"><span class="field__label">Paid each (meso)</span><input class="input" name="paid" placeholder="e.g. 9.5M" inputmode="numeric"></label>
        <label class="field"><span class="field__label">Bought on</span><input class="input" name="date" type="date" value=${today()}></label>
      </div>
      <label class="field"><span class="field__label">Crate</span><select class="select" name="crate"><option value="">Found from the item</option>${state.catalog.crates.map((c) => html`<option value=${c.id}>${crateText(c)}</option>`)}</select></label>
      <label class="field"><span class="field__label">Note</span><input class="input" name="note" placeholder="Optional"></label>
      <p class="small muted" id="add-price">Leave “Paid” empty if you do not know it: no gain is counted until you enter it.</p>
    </div>`,
  });
  const d = document.querySelector("dialog.ask");
  if (!ok) return;
  const v = (n) => /** @type {any} */ (d).querySelector(`[name=${n}]`).value;
  const name = v("name").trim();
  const item = state.catalog.items.find((i) => i.name.toLowerCase() === name.toLowerCase());
  if (!item) { toast(`“${name}” is not in the item list. Pick a name from the suggestions.`, { tone: "warn" }); return; }
  const paid = parseMeso(v("paid"));
  if (paid == null && v("paid").trim()) { toast(`"${v("paid")}" is not a meso amount. Type it like 9.5M or 250K.`, { tone: "warn" }); return; }
  const fields = addedLine({ name: item.name, qty: Math.max(1, Math.round(Number(v("qty")) || 1)), paid, bought_at: v("date") || today(), crate: v("crate") || null, note: v("note").trim(), date_set: !!v("date") && v("date") !== today() });
  if (unreleased(item.name, fields.crate)) return;
  let id;
  change(`add ${item.name}`, () => { id = addHolding(fields); });
  flashRow(id);
}

export function quickAdd(name) {
  let id;
  const bought = addDateFor(name);
  if (unreleased(name)) return;
  if (!change(`add ${name}`, () => { id = addHolding(addedLine({ name, paid: null, bought_at: bought, date_set: prefs().add_date !== "today" })); }, name)) return;
  // stacking may have merged it into an existing line: light that one up
  id = state.holdings.find((h) => h.id === id)?.id || state.holdings.find((h) => h.name === name && h.bought_at === bought)?.id;
  flashRow(id);
  toast(`${name} added. Enter what you paid to see its gain.`, { tone: "good", action: { label: "Undo", run: () => history.undo() } });
}

export function removeHolding(id) {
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
export const MK_COLS = [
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
  { key: "advice", label: "Advice · 30 d", width: "130px", tip: "buy / hold / sell from the 30-day forecast, and under it what look-alike items did in 30 days." },

];
