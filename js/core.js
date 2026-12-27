import { scrapDye } from "./outfit.js";
// Portfolio maths. Pure: no DOM, no Node built-ins (page, server and tests share it).
//
// Data shapes
//   catalog   data/catalog.json: { crates: [{ id, name, label, price_nx, price_unit, items: [{ name, rate, rate_source }] }],
//                                  items: [{ name, code, icon, crates: [id], nx_price, on_sale }] }
//   snapshot  one CSV import: { taken_at, source, rates: { USD, EUR } (meso for 1 unit, optional), items: [{ name, typical, … }] }
//   holding   { id, name, qty, buy_price (meso each), bought_at (YYYY-MM-DD), crate (id or null), note, order }
//
// Money in real currency: each import may carry "meso per 1 USD" and "meso per 1 EUR". A holding's cost is turned
// into money with the rate at its purchase date, its value with the newest rate, so the real-money result shows
// whether meso inflation ate a meso gain.

export const CURRENCIES = { USD: "$", EUR: "€" };
// every sale on the market pays the market tax: gains are always counted on what a sale leaves
import { afterTax as netSale } from "../../../../shared/js/market-tax.mjs";
export { netSale };

/** The fields of a newly added line that depend on what was typed: a price paid is never filled in for you. */
/** @template {{ paid?: number | null }} T @param {T} fields @returns {Omit<T, "paid"> & { buy_price: number | null, price_set: boolean }} */
export function addedLine({ paid = null, ...line }) { return { ...line, buy_price: paid, price_set: paid != null }; }

/** How meso per unit of money changed since the oldest purchase with a rate: the change and the date come from that one row. */
export function mesoVsMoney(rows) {
  const first = rows.filter((r) => r.buyRate && r.inflation != null).sort((a, b) => a.boughtOn.localeCompare(b.boughtOn))[0];
  return first ? { inflation: first.inflation, since: first.boughtOn } : null;
}

const byTime = (snapshots) => [...snapshots].sort((a, b) => a.taken_at.localeCompare(b.taken_at));
const ITEMS = new WeakMap();   // snapshot -> name -> its first row
function itemOf(s, name) {
  let m = ITEMS.get(s);
  if (!m) { m = new Map(); for (const it of s.items) if (!m.has(it.name)) m.set(it.name, it); ITEMS.set(s, m); }
  return m.get(name);
}

/** "9.5M", "9,5M", "250k", "1,200,000" -> meso; "" or anything else -> null */
export function parseMeso(raw) {
  const s = String(raw ?? "").trim().replace(/\s*meso$/i, "").replace(/^(\d+),(\d{1,2})(?=\s*[kmb]$)/i, "$1.$2").replace(/,/g, "");
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([kmb])?$/i);
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || "").toLowerCase()] || 1));
}

/** The hub's meso price reads ({ currency, per_1k, captured_at }) as price-less imports that carry only the money rate. */
export function mesoRateSnapshots(history) {
  return byTime((history || []).filter((r) => CURRENCIES[r?.currency] && Number(r.per_1k) > 0 && typeof r.captured_at === "string")
    .map((r) => ({ taken_at: r.captured_at, source: "meso-price", synthetic: true, items: [], rates: { [r.currency]: 1000 / Number(r.per_1k) } })));
}

/** Newest price per item over all imports (an item missing from one import keeps its last price). */
const PRICE_MEMO = new WeakMap();   // snapshots array -> { len, map }: the scan over every snapshot runs once per list, not once per redraw
export function latestPrices(snapshots) {
  const hit = PRICE_MEMO.get(snapshots);
  if (hit && hit.len === snapshots.length) return hit.map;
  const map = new Map();
  for (const s of byTime(snapshots)) {
    // a day of the hub's history carries only a price: the other figures of the newest full read stay
    for (const it of s.items) if (it.typical != null) map.set(it.name, { ...(s.synthetic ? map.get(it.name) : null), ...it, taken_at: s.taken_at });
  }
  PRICE_MEMO.set(snapshots, { len: snapshots.length, map });
  return map;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** First day of a crate's sale window ("Tuesday, October 6, 2026 (…) - …") as YYYY-MM-DD; year 2026 when the post leaves it out. */
export function crateStart(crate) {
  if (crate?.start_iso) return crate.start_iso;                       // the hub knows the real day (from nexon.com)
  const m = String(crate?.window || "").match(/([A-Z][a-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?/);
  const mo = m && MONTHS[m[1].slice(0, 3).toLowerCase()];
  if (!mo) return null;
  return `${m[3] || "2026"}-${String(mo).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}
/** The date a holding was bought: its own date, or its crate's release when you chose "release". */
export function boughtDate(h, crate) {
  if (h.bought_at === "release") return crateStart(crate);
  return /^\d{4}-\d{2}-\d{2}$/.test(h.bought_at || "") ? h.bought_at : null;
}

/** One item's price over your imports, oldest first: [{ t, price, sales }] (imports without a price are skipped). */
export function itemSeries(snapshots, name) {
  return [...snapshots].sort((a, b) => a.taken_at.localeCompare(b.taken_at)).flatMap((s) => {
    const it = s.items.find((i) => i.name === name);
    return it?.typical != null ? [{ t: s.taken_at, price: it.typical, sales: it.sales ?? null }] : [];
  });
}

/** Price of one item at a moment: the newest import at or before `iso` that priced it. */
export function priceAt(snapshots, name, iso) {
  let best = null;
  for (const s of snapshots) {
    if (s.taken_at > iso) continue;
    const it = itemOf(s, name);
    if (it?.typical != null && (!best || s.taken_at > best.t)) best = { t: s.taken_at, price: it.typical };
  }
  return best?.price ?? null;
}

const RATE_MEMO = new WeakMap();   // snapshots array -> { len, by currency }
function ratesOf(snapshots, currency) {
  let hit = RATE_MEMO.get(snapshots);
  if (!hit || hit.len !== snapshots.length) RATE_MEMO.set(snapshots, (hit = { len: snapshots.length, by: {} }));
  return (hit.by[currency] ??= byTime(snapshots.filter((s) => s.rates?.[currency] > 0)));
}

/**
 * Meso per 1 unit of currency at a date: the newest import with that rate at or before the date,
 * else the first one after it (a purchase from before your first rate uses your first rate). null when none.
 */
export function rateAt(snapshots, currency, iso) {
  const withRate = ratesOf(snapshots, currency);
  if (!withRate.length) return null;
  const end = iso.length <= 10 ? `${iso}T23:59:59.999Z` : iso;
  let lo = 0, hi = withRate.length;   // the first one later than the date
  while (lo < hi) { const mid = (lo + hi) >> 1; if (withRate[mid].taken_at <= end) lo = mid + 1; else hi = mid; }
  const before = withRate[lo - 1];
  return { rate: (before || withRate[0]).rates[currency], taken_at: (before || withRate[0]).taken_at, exact: !!before };
}

export const newestRate = (snapshots, currency) => rateAt(snapshots, currency, "9999-12-31");

/** Crates an item comes from, as catalog objects. */
export function cratesOf(catalog, name) {
  return catalog.crates.filter((c) => c.items.some((i) => i.name === name));
}

export function crateLabel(c) {
  return c ? `${c.name}${c.label ? ` (${c.label})` : ""}` : "Cash Shop";
}

/** One row per holding with today's worth, in meso and in the chosen currency. */
export function valueRows(holdings, catalog, snapshots, currency = "USD") {
  const scrap = scrapDye(catalog, snapshots);
  const prices = latestPrices(snapshots);
  const now = newestRate(snapshots, currency);
  const items = new Map(catalog.items.map((i) => [i.name, i]));
  return holdings.map((h) => {
    const item = items.get(h.name) || { name: h.name, icon: null, crates: [] };
    const crate = catalog.crates.find((c) => c.id === h.crate) || cratesOf(catalog, h.name)[0] || null;
    const p = prices.get(h.name);
    const price = p?.typical ?? null;
    const qty = Number(h.qty) || 0;
    const dyeCost = (Number(h.dyes) || 0) * (scrap?.each ?? 0);
    const cost = h.buy_price != null && h.buy_price !== "" ? Number(h.buy_price) * qty + dyeCost : null;
    const value = price != null ? price * qty : null;
    const pl = value != null && cost != null ? netSale(value) - cost : null;
    const boughtOn = boughtDate(h, crate);
    const buy = boughtOn ? rateAt(snapshots, currency, boughtOn) : null;
    const costFx = cost != null && buy ? cost / buy.rate : null;
    const valueFx = value != null && now ? value / now.rate : null;
    const netFx = valueFx != null ? netSale(valueFx) : null;
    return {
      h, item, crate, qty, dyeCost, price, priced_at: p?.taken_at ?? null, change_24h: p?.change_24h ?? null, trend_7d: p?.trend_7d ?? null,
      cost, value, pl, plPct: pl != null && cost ? pl / cost : null,
      costFx, valueFx, plFx: costFx != null && netFx != null ? netFx - costFx : null,
      boughtOn,
      // how much more meso one unit of money buys now than when you bought: > 0 means meso lost value
      inflation: buy && now ? now.rate / buy.rate - 1 : null,
      buyRate: buy, nowRate: now,
    };
  });
}

/** Sum of a list of rows (null when nothing in it is known). */
export function totals(rows) {
  const sum = (k) => (rows.some((r) => r[k] != null) ? rows.reduce((s, r) => s + (r[k] ?? 0), 0) : null);
  const t = { count: rows.length, qty: rows.reduce((s, r) => s + r.qty, 0), cost: sum("cost"), value: sum("value"), pl: sum("pl"), costFx: sum("costFx"), valueFx: sum("valueFx"), plFx: sum("plFx") };
  // the money P/L percentage only against what was paid for the lines that have a money P/L
  const fx = rows.filter((r) => r.plFx != null), paidFx = fx.reduce((sum2, r) => sum2 + r.costFx, 0);
  t.plFxPct = paidFx ? fx.reduce((sum2, r) => sum2 + r.plFx, 0) / paidFx : null;
  // the P/L percentage only over rows that have both a cost and a value
  const both = rows.filter((r) => r.cost != null && r.value != null);
  const c = both.reduce((s, r) => s + r.cost, 0);
  t.plPct = c ? both.reduce((s, r) => s + r.pl, 0) / c : null;
  t.unpriced = rows.filter((r) => r.price == null).length;
  return t;
}

/** Rows grouped by crate, biggest worth first: [{ key, crate, rows, totals }]. */
export function byCrate(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = r.crate?.id || "shop";
    if (!groups.has(key)) groups.set(key, { key, crate: r.crate, rows: [] });
    groups.get(key).rows.push(r);
  }
  return [...groups.values()].map((g) => ({ ...g, totals: totals(g.rows) })).sort((a, b) => (crateStart(b.crate) || "").localeCompare(crateStart(a.crate) || "") || (b.totals.value ?? -1) - (a.totals.value ?? -1));   // newest crate first (by release date), crates without a date last
}
/** A release date for display: "Oct 6 '26". */
export function releaseLabel(crate) {
  const d = crateStart(crate); if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  return `${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][m - 1]} ${day} '${String(y).slice(2)}`;
}

/**
 * What one crate is worth on the market now:
 *   ev       expected meso from opening one (rate × price over the priced items)
 *   coverage share of the drop chance that has a price (ev only counts what is priced)
 *   perNx    meso per NX spent (ev / NX price), comparable across crates
 */
export function crateStats(catalog, snapshots, holdings = []) {
  const prices = latestPrices(snapshots);
  return catalog.crates.map((c) => {
    const items = c.items.map((i) => {
      const p = prices.get(i.name);
      return { ...i, price: p?.typical ?? null, sales: p?.sales ?? null, owned: holdings.filter((h) => h.name === i.name).reduce((s, h) => s + (Number(h.qty) || 0), 0) };
    });
    const priced = items.filter((i) => i.price != null && i.rate != null);
    const ev = priced.length ? netSale(priced.reduce((s, i) => s + (i.rate / 100) * i.price, 0)) : null;
    const coverage = priced.reduce((s, i) => s + i.rate, 0) / 100;
    const sorted = [...priced].sort((a, b) => b.price - a.price);
    const nx = c.price_unit === "NX" ? c.price_nx : null;
    // chance of getting an item worth more than the crate's cost in meso is shown by the app when a rate is known
    return {
      crate: c, items, ev, coverage, perNx: ev != null && nx ? ev / nx : null,
      top: sorted[0] || null, bottom: sorted[sorted.length - 1] || null,
      median: sorted.length ? sorted[Math.floor(sorted.length / 2)].price : null,
      totalListed: items.reduce((s, i) => s + (i.price ?? 0), 0),
      owned: items.reduce((s, i) => s + i.owned, 0),
      ownedValue: items.reduce((s, i) => s + (i.price ?? 0) * i.owned, 0),
    };
  });
}

/** Chance (0–1) that one crate gives an item worth at least `meso`. */
export function chanceAtLeast(stats, meso) {
  return stats.items.filter((i) => i.price != null && i.rate != null && i.price >= meso).reduce((s, i) => s + i.rate, 0) / 100;
}

/**
 * Portfolio over time: at every import, the worth of what you held then (holdings bought later are left out).
 * One pass over the imports in time order, keeping the last price of each held item and the last money rate.
 * -> [{ t, value, cost, valueFx, rate }]
 */
export function portfolioSeries(holdings, snapshots, currency = "USD", { index = null, boughtOn = (h) => (/^\d{4}-\d{2}-\d{2}$/.test(h.bought_at || "") ? h.bought_at : null) } = {}) {
  const list = byTime(snapshots);
  const names = new Set(holdings.map((h) => h.name)), prices = new Map(), out = [];
  let rate = ratesOf(snapshots, currency)[0]?.rates[currency] ?? null;   // before your first rate: the first rate
  for (let i = 0, j = 0; i < list.length; i = j) {
    const t = list[i].taken_at, seen = new Set();
    for (; j < list.length && list[j].taken_at === t; j++) {
      for (const n of names) { const p = itemOf(list[j], n)?.typical; if (p != null && !seen.has(n)) { seen.add(n); prices.set(n, p); } }
      if (list[j].rates?.[currency] > 0) rate = list[j].rates[currency];
    }
    let value = 0, cost = 0, adj = 0, any = false;
    for (const h of holdings) {
      if (h.bought_at && h.bought_at !== "release" && h.bought_at > t.slice(0, 10)) continue;
      const p = prices.get(h.name);
      if (p == null) continue;
      any = true;
      value += p * (Number(h.qty) || 0);
      const paid = (Number(h.buy_price) || 0) * (Number(h.qty) || 0);
      cost += paid;
      if (index) {   // what was paid, grown by the market's inflation since that purchase's own day (unknown day: the first point)
        const d = boughtOn(h), from = index(d ? Date.parse(d + "T12:00:00Z") : Date.parse(list[0].taken_at)), to = index(Date.parse(t));
        adj += from && to ? paid * to / from : paid;
      }
    }
    if (any) for (let k = i; k < j; k++) out.push({ t: Date.parse(t), value, cost, valueFx: rate ? value / rate : null, rate, ...(index ? { adj } : {}) });
  }
  return out;
}

/** Holdings sorted by one column; "order" is your own drag-and-drop order. */
export function sortHoldingRows(rows, key = "order", dir = 1) {
  const get = {
    order: (r) => r.h.order ?? 0, name: (r) => r.item.name.toLowerCase(), crate: (r) => crateLabel(r.crate).toLowerCase(),
    qty: (r) => r.qty, price: (r) => r.price, value: (r) => r.value, cost: (r) => (r.h.buy_price == null ? null : Number(r.h.buy_price)), costTotal: (r) => r.cost, pl: (r) => r.pl,
    plPct: (r) => r.plPct, valueFx: (r) => r.valueFx, plFx: (r) => r.plFx, bought: (r) => r.h.bought_at || "",
    worn: (r) => r.insight?.worn ?? null, advice: (r) => r.insight?.score ?? null, fc: (r) => r.forecast?.gain30Pct ?? null,
  }[key] || ((r) => r.h.order ?? 0);
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;                                // unknown values last, whichever way
    if (y == null) return -1;
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  });
}

/**
 * Stack holdings of the same item bought for the same price on the same date (and from the same crate) into one
 * line with the amounts added up. Lines with another price or date stay apart. Keeps the first line's id, note and place.
 */
export function mergeStacks(holdings) {
  const key = (h) => [h.name, h.buy_price ?? "", h.bought_at ?? "", h.crate ?? "", h.dyes ? "dyed" : ""].join("\u0001");
  const seen = new Map();
  const out = [];
  for (const h of [...holdings].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    const k = key(h);
    const first = seen.get(k);
    if (first) {
      first.qty = (Number(first.qty) || 0) + (Number(h.qty) || 0);
      if (h.dyes) first.dyes = (first.dyes || 0) + h.dyes;
      if (h.note && !String(first.note || "").split("; ").includes(h.note)) first.note = first.note ? `${first.note}; ${h.note}`.slice(0, 500) : h.note;
    } else {
      const copy = { ...h };
      seen.set(k, copy);
      out.push(copy);
    }
  }
  return out;
}
/**
 * How one portfolio did: its worth now and its change.
 *   period "total": against what was paid (gain in meso and %).
 *   "day" | "week" | "month": the market change of what you hold, from the import nearest that long ago to now.
 * -> { value, change, pct } (null parts when unknown)
 */
export const PERIOD_DAYS = { day: 1, week: 7, month: 30 };
export function performance(holdings, snapshots, period = "total") {
  const list = [...snapshots].sort((a, b) => a.taken_at.localeCompare(b.taken_at));
  if (!list.length) return { value: null, change: null, pct: null };
  const lastAt = list[list.length - 1].taken_at;
  let value = 0, base = 0, any = false, anyBase = false, matched = 0, matchedPaid = 0;
  if (period === "total") {
    for (const h of holdings) {
      const p = priceAt(list, h.name, lastAt);
      if (p == null) continue;
      any = true;
      value += p * (Number(h.qty) || 0);
      if (h.buy_price != null) { anyBase = true; base += Number(h.buy_price) * (Number(h.qty) || 0); matchedPaid += netSale(p * (Number(h.qty) || 0)); }
    }
  } else {
    const then = new Date(Date.parse(lastAt) - PERIOD_DAYS[period] * 864e5).toISOString();
    // the import at or before that moment; without one there is nothing to compare with
    const at = [...list].reverse().find((s) => s.taken_at <= then)?.taken_at;
    for (const h of holdings) {
      const p = priceAt(list, h.name, lastAt);
      if (p == null) continue;
      any = true;
      value += p * (Number(h.qty) || 0);
      const q = at ? priceAt(list, h.name, at) : null;
      if (q != null) { anyBase = true; base += q * (Number(h.qty) || 0); matched += p * (Number(h.qty) || 0); }
    }
  }
  if (!any) return { value: null, change: null, pct: null };
  // compare like with like: only items that had a price at both ends (total: only lines with a price paid)
  const change = anyBase ? (period === "total" ? matchedPaid : matched) - base : null;
  return { value, change, pct: anyBase && base ? change / base : null };
}
/** Move one holding to another place in your own order; returns the new order (ids). */
export function moveHolding(ids, id, beforeId) {
  const out = ids.filter((x) => x !== id);
  const at = beforeId ? out.indexOf(beforeId) : -1;
  out.splice(at < 0 ? out.length : at, 0, id);
  return out;
}
/** Snapshot from parsed CSV rows. */
export function buildSnapshot(rows, { takenAt = new Date(), rates = {} } = {}) {
  const clean = {};
  for (const k of Object.keys(CURRENCIES)) if (Number(rates[k]) > 0) clean[k] = Number(rates[k]);
  return {
    taken_at: takenAt.toISOString(), source: "meso.watch", rates: clean,
    items: rows.map((r) => ({
      name: r.item, typical: r.typical, change_24h: r.change_24h, trend_7d: r.trend_7d, sales: r.sales, volume: r.volume,
      rate: r.rate, nx_price: r.nx_price, on_sale: r.on_sale,
    })),
  };
}
/**
 * Every purchase on its own line, with what it did over time: paid, worth now, gain, and the market change of that
 * item over the last day / week / month (from your imports). Newest purchase first.
 * -> [{ id, name, qty, bought, paid, now, pl, pct, day, week, month, days }]
 */
/** @param {any[]} holdings @param {any} snapshots @param {(h: any) => any} [catalogCrate] */
export function purchaseHistory(holdings, snapshots, catalogCrate = () => null) {
  const list = [...snapshots].sort((a, b) => a.taken_at.localeCompare(b.taken_at));
  const lastAt = list.length ? list[list.length - 1].taken_at : null;
  const change = (name, days) => {
    if (!lastAt) return null;
    const then = new Date(Date.parse(lastAt) - days * 864e5).toISOString();
    const a = priceAt(list, name, then), b = priceAt(list, name, lastAt);
    return a != null && b != null && a ? (b - a) / a : null;
  };
  return holdings.map((h) => {
    const qty = Number(h.qty) || 0;
    const bought = boughtDate(h, catalogCrate(h));
    const now = lastAt ? priceAt(list, h.name, lastAt) : null;
    const paid = h.buy_price != null ? Number(h.buy_price) * qty : null;
    const pl = now != null && paid != null ? netSale(now * qty) - paid : null;
    return { id: h.id, name: h.name, qty, bought, paid, now: now != null ? now * qty : null, pl, pct: pl != null && paid ? pl / paid : null,
      day: change(h.name, 1), week: change(h.name, 7), month: change(h.name, 30), days: bought ? Math.floor((Date.now() - Date.parse(bought)) / 864e5) : null };
  }).sort((a, b) => (b.bought || "").localeCompare(a.bought || ""));
}
/** The market price of an item on a day (the latest typical price on or before it; else the first one after). */
export function priceOn(snapshots, name, date) {
  let before = null, after = null;
  for (const s of snapshots) { const it = s.items.find((x) => x.name === name); if (it?.typical == null) continue; const d = s.taken_at.slice(0, 10); if (d <= date) before = it.typical; else if (after == null) after = it.typical; }
  return before ?? after;
}
/** The day the market price was closest to what was paid (the latest such day when several are equally close). */
export function dateForPrice(snapshots, name, price) {
  const p = typeof price === "number" ? price : parseMeso(price);
  if (!(p > 0)) return null; let best = null;
  for (const s of snapshots) { const it = s.items.find((x) => x.name === name); if (it?.typical == null) continue; const d = Math.abs(Math.log(it.typical / p)); if (!best || d <= best.d) best = { d, day: s.taken_at.slice(0, 10) }; }
  return best?.day ?? null;
}
