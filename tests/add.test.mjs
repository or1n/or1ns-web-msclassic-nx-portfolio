import test from "node:test";
import assert from "node:assert/strict";
import { mergeStacks, latestPrices } from "../js/core.js";

const snaps = [
  { taken_at: "2026-12-01T00:00:00Z", items: [{ name: "A", typical: 100 }] },
  { taken_at: "2026-12-02T00:00:00Z", items: [{ name: "A", typical: 120 }, { name: "B", typical: 5 }] },
];

test("latestPrices keeps the newest price and is computed once per list", () => {
  const m = latestPrices(snaps);
  assert.equal(m.get("A").typical, 120);
  assert.equal(latestPrices(snaps), m, "same list, same result object");
  const grown = [...snaps, { taken_at: "2026-12-03T00:00:00Z", items: [{ name: "A", typical: 130 }] }];
  assert.equal(latestPrices(grown).get("A").typical, 130);
});

test("adding the same item twice at the same price and day stacks the quantity", () => {
  const base = { name: "Pet X", buy_price: 1000, bought_at: "2026-12-18", crate: null, note: "" };
  const list = mergeStacks([{ id: "h1", qty: 1, order: 0, ...base }, { id: "h2", qty: 2, order: 1, ...base }]);
  assert.equal(list.length, 1);
  assert.equal(list[0].qty, 3);
  assert.equal(list[0].name, "Pet X");
  assert.equal(list[0].buy_price, 1000);
});

test("a different price keeps a separate line", () => {
  const b = { name: "Pet X", bought_at: "2026-12-18", crate: null, qty: 1 };
  assert.equal(mergeStacks([{ id: "a", buy_price: 1, order: 0, ...b }, { id: "b", buy_price: 2, order: 1, ...b }]).length, 2);
});

test("a dye costs five of the cheapest crate item and is kept apart from the inventory", async () => {
  const { outfit, scrapDye, equipFromHoldings } = await import("../js/outfit.js");
  const { valueRows } = await import("../js/core.js");
  const { cleanEquipped, cleanHoldings } = await import("../lib/clean.mjs");
  const catalog = { items: [], crates: [{ id: "c", items: [{ name: "A" }, { name: "B" }] }] };
  assert.deepEqual(scrapDye(catalog, snaps), { name: "B", price: 5, each: 25 });
  const o = outfit(cleanEquipped([{ name: "A", slot: "fit", dyes: 3 }, { name: "B", slot: "nowhere", qty: 4 }]), catalog, snaps);
  assert.equal(o.dyeCost, 75);
  assert.equal(o.fit.value, 120);
  assert.equal(o.closet.value, 20);
  const moved = equipFromHoldings([{ id: "h", name: "A", qty: 2, buy_price: 100 }], [], "h");
  assert.equal(moved.holdings[0].qty, 1);
  assert.equal(moved.equipped[0].slot, "fit");
  const [row] = valueRows(cleanHoldings([{ name: "A", qty: 1, buy_price: 100, dyes: 1 }]), catalog, snaps);
  assert.equal(row.cost, 125);
});

test("wearing swaps what clashes: one hat, two rings, an overall takes top and bottom", async () => {
  const { wear } = await import("../js/outfit.js");
  const list = [["a", "fit"], ["b", "closet"], ["r1", "fit"], ["r2", "fit"], ["r3", "closet"], ["o", "closet"], ["t", "fit"], ["p", "fit"]].map(([id, slot]) => ({ id, slot }));
  const parts = new Map([["a", "hat"], ["b", "hat"], ["r1", "ring"], ["r2", "ring"], ["r3", "ring"], ["o", "overall"], ["t", "top"], ["p", "bottom"]]);
  const at = (l) => Object.fromEntries(l.map((e) => [e.id, e.slot]));
  assert.deepEqual([at(wear(list, "b", parts)).a, at(wear(list, "b", parts)).b], ["closet", "fit"]);
  const rings = at(wear(list, "r3", parts, "r2"));
  assert.deepEqual([rings.r1, rings.r2, rings.r3], ["fit", "closet", "fit"]);
  const overall = at(wear(list, "o", parts));
  assert.deepEqual([overall.t, overall.p, overall.o], ["closet", "closet", "fit"]);
});
