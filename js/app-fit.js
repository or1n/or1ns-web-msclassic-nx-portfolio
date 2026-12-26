// The Fit page: the character's cash slots and the selected item beside everything equipped, worn or not. Equipped items can never be traded,
// so they are kept apart from the inventory and never count in its worth; the market price is shown for interest.
import "./app-state.js";
import { html, fresh, nothing } from "/shared/js/view.mjs";
import { renderEquipWindow } from "/shared/js/equip-window.mjs";
import { CASH_LAYOUT, PART_LABELS, partOf } from "/shared/js/cash-slots.mjs";
import { emptyState } from "/shared/js/data-states.mjs";
import { toast } from "/shared/js/feedback.mjs";
import { itemIcon } from "/shared/js/item-icon.mjs";
import { hubPriceList } from "/shared/js/hub.mjs";
import { equipFromHoldings, newId, outfit, takeOff, wear } from "./outfit.js";
import { $, TRASH, change, full, history, market, meso, state } from "./app-state.js";

let selected = "", filter = "all", slotKeys = {}, lastRows = [];
const extra = new Map();   // name -> { game_id, icon } from the hub, for equipped items the crate catalog does not hold
let asked = false;

/** Items outside the crate catalog (pet equipment...) get their picture and slot from the hub's cash list, once. */
function lookUpUnknown() {
  if (asked || !state.equipped.some((e) => !state.catalog.items.some((i) => i.name === e.name))) return;
  asked = true;
  hubPriceList({ category: "Cash" }).then((pl) => {
    for (const r of pl.items) { const id = Number(/\/(\d+)\.png$/.exec(r.icon_url || "")?.[1]); if (id) extra.set(r.name, { game_id: id, icon: r.icon_url }); }
    renderFit();
  }).catch(() => { asked = false; });
}

const partFor = (item) => partOf(item.game_id || item.code);

function rows() {
  const o = outfit(state.equipped, state.catalog, market());
  for (const r of [...o.fit.rows, ...o.closet.rows]) {
    const known = extra.get(r.item.name);
    if (!r.item.icon && known) r.item = { ...r.item, ...known };
    r.part = partFor(r.item);
  }
  return o;
}

const dyed = (n) => (n ? html`<span class="badge badge--info badge--sm" title=${`Dyed ${n} ${n === 1 ? "time" : "times"}`}>Dyed${n > 1 ? ` ×${n}` : ""}</span>` : nothing);
const tile = (r) => {
  const tip = `${r.item.name}${r.value != null ? ` · market ${full(r.value)}` : ""}${r.dyes ? ` · dyed ×${r.dyes}` : ""}`;
  return html`<button type="button" class="ui-pick" data-fit-pick=${r.e.id} aria-pressed=${String(r.e.slot === "fit")} title=${tip}>
    ${itemIcon(r.item, { size: 40 })}
    <span class="ui-pick__name">${r.item.name}${r.qty > 1 ? ` ×${r.qty}` : ""}</span>
    <span class="ui-pick__sub">${r.value != null ? meso(r.value) : "no price"}</span>
    <span class="cluster">${r.e.slot === "fit" ? html`<span class="badge badge--good badge--sm">Wearing</span>` : nothing}${dyed(r.dyes)}</span>
  </button>`;
};
const stat = (label, value, note = "") => html`<div class="stat"><div class="stat__label">${label}</div><div class="stat__value">${value}</div>${note ? html`<div class="stat__note">${note}</div>` : nothing}</div>`;

function drawWindow(worn) {
  slotKeys = {};
  const rings = worn.filter((r) => r.part === "ring");
  for (const [key, cell] of Object.entries(CASH_LAYOUT)) {
    const here = cell.part === "ring" ? rings[key === "ring" ? 0 : 1] : worn.find((r) => r.part === cell.part || (key === "top" && r.part === "overall"));
    if (here) slotKeys[key] = here;
  }
  const covered = slotKeys.top?.part === "overall";
  const fits = (key, part) => part === CASH_LAYOUT[key].part || (key === "top" && part === "overall");
  const slots = {}, choices = {};
  for (const key of Object.keys(CASH_LAYOUT)) {
    const here = slotKeys[key];
    slots[key] = { name: here?.item.name || "" };
    choices[key] = lastRows.filter((r) => fits(key, r.part) && (r === here || r.e.slot !== "fit")).map((r) => ({
      name: r.item.name, icon: r.item.icon, price: r.value, stats: r.dyes ? [{ value: `Dyed${r.dyes > 1 ? ` ×${r.dyes}` : ""}`, tone: "good" }] : [],
    }));
  }
  renderEquipWindow($("fit-window"), {
    layout: CASH_LAYOUT, title: "CASH EQUIPMENT", tabs: ["Deco"], slots, choices,
    selected: Object.keys(slotKeys).find((k) => slotKeys[k].e.id === selected),
    note: covered ? "The overall covers the bottom slot." : "Pick in a slot to change what you wear; click a slot for its details.",
    onChange: (key, name) => {
      const next = lastRows.find((r) => r.item.name === name && r.e.slot !== "fit" && fits(key, r.part));
      if (next) put(next, slotKeys[key]?.e.id);
      else if (!name && slotKeys[key]) remove(slotKeys[key]);
    },
    onSelect: (key) => {
      if (slotKeys[key]) selected = slotKeys[key].e.id;
      else filter = CASH_LAYOUT[key].part;
      renderFit();
      if (!slotKeys[key]) $("fit-filter").scrollIntoView({ behavior: "smooth", block: "nearest" });
    },
  });
}

/** A message with its own Undo (Ctrl+Z does the same). */
const done = (message, tone = "info") => toast(message, { tone, timeout: 8000, action: { label: "Undo", run: () => history.undo() } });

/** Wear one item (what clashes goes to the wardrobe). */
function put(r, replace) {
  selected = r.e.id;
  const parts = new Map(lastRows.map((x) => [x.e.id, x.part]));
  if (change(`wear ${r.item.name}`, () => { state.equipped = wear(state.equipped, r.e.id, parts, replace); })) done(`Wearing ${r.item.name}.`, "good");
}
function remove(r) {
  selected = r.e.id;
  if (change(`take off ${r.item.name}`, () => { state.equipped = takeOff(state.equipped, r.e.id); })) done(`${r.item.name} taken off.`);
}

function drawDetail(r, scrap) {
  const host = $("fit-detail");
  if (!r) { fresh(emptyState({ kind: "none", what: "selection", hint: "Click a slot or an item." }), host); return; }
  const worn = r.e.slot === "fit";
  fresh(html`<div class="stack">
    <div class="cluster">${itemIcon(r.item, { size: 64 })}
      <div><button type="button" class="link-btn strong" data-info=${r.item.name} title="Price history">${r.item.name}</button>
        <div class="cluster"><span class=${`badge badge--sm ${worn ? "badge--good" : "badge--muted"}`}>${worn ? "Wearing" : "Not worn"}</span><span class="badge badge--sm">${PART_LABELS[r.part]}</span>${dyed(r.dyes)}</div></div></div>
    <div class="stats">
      ${stat("Market price", r.value == null ? "—" : meso(r.value), r.qty > 1 ? `${r.qty} pieces` : "if it could be sold")}
      ${stat("You paid", r.paid == null ? "—" : meso(r.paid))}
      ${stat("Dye cost", r.dyeCost ? meso(r.dyeCost) : "—", r.dyes && scrap ? `${r.dyes} × 5 ${scrap.name}` : "")}
    </div>
    <div class="cluster"><span class="small muted">Dyes</span>
      <div class="stepper stepper--sm">
        <button type="button" data-fit-dye="-1" data-id=${r.e.id} aria-label="One dye less" ?disabled=${!r.dyes}>−</button>
        <input type="text" readonly .value=${String(r.dyes)} aria-label=${`Dyes on ${r.item.name}`}>
        <button type="button" data-fit-dye="1" data-id=${r.e.id} aria-label="One dye more">+</button></div></div>
    <div class="cluster">
      <button type="button" class="btn btn--primary" data-fit-toggle=${r.e.id}>${worn ? "Take off" : "Wear"}</button>
      <button type="button" class="btn btn--ghost" data-fit-remove=${r.e.id} title="Remove from this list (Undo brings it back)">${TRASH} Remove</button>
    </div></div>`, host);
}

export function renderFit() {
  lookUpUnknown();
  const o = rows();
  lastRows = [...o.fit.rows, ...o.closet.rows];
  const worn = o.fit.rows, closet = o.closet.rows;
  if (!lastRows.some((r) => r.e.id === selected)) selected = (worn[0] || closet[0])?.e.id || "";
  fresh([
    stat("All equipped", meso(o.fit.value + o.closet.value), `${o.fit.qty + o.closet.qty} items, market price`),
    stat("Current fit", meso(o.fit.value), `${o.fit.qty} items you wear now`),
    stat("Equipped, not worn", meso(o.closet.value), `${o.closet.qty} items waiting`),
    stat("Spent on dyes", meso(o.dyeCost), o.scrap ? `${o.dyes} dyes × 5 ${o.scrap.name} (${meso(o.scrap.price)})` : "no priced crate item yet"),
  ], $("fit-summary"));
  drawWindow(worn);
  drawDetail(lastRows.find((r) => r.e.id === selected), o.scrap);
  // the list keeps its order, so an item stays where it was when you put it on
  const order = new Map(state.equipped.map((e, i) => [e.id, i])), all = [...lastRows].sort((a, b) => order.get(a.e.id) - order.get(b.e.id));
  if (filter !== "all" && !all.length) filter = "all";
  const parts = [...new Set(["all", ...all.map((r) => r.part), filter])];
  fresh(parts.map((p) => html`<button type="button" class="seg__btn" data-fit-filter=${p} aria-pressed=${String(filter === p)}>${p === "all" ? "All" : PART_LABELS[p]}</button>`), $("fit-filter"));
  const list = all.filter((r) => filter === "all" || r.part === filter);
  fresh(list.length ? html`<div class="ui-pick-grid ui-pick-grid--all">${list.map(tile)}</div>` : emptyState({ kind: "none", what: "items here", hint: "Add one below, or equip from your inventory." }), $("fit-closet"));
  fresh(state.catalog.items.map((i) => html`<option value=${i.name}></option>`), $("fit-names"));
}

/** Move one piece from the inventory into the current fit. */
export function equip(id) {
  const h = state.holdings.find((x) => x.id === id);
  if (!h) return;
  change(`equip ${h.name}`, () => {
    const r = equipFromHoldings(state.holdings, state.equipped, id);
    state.holdings = r.holdings;
    const parts = new Map(r.equipped.map((e) => [e.id, partFor(state.catalog.items.find((i) => i.name === e.name) || extra.get(e.name) || {})]));
    state.equipped = wear(r.equipped, r.equipped.at(-1).id, parts);
  });
  done(`${h.name} is now in your current fit.`, "good");
}

export function bindFit() {
  $("fit-add").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("fit-name"), typed = input.value.trim();
    if (!typed) return;
    const name = state.catalog.items.find((i) => i.name.toLowerCase() === typed.toLowerCase())?.name || typed;
    const id = newId();
    if (change(`add ${name}`, () => { state.equipped = [...state.equipped, { id, name, slot: "closet", qty: 1, dyes: 0, buy_price: null, note: "" }]; })) { input.value = ""; selected = id; renderFit(); }
  });
  $("view-fit").addEventListener("click", (e) => {
    const b = /** @type {any} */ (e.target).closest("[data-fit-pick],[data-fit-filter],[data-fit-toggle],[data-fit-dye],[data-fit-remove]");
    if (!b) return;
    const d = b.dataset;
    if (d.fitFilter) { filter = d.fitFilter; renderFit(); return; }
    const r = lastRows.find((x) => x.e.id === (d.fitPick || d.fitToggle || d.fitRemove || d.id));
    if (!r) return;
    if (d.fitPick || d.fitToggle) { if (r.e.slot === "fit") remove(r); else put(r); }
    else if (d.fitRemove) { if (change(`remove ${r.item.name}`, () => { state.equipped = state.equipped.filter((y) => y.id !== r.e.id); })) done(`${r.item.name} removed.`); }
    else change(`dye ${r.item.name}`, () => { state.equipped = state.equipped.map((y) => (y.id !== r.e.id ? y : { ...y, dyes: Math.max(0, Math.min(99, y.dyes + Number(d.fitDye))) })); });
  });
}
