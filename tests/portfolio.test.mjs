import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readCashCsv, parseNumber } from "../js/csv.js";
import { buildSnapshot, valueRows, totals, byCrate, crateStats, rateAt, portfolioSeries, sortHoldingRows, moveHolding, chanceAtLeast, latestPrices } from "../js/core.js";

// The crate catalog is game data: it lives in the shared data repo (msclassic/data), next to the apps.
const catalogFile = new URL("../../hub/data/cash-portfolio-market/catalog.json", import.meta.url);
const catalog = await readFile(catalogFile, "utf8").then(JSON.parse).catch(() => { console.log("skipped: the wiki repo (apps/hub) is not checked out (git clone --recurse-submodules)"); process.exit(0); });
const csv = await readFile(new URL("./fixture-cash.csv", import.meta.url), "utf8");

// CSV
assert.equal(parseNumber("1.36B536 sales"), 1360000000);
assert.equal(parseNumber("595.6M140 sales"), 595600000);
const { rows } = readCashCsv(csv);
assert.equal(rows.length, 326);
const fondue = rows.find((r) => r.item === "Soft Chocolate Fondue Scepter");
assert.equal(fondue.typical, 9890000);
assert.equal(fondue.change_24h, -5);
assert.equal(fondue.rate, 1.5);
assert.equal(fondue.sales, 140);
const mega = rows.find((r) => r.item === "Megaphone");
assert.equal(mega.nx_price, 350);
assert.equal(mega.rate, null);
assert.equal(mega.trend_note, "volatile");
assert.equal(rows.find((r) => r.item === "Orange Mushroom Hat").on_sale, false);
assert.throws(() => readCashCsv('"Name","Price"\n"a","1"'), /Cash Shop export/);

// Catalog: crates from Nexon, every crate item and icon local
// the eight crates the catalog was built with stay; newer crates from nexon.com are added by the hub (lib/catalog-crates.mjs)
for (const id of ["founders", "aurora", "mfc-launch", "halloween", "mfc-nov4", "mfc-nov18", "black-friday", "mfc-dec2"]) assert.ok(catalog.crates.some((c) => c.id === id), id);
assert.ok(catalog.crates.length >= 8);
const dec2 = catalog.crates.find((c) => c.id === "mfc-dec2");
assert.equal(dec2.items.length, 50);
assert.equal(dec2.items.find((i) => i.name === "Gothic Mini Hat").rate, 2); // Dec 2 rates, not Nov 18's from the same post id
assert.equal(catalog.crates.find((c) => c.id === "black-friday").items.find((i) => i.name === "Dark Musician Scarf").rate, 1);
const nov18 = catalog.crates.find((c) => c.id === "mfc-nov18");
assert.equal(nov18.price_nx, 3500);
assert.equal(nov18.items.find((i) => i.name === "Tania Tailored Jacket").rate, 2);
assert.equal(nov18.items.find((i) => i.name === "Tania Tailored Jacket").rate_source, "nexon");
assert.ok(catalog.items.filter((i) => i.icon).every((i) => i.icon.startsWith("assets/") || i.icon.startsWith("/data/icons/game/")), "icons are local files (the app's own, or the hub's game extract)");
assert.equal(catalog.crates.find((c) => c.id === "aurora").price_unit, "Aurora Stamps");

// Snapshots with money rates
const s1 = buildSnapshot(rows, { takenAt: new Date("2026-11-20T12:00:00Z"), rates: { USD: 10_000_000, EUR: 11_000_000 } });
const later = rows.map((r) => (r.item === "Soft Chocolate Fondue Scepter" ? { ...r, typical: 12_000_000 } : r));
const s2 = buildSnapshot(later, { takenAt: new Date("2026-12-20T12:00:00Z"), rates: { USD: 15_000_000 } });
const snaps = [s1, s2];
assert.equal(rateAt(snaps, "USD", "2026-11-25").rate, 10_000_000);
assert.equal(rateAt(snaps, "USD", "2026-10-01").rate, 10_000_000, "before the first rate: the first rate");
assert.equal(rateAt(snaps, "EUR", "2026-12-25").rate, 11_000_000, "EUR kept from the older import");
assert.equal(latestPrices(snaps).get("Soft Chocolate Fondue Scepter").typical, 12_000_000);

// Holdings: meso gain, but meso lost value against the dollar
const holdings = [
  { id: "a", name: "Soft Chocolate Fondue Scepter", qty: 2, buy_price: 9_000_000, bought_at: "2026-11-20", crate: null, order: 0 },
  { id: "b", name: "Megaphone", qty: 10, buy_price: 20_000, bought_at: "2026-11-20", crate: null, order: 1 },
];
const vr = valueRows(holdings, catalog, snaps, "USD");
const a = vr[0];
assert.equal(a.value, 24_000_000);
assert.equal(a.cost, 18_000_000);
assert.equal(a.pl, 5_280_000, "a sale leaves 97% of 24M, less the 18M paid");
assert.ok(Math.abs(a.costFx - 1.8) < 1e-9, "18M meso at 10M/$ = $1.80");
assert.ok(Math.abs(a.valueFx - 1.6) < 1e-9, "24M meso at 15M/$ = $1.60");
assert.ok(a.plFx < 0, "a meso gain can be a real-money loss");
assert.ok(Math.abs(a.inflation - 0.5) < 1e-9);
assert.ok(a.crate, "the scepter's crate is found from the catalog");
const t = totals(vr);
assert.equal(t.value, 24_000_000 + 155_000);
assert.equal(byCrate(vr).length, 2);

// Sorting and drag order
assert.equal(sortHoldingRows(vr, "value", -1)[0].h.id, "a");
assert.equal(sortHoldingRows(vr, "name", 1)[0].h.id, "b");
assert.deepEqual(moveHolding(["a", "b", "c"], "c", "a"), ["c", "a", "b"]);
assert.deepEqual(moveHolding(["a", "b", "c"], "a", null), ["b", "c", "a"]);

// Crates: expected worth from rates × prices
const st = crateStats(catalog, [s1], holdings);
const n18 = st.find((x) => x.crate.id === "mfc-nov18");
assert.ok(n18.ev > 0 && n18.coverage > 0.5);
assert.ok(Math.abs(n18.perNx - n18.ev / 3500) < 1e-9);
assert.ok(chanceAtLeast(n18, 0) <= 1);

// History of the portfolio
const series = portfolioSeries(holdings, snaps, "USD");
assert.equal(series.length, 2);
assert.equal(series[1].value, 24_155_000);

// stacking: same item, price, date and crate add up; another price stays apart
const { mergeStacks, performance, crateStart, boughtDate } = await import("../js/core.js");
const stacked = mergeStacks([
  { id: "a", name: "X", qty: 1, buy_price: 100, bought_at: "2026-11-01", crate: null, order: 0 },
  { id: "b", name: "X", qty: 2, buy_price: 100, bought_at: "2026-11-01", crate: null, order: 1 },
  { id: "c", name: "X", qty: 1, buy_price: 120, bought_at: "2026-11-01", crate: null, order: 2 },
]);
assert.equal(stacked.length, 2);
assert.equal(stacked[0].id, "a");
assert.equal(stacked[0].qty, 3);

// release dates
assert.equal(crateStart({ window: "Wednesday, November 18 (End of Maintenance) - Wednesday, December 2 7:59 AM" }), "2026-11-18");
assert.equal(boughtDate({ bought_at: "release" }, { window: "Tuesday, October 6, 2026 (End) - x" }), "2026-10-06");

// performance: total vs paid, and a period against an older import
const ps = [
  { taken_at: "2026-11-01T00:00:00.000Z", rates: {}, items: [{ name: "X", typical: 100 }] },
  { taken_at: "2026-11-09T00:00:00.000Z", rates: {}, items: [{ name: "X", typical: 150 }] },
];
const hx = [{ name: "X", qty: 2, buy_price: 50 }];
assert.deepEqual(performance(hx, ps, "total"), { value: 300, change: 191, pct: 1.91 });
assert.deepEqual(performance(hx, ps, "week"), { value: 300, change: 100, pct: 0.5 });
assert.equal(performance(hx, ps, "day").change, 100);

console.log("tests passed");
