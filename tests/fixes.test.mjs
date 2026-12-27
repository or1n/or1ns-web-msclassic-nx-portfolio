import test from "node:test";
import assert from "node:assert/strict";
import { parseMeso, mesoRateSnapshots, rateAt, valueRows, totals, portfolioSeries, priceAt, latestPrices, mergeStacks, dateForPrice } from "../js/core.js";
import { cleanHoldings, cleanItems, checkSave, withLock } from "../lib/clean.mjs";

const at = (d) => "2026-12-" + d + "T12:00:00.000Z";
const snap = (d, items, rates = {}) => ({ taken_at: at(d), items: Object.entries(items).map(([name, typical]) => ({ name, typical })), rates });
const catalog = { crates: [], items: [{ name: "A", crates: [] }, { name: "B", crates: [] }] };

test("the typed flags survive a save, and old lines stay without them", () => {
  const [a, b] = cleanHoldings([{ name: "A", price_set: true, date_set: false }, { name: "B" }, null]);
  assert.deepEqual([a.price_set, a.date_set], [true, false]);
  assert.ok(!("price_set" in b) && !("date_set" in b));
});

test("imported rows are shape-checked", () => {
  assert.deepEqual(cleanItems([null, 3, { typical: 1 }, { name: "A", typical: "x", sales: 2 }]), [{ name: "A", typical: null, sales: 2 }]);
});

test("a stale tab cannot overwrite, the same tab can save again", () => {
  const stored = { rev: 3, writer: "a", seq: 5 };
  assert.equal(checkSave(stored, { rev: 2, writer: "b", seq: 1 }), "conflict");
  assert.equal(checkSave(stored, { rev: 3, writer: "b", seq: 1 }), "ok");
  assert.equal(checkSave(stored, { rev: 2, writer: "a", seq: 6 }), "ok");
  assert.equal(checkSave(stored, { rev: 3, writer: "a", seq: 4 }), "old");
});

test("writes to one file run one after another, also after a failure", async () => {
  const seen = [];
  const slow = withLock("k", async () => { await new Promise((r) => setTimeout(r, 10)); seen.push(1); throw new Error("x"); });
  const next = withLock("k", () => seen.push(2));
  await assert.rejects(slow);
  await next;
  assert.deepEqual(seen, [1, 2]);
});

test("meso amounts: a comma before K, M or B is a decimal point, nonsense is refused", () => {
  assert.equal(parseMeso("9,5M"), 9_500_000);
  assert.equal(parseMeso("1,200,000"), 1_200_000);
  assert.equal(parseMeso("1,200K"), 1_200_000);
  assert.equal(parseMeso("abc"), null);
  assert.equal(dateForPrice([snap("01", { A: 9_500_000 }), snap("02", { A: 95_000_000 })], "A", "9,5M"), "2026-12-01");
});

test("the hub meso price reads are the money rates", () => {
  const list = mesoRateSnapshots([{ currency: "EUR", per_1k: 0.5, captured_at: at("03") }, { currency: "EUR", per_1k: 1, captured_at: at("01") }, { currency: "XXX", per_1k: 1, captured_at: at("01") }]);
  assert.equal(list.length, 2);
  assert.equal(rateAt(list, "EUR", "2026-12-02").rate, 1000);
  assert.equal(rateAt(list, "EUR", "2026-12-05").rate, 2000);
  assert.equal(rateAt(list, "USD", "2026-12-05"), null);
});

test("the series keeps the last price and rate, the same as asking for each import", () => {
  const snaps = [snap("03", { B: 7 }), snap("01", { A: 10 }, { USD: 100 }), snap("02", { A: 20 }), snap("04", { A: 30 }, { USD: 200 })];
  const holdings = [{ name: "A", qty: 2, buy_price: 5 }, { name: "B", qty: 1, buy_price: 1, bought_at: "2026-12-04" }];
  const s = portfolioSeries(holdings, snaps, "USD");
  assert.deepEqual(s.map((p) => p.value), [20, 40, 40, 67]);
  assert.deepEqual(s.map((p) => p.cost), [10, 10, 10, 11]);
  assert.deepEqual(s.map((p) => p.rate), [100, 100, 100, 200]);
  assert.equal(priceAt(snaps, "A", at("03")), 20);
});

test("a hub history day changes only the price", () => {
  const real = { taken_at: at("01"), items: [{ name: "A", typical: 10, trend_7d: 4, sales: 80 }] };
  const day = { taken_at: at("02"), synthetic: true, items: [{ name: "A", typical: 12 }] };
  const p = latestPrices([real, day]).get("A");
  assert.deepEqual([p.typical, p.trend_7d, p.sales], [12, 4, 80]);
});

test("the money gain percent leaves out lines without a money gain", () => {
  const rows = valueRows([{ name: "A", qty: 1, buy_price: 100, bought_at: "2026-12-01" }, { name: "B", qty: 1, buy_price: 900, bought_at: "2026-12-01" }], catalog, [snap("01", { A: 100 }, { USD: 10 }), snap("02", { A: 200 })], "USD");
  assert.ok(Math.abs(totals(rows).plFxPct - 0.94) < 1e-9, "200 sold leaves 194 on 100 paid");
});

test("merged lines keep both notes", () => {
  const [m] = mergeStacks([{ name: "A", qty: 1, note: "one", order: 0 }, { name: "A", qty: 1, note: "two", order: 1 }]);
  assert.equal(m.note, "one; two");
});
