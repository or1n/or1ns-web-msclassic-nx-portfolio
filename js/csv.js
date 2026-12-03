// Reads meso.watch's Cash Shop export:
//   "Item","Item image url","Typical","24h","Source","Source image url","Trend (7d)","Sales","Volume"
// - Item ends in the category ("…Cash Shop"), which is dropped.
// - Source is a crate rate ("1.5%", with the crate's icon in Source image url), an NX shop price
//   ("350 NX350 NX") or "Not on sale nowNot on sale".
// - Volume is the meso traded with the sales count glued on ("595.6M140 sales").
// Pure: runs in the page, the build script and tests.
import { parseCsv, parseNumber } from "../../../../shared/js/csv.mjs";
export { parseCsv, parseNumber };

const CATEGORY = /\s*Cash Shop$/;
const nxOf = (s) => {
  const m = String(s).match(/^([\d,]+)\s*NX/);
  return m ? Number(m[1].replace(/,/g, "")) : null;
};

/**
 * -> { source: "meso.watch", rows: [{ item, icon_url, typical, change_24h, rate, crate_icon_url, nx_price, on_sale,
 *       trend_7d, trend_note, sales, volume }] }
 */
export function readCashCsv(text) {
  const { headers, rows } = parseCsv(text);
  if (!headers.includes("Typical") || !headers.includes("Source")) {
    throw new Error("This CSV is not a meso.watch Cash Shop export (it needs the Typical and Source columns).");
  }
  const out = rows.map((r) => {
    const src = (r.Source || "").trim();
    const isRate = /^\d+(\.\d+)?%$/.test(src);
    const trend = r["Trend (7d)"] || "";
    return {
      item: (r.Item || "").replace(CATEGORY, "").trim(),
      icon_url: r["Item image url"] || null,
      typical: parseNumber(r.Typical),
      change_24h: parseNumber(r["24h"]),
      rate: isRate ? parseNumber(src) : null,
      crate_icon_url: isRate ? r["Source image url"] || null : null,
      nx_price: nxOf(src),
      on_sale: /not on sale/i.test(src) ? false : isRate || nxOf(src) != null ? true : null,
      trend_7d: parseNumber(trend),
      trend_note: trend.replace(/^[+−–-]?[\d.,]+%/, "").trim() || null,
      sales: parseNumber(r.Sales),
      volume: parseNumber(r.Volume),
    };
  }).filter((r) => r.item);
  return { source: "meso.watch", rows: out };
}
