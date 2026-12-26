// Equipped items and dyes: the pure maths, apart from the inventory (which only holds what can still be sold).
import { latestPrices } from "./core.js";
import { capacity, clashes } from "../../../../shared/js/cash-slots.mjs";

export const newId = () => `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** One dye costs 5 tradeable "scrap" items: the cheapest priced crate item right now. -> { name, price, each } | null */
export function scrapDye(catalog, snapshots) {
  const prices = latestPrices(snapshots);
  let best = null;
  for (const c of catalog?.crates || []) for (const i of c.items || []) {
    const price = prices.get(i.name)?.typical;
    if (price > 0 && (!best || price < best.price)) best = { name: i.name, price };
  }
  return best ? { ...best, each: best.price * 5 } : null;
}

/** The equipped items priced: what each would sell for if it could, what was paid, and what its dyes cost. */
export function outfit(equipped, catalog, snapshots) {
  const prices = latestPrices(snapshots), scrap = scrapDye(catalog, snapshots);
  const items = new Map(catalog.items.map((i) => [i.name, i]));
  const rows = equipped.map((e) => {
    const price = prices.get(e.name)?.typical ?? null, qty = Number(e.qty) || 1, dyes = Number(e.dyes) || 0;
    return { e, item: items.get(e.name) || { name: e.name, icon: null, crates: [] }, qty, dyes, value: price != null ? price * qty : null,
      paid: e.buy_price != null ? Number(e.buy_price) * qty : null, dyeCost: dyes * (scrap?.each ?? 0) };
  });
  const part = (slot) => { const list = rows.filter((r) => r.e.slot === slot); return { rows: list, qty: list.reduce((s, r) => s + r.qty, 0), value: list.some((r) => r.value != null) ? list.reduce((s, r) => s + (r.value ?? 0), 0) : null }; };
  return { fit: part("fit"), closet: part("closet"), scrap, dyes: rows.reduce((s, r) => s + r.dyes, 0), dyeCost: rows.reduce((s, r) => s + r.dyeCost, 0) };
}

/** One piece of an inventory line becomes part of the current fit (it can no longer be sold). Pure. */
export function equipFromHoldings(holdings, equipped, id) {
  const h = holdings.find((x) => x.id === id);
  if (!h || !(Number(h.qty) >= 1)) return { holdings, equipped };
  const left = Number(h.qty) - 1;
  return {
    holdings: left ? holdings.map((x) => (x.id === id ? { ...x, qty: left } : x)) : holdings.filter((x) => x.id !== id),
    equipped: [...equipped, { id: newId(), name: h.name, slot: "fit", qty: 1, dyes: left ? 0 : Number(h.dyes) || 0, buy_price: h.buy_price ?? null, note: h.note || "" }],
  };
}

/** Wear an item: what cannot be worn with it goes to the wardrobe. `parts` = Map(id -> slot kind); `replace` = the ring to swap out. Pure. */
export function wear(equipped, id, parts, replace) {
  const part = parts.get(id) || "other", max = capacity(part);
  const worn = equipped.filter((e) => e.slot === "fit" && e.id !== id && clashes(part).includes(parts.get(e.id)));
  const off = new Set(max === null ? [] : max === 1 ? worn.map((e) => e.id) : worn.length >= max ? [replace && worn.some((e) => e.id === replace) ? replace : worn[0].id] : []);
  return equipped.map((e) => (e.id === id ? { ...e, slot: "fit" } : off.has(e.id) ? { ...e, slot: "closet" } : e));
}
export const takeOff = (equipped, id) => equipped.map((e) => (e.id === id ? { ...e, slot: "closet" } : e));
