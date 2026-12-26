// Input cleaning and write ordering for server.mjs. No files and no data paths here, so tests can load it safely.
export const num = (v, { min = 0, max = 1e15 } = {}) => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
export const str = (v, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

export function cleanHolding(h, i) {
  return {
    id: str(h.id, 40) || `h${Date.now().toString(36)}${i}`,
    name: str(h.name),
    qty: num(h.qty, { min: 0, max: 1e7 }) ?? 1,
    buy_price: num(h.buy_price),
    bought_at: h.bought_at === "release" || DATE.test(h.bought_at) ? h.bought_at : null,
    crate: str(h.crate, 40) || null,
    note: str(h.note, 500),
    order: num(h.order, { min: 0, max: 1e7 }) ?? i,
    // how often it was dyed; only on dyed lines
    ...(num(h.dyes, { min: 1, max: 99 }) ? { dyes: Math.round(Number(h.dyes)) } : {}),
    // whether the price and the date were typed by the owner; left out on old lines so the page can tell
    ...(typeof h.price_set === "boolean" ? { price_set: h.price_set } : {}),
    ...(typeof h.date_set === "boolean" ? { date_set: h.date_set } : {}),
  };
}
export const cleanHoldings = (list) => list.slice(0, 5000).filter(isObject).map(cleanHolding).filter((h) => h.name);

/** Equipped items (never tradeable again): "fit" is worn now, "closet" was worn before. */
export function cleanEquipped(list) {
  return list.slice(0, 2000).filter(isObject).map((e, i) => ({
    id: str(e.id, 40) || `e${Date.now().toString(36)}${i}`,
    name: str(e.name),
    slot: e.slot === "fit" ? "fit" : "closet",
    qty: Math.round(num(e.qty, { min: 1, max: 1e4 }) ?? 1),
    dyes: Math.round(num(e.dyes, { min: 0, max: 99 }) ?? 0),
    buy_price: num(e.buy_price),
    note: str(e.note, 500),
  })).filter((e) => e.name);
}

const NUMBERS = ["typical", "change_24h", "trend_7d", "sales", "volume", "rate", "nx_price"];
/** Imported price rows: objects with a name; a number field that is not a finite number becomes null. */
export function cleanItems(list) {
  return list.slice(0, 5000).filter((it) => isObject(it) && typeof it.name === "string" && it.name).map((it) => {
    const out = { ...it, name: str(it.name) };
    for (const k of NUMBERS) if (out[k] != null && !Number.isFinite(out[k])) out[k] = null;
    return out;
  });
}

/**
 * May this portfolio save replace the stored one? "ok" | "old" (a save of the same tab that a later one already replaced) |
 * "conflict" (another tab or window saved since this one loaded).
 */
export function checkSave(stored, { rev, writer, seq }) {
  if (writer && stored.writer === writer) return seq > (stored.seq || 0) ? "ok" : "old";
  return rev === undefined || rev === (stored.rev || 0) ? "ok" : "conflict";
}

const locks = new Map();
/** One read-modify-write at a time per key. */
export function withLock(key, fn) {
  const run = (locks.get(key) || Promise.resolve()).then(() => fn());
  locks.set(key, run.catch(() => {}));
  return run;
}
