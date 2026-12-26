// The Fit page: what you wear now and what you once equipped. Equipped items can never be traded, so they are kept
// apart from the inventory and never count in its worth; the market price is shown for fun.
import "./app-state.js";
import { html, fresh, nothing } from "/shared/js/view.mjs";
import { tableView } from "/shared/js/table-view.mjs";
import { toast } from "/shared/js/feedback.mjs";
import { itemIcon } from "/shared/js/item-icon.mjs";
import { equipFromHoldings, newId, outfit } from "./outfit.js";
import { $, TRASH, change, full, market, meso, state } from "./app-state.js";

const SLOTS = { fit: "Current fit", closet: "Wardrobe" };

function columns(slot) {
  const other = slot === "fit" ? "closet" : "fit";
  return [
    { key: "name", label: "Item", cell: (r) => html`<div class="item-cell">${itemIcon(r.item, { size: 32 })}<button type="button" class="link-btn strong one-line" data-info=${r.item.name} title=${`${r.item.name}: price history`}>${r.item.name}</button>${r.dyes ? html`<span class="badge badge--info badge--sm badge--after" title=${`Dyed ${r.dyes} ${r.dyes === 1 ? "time" : "times"}`}>Dyed${r.dyes > 1 ? ` ×${r.dyes}` : ""}</span>` : ""}</div>`, value: (r) => r.item.name },
    { key: "qty", label: "Qty", num: true, cell: (r) => r.qty, value: (r) => r.qty },
    { key: "price", label: "Market", num: true, title: "What it would sell for if it could still be traded", cell: (r) => (r.value == null ? "—" : html`<span title=${full(r.value)}>${meso(r.value)}</span>`), value: (r) => r.value ?? -1 },
    { key: "paid", label: "Paid", num: true, cell: (r) => (r.paid == null ? html`<span class="muted">—</span>` : meso(r.paid)), value: (r) => r.paid ?? -1 },
    { key: "dye", label: "Dyes", num: true, title: "5 of the cheapest crate item per dye, at today's price", cell: (r) => html`<div class="stepper stepper--sm">
      <button type="button" data-fit-dye="-1" data-id=${r.e.id} aria-label=${`One dye less on ${r.item.name}`} ?disabled=${!r.dyes}>−</button>
      <input type="text" readonly .value=${String(r.dyes)} aria-label=${`Dyes on ${r.item.name}`}>
      <button type="button" data-fit-dye="1" data-id=${r.e.id} aria-label=${`One dye more on ${r.item.name}`}>+</button></div>`, value: (r) => r.dyes },
    { key: "dyeCost", label: "Dye cost", num: true, cell: (r) => (r.dyeCost ? html`<span class="badge badge--warn badge--sm" title=${full(r.dyeCost)}>+${meso(r.dyeCost)}</span>` : html`<span class="muted">—</span>`), value: (r) => r.dyeCost ?? 0 },
    { key: "move", label: "", cell: (r) => html`<button type="button" class="btn btn--sm" data-fit-move=${other} data-id=${r.e.id}>${slot === "fit" ? "Take off" : "Wear"}</button>`, value: () => 0 },
    { key: "remove", label: "", cell: (r) => html`<button class="icon-btn icon-btn--danger" type="button" data-fit-remove=${r.e.id} aria-label=${`Remove ${r.item.name}`} title="Remove (Undo brings it back)">${TRASH}</button>`, value: () => 0 },
  ];
}

export function renderFit() {
  const o = outfit(state.equipped, state.catalog, market());
  const stat = (label, value, note = "") => html`<div class="stat"><div class="stat__label">${label}</div><div class="stat__value">${value}</div>${note ? html`<div class="stat__note">${note}</div>` : nothing}</div>`;
  fresh([
    stat("Current fit", meso(o.fit.value), `${o.fit.qty} items, market price`),
    stat("Wardrobe", meso(o.closet.value), `${o.closet.qty} items, market price`),
    stat("Spent on dyes", meso(o.dyeCost), o.scrap ? `${o.dyes} dyes × 5 ${o.scrap.name} (${meso(o.scrap.price)})` : "no priced crate item yet"),
  ], $("fit-summary"));
  for (const slot of Object.keys(SLOTS)) {
    fresh(tableView({ columns: columns(slot), rows: o[slot].rows, rowKey: (r) => r.e.id, filters: false, windowed: false, label: SLOTS[slot], empty: slot === "fit" ? "Nothing worn yet." : "Nothing in the wardrobe yet." }), $(`fit-${slot}`));
  }
  fresh(state.catalog.items.map((i) => html`<option value=${i.name}></option>`), $("fit-names"));
}

/** Move one piece from the inventory into the current fit. */
export function equip(id) {
  const h = state.holdings.find((x) => x.id === id);
  if (!h) return;
  change(`equip ${h.name}`, () => { const r = equipFromHoldings(state.holdings, state.equipped, id); state.holdings = r.holdings; state.equipped = r.equipped; });
  toast(`${h.name} is now in your current fit.`, { tone: "good" });
}

export function bindFit() {
  $("fit-add").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("fit-name"), typed = input.value.trim();
    if (!typed) return;
    const name = state.catalog.items.find((i) => i.name.toLowerCase() === typed.toLowerCase())?.name || typed;
    const slot = $("fit-slot").value === "closet" ? "closet" : "fit";
    if (change(`add ${name}`, () => { state.equipped = [...state.equipped, { id: newId(), name, slot, qty: 1, dyes: 0, buy_price: null, note: "" }]; })) input.value = "";
  });
  $("view-fit").addEventListener("click", (e) => {
    const b = /** @type {any} */ (e.target).closest("[data-fit-move],[data-fit-dye],[data-fit-remove]");
    if (!b) return;
    const id = b.dataset.id || b.dataset.fitRemove, x = state.equipped.find((y) => y.id === id);
    if (!x) return;
    if (b.dataset.fitRemove) change(`remove ${x.name}`, () => { state.equipped = state.equipped.filter((y) => y.id !== id); });
    else change(`${b.dataset.fitMove ? "move" : "dye"} ${x.name}`, () => {
      state.equipped = state.equipped.map((y) => (y.id !== id ? y : b.dataset.fitMove ? { ...y, slot: b.dataset.fitMove } : { ...y, dyes: Math.max(0, Math.min(99, y.dyes + Number(b.dataset.fitDye))) }));
    });
  });
}
