import test from "node:test";
import assert from "node:assert/strict";
import { valueRows, totals, performance, purchaseHistory, portfolioSeries, mesoVsMoney, addedLine, crateStats } from "../js/core.js";

const snap = (d, items, rates = {}) => ({ taken_at: `2026-12-${d}T12:00:00.000Z`, items: Object.entries(items).map(([name, typical]) => ({ name, typical })), rates });
const catalog = { crates: [], items: [{ name: "A", crates: [] }, { name: "B", crates: [] }] };

test("a gain is what a sale leaves after the 3% market tax", () => {
  const snaps = [snap("01", { A: 100 }, { USD: 10 }), snap("02", { A: 200 })];
  const holdings = [{ id: "a", name: "A", qty: 1, buy_price: 100, bought_at: "2026-12-01" }];
  const [r] = valueRows(holdings, catalog, snaps, "USD");
  assert.equal(r.value, 200);
  assert.equal(r.pl, 94);
  assert.ok(Math.abs(r.plFx - 9.4) < 1e-9);
  const t = totals([r]);
  assert.equal(t.pl, 94);
  assert.ok(Math.abs(t.plPct - 0.94) < 1e-9);
  assert.deepEqual(performance(holdings, snaps, "total"), { value: 200, change: 94, pct: 0.94 });
  assert.equal(purchaseHistory(holdings, snaps)[0].pl, 94);
  assert.equal(crateStats({ crates: [{ id: "c", items: [{ name: "A", rate: 100 }] }], items: [] }, snaps)[0].ev, 194);
});

test("meso vs money takes the change and its date from the same, oldest purchase", () => {
  const snaps = [snap("01", { A: 1, B: 1 }, { USD: 100 }), snap("05", {}, { USD: 200 }), snap("09", {}, { USD: 400 })];
  const rows = valueRows([{ name: "B", qty: 1, buy_price: 1, bought_at: "2026-12-05" }, { name: "A", qty: 1, buy_price: 1, bought_at: "2026-12-01" }], catalog, snaps, "USD");
  assert.deepEqual(mesoVsMoney(rows), { inflation: 3, since: "2026-12-01" });
  assert.equal(mesoVsMoney([]), null);
});

test("the inflation line grows each purchase from its own day, not from the chart start", () => {
  const snaps = [snap("01", { A: 10 }), snap("05", { B: 10 }), snap("09", {})];
  const index = (ms) => ({ "01": 1, "05": 2, "09": 4 })[new Date(ms).toISOString().slice(8, 10)];
  const s = portfolioSeries([{ name: "A", qty: 1, buy_price: 100, bought_at: "2026-12-01" }, { name: "B", qty: 1, buy_price: 100, bought_at: "2026-12-05" }], snaps, "USD", { index });
  assert.deepEqual(s.map((p) => p.adj), [100, 300, 600]);
});

test("an added item has no price paid unless one was typed", () => {
  assert.deepEqual(addedLine({ name: "A", paid: null, bought_at: "2026-12-01" }), { name: "A", bought_at: "2026-12-01", buy_price: null, price_set: false });
  assert.equal(addedLine({ name: "A", paid: 5 }).price_set, true);
});
