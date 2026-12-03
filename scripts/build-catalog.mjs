// Builds data/catalog.json: every Cash Shop item meso.watch lists, the crates they come from (with Nexon's
// official rates where Nexon still publishes them), and local copies of every icon, so the app never depends on
// someone else's image links.
//
// Sources (saved under data/raw/ so the build is repeatable):
//   data/raw/nexon/<id>.json    Nexon CMS posts: Cash Shop updates (crate dates, prices, item lists) and rate posts
//   data/raw/meso-watch-*.csv   meso.watch Cash Shop export (item icons, NX price, which crate and its rate)
//
// Run:   node scripts/build-catalog.mjs            (add --refetch to download the Nexon posts again)
import { readFile, writeFile, readdir, mkdir, access } from "node:fs/promises";
import { join, resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { progress, logPath } from "../../../../shared/node/progress.mjs";
import { readCashCsv } from "../js/csv.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const RAW = join(ROOT, "data", "raw");
const NEXON = join(RAW, "nexon");
const ICONS = join(ROOT, "assets", "icons");
const CRATE_ICONS = join(ROOT, "assets", "crates");
const UA = { "User-Agent": "Mozilla/5.0 (cash-portfolio catalog build)" };
const POST = (id) => `https://www.nexon.com/maplestory/news/sale/${id}`;
const GENERAL = (id) => `https://www.nexon.com/maplestory/general-post/${id}`;

// Which post describes each crate. "section" is the post's heading for that crate.
// rates: Nexon's rate post. Nexon reuses one rate post (46331) for the current Mystery Fashion Crate, so the
// rates of older editions are no longer published; those keep meso.watch's rate, marked as such.
const CRATES = [
  { id: "founders", name: "Founder's Mystery Fashion Crate", post: 45819, section: "Founder's Mystery Fashion Crate", rates: 45538, csvIcon: "founders-crate" },
  { id: "aurora", name: "Aurora Mystery Fashion Crate", post: 45819, section: "Aurora Mystery Fashion Crate", rates: 45659, csvIcon: "cash-05222100" },
  { id: "mfc-launch", name: "Mystery Fashion Crate", label: "Grand Launch, Oct 21", post: 46362, section: "Mystery Fashion Crate", rates: null, csvIcon: "cash-05222000" },
  { id: "halloween", name: "Halloween Mystery Fashion Crate", post: 46602, section: "Halloween Mystery Fashion Crate", rates: 46524, csvIcon: "cash-05222000" },
  { id: "mfc-nov4", name: "Mystery Fashion Crate", label: "Nov 4", post: 47031, section: "Mystery Fashion Crate Update", rates: null, csvIcon: "cash-05222000" },
  { id: "mfc-nov18", name: "Mystery Fashion Crate", label: "Nov 18", post: 47857, section: "Mystery Fashion Crate Update", rates: 46331, csvIcon: "cash-05222000" },
  { id: "black-friday", name: "Black Friday Mystery Fashion Crate", post: 48409, section: "Black Friday Mystery Fashion Crate", rates: 48411, csvIcon: "cash-05222000" },
  // 46331 again, as it read from Dec 2 (its Nov 18 copy stays in 46331.json)
  { id: "mfc-dec2", name: "Mystery Fashion Crate", label: "Dec 2", post: 48936, section: "Mystery Fashion Crate Update", rates: 46331, ratesCache: "46331-2026-12-02", csvIcon: "cash-05222000" },
];

// Crate items meso.watch has no listing for yet: item id on maplestory.io (GMS v250), whose icon API is the fallback.
const MSIO = (id) => `https://maplestory.io/api/GMS/250/item/${id}/icon`;
const ICON_IDS = {
  "Angora Mustang": 1041134, "Frog Claw": 1702085, "Navy Blue Au Luxe": 1051148,
  "Pink Angel Syringe": 1702328, "Sky Blue Padded Coat": 1052143, "Snowboard Boots": 1072252,
};

const text = (h) => h.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/&#39;|&rsquo;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
export const norm = (s) => String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
const nx = (s) => (s ? Number(s.replace(/[^0-9]/g, "")) || null : null);

async function post(id, kind, cache = id) {
  const file = join(NEXON, `${cache}.json`);
  if (!process.argv.includes("--refetch")) {
    try { return JSON.parse(await readFile(file, "utf8")); } catch { /* fetch below */ }
  }
  const url = `https://g.nexonstatic.com/maplestory/cms/v1/${kind === "rates" ? "general-posts" : "news"}/${id}`;
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const p = await r.json();
  await writeFile(file, JSON.stringify(p, null, 2));
  return p;
}

/** The part of a post under one heading (first match), up to the next heading of the same level. */
function section(body, title) {
  const re = /<h1[^>]*>([\s\S]*?)<\/h1>/gi;
  const heads = [...body.matchAll(re)].map((m) => ({ t: text(m[1]), at: m.index, end: m.index + m[0].length }));
  const i = heads.findIndex((h) => norm(h.t) === norm(title));
  if (i < 0) return null;
  return body.slice(heads[i].end, heads[i + 1]?.at ?? body.length);
}

/** Crate facts from its section in a Cash Shop post: sale window, prices, icon, and the item names in the captions. */
function saleFacts(html) {
  // innermost list items only (the crate's name is an outer item holding its price list)
  const lis = [...html.matchAll(/<li[^>]*>((?:(?!<li)[\s\S])*?)<\/li>/gi)].map((m) => text(m[1]));
  const when = lis.find((l) => /^UTC:/i.test(l)) || null;
  const p1 = lis.find((l) => /^Price \(1\)/i.test(l));
  const p11 = lis.find((l) => /^Price \(1[01]\)/i.test(l));
  const unit = p1 && /stamp/i.test(p1) ? "Aurora Stamps" : "NX";
  const dur = lis.find((l) => /^Duration/i.test(l));
  const img = html.match(/<img[^>]+src="([^"]+crate[^"]*)"/i)?.[1] || null;
  const names = [];
  for (const m of html.matchAll(/<em>([\s\S]*?)<\/em>/gi)) {
    const sentence = text(m[1]).split(/\.\s+(?=[A-Z])/)[0].replace(/\.$/, "");
    for (const n of sentence.split(/,\s*(?:and\s+)?|\s+and\s+/)) if (n.trim()) names.push(n.trim());
  }
  return {
    window: when ? when.replace(/^UTC:\s*/i, "") : null,
    price_unit: unit,
    price_nx: p1 ? nx(p1.split(":")[1]) : null,
    // "Price (11): 38,500 NX 35,000 NX": the last number is the sale price (the first one is struck through)
    bundle: p11 ? Number(p11.match(/\((\d+)\)/)[1]) : null,
    price_11_nx: p11 ? nx(p11.split(":")[1].trim().split(/\s+(?:NX|Aurora Stamps|Stamps)\s*/).filter(Boolean).pop()) : null,
    duration: dur ? dur.split(":")[1].trim() : null,
    icon_url: img,
    names: [...new Set(names)],
  };
}

/** Nexon rate post: [{ name, rate }] and the prices. */
function rateFacts(body) {
  const rows = [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => text(c[1])));
  const items = rows.filter((r) => r.length === 2 && r[0] && /%$/.test(r[1]) && !/^item name$/i.test(r[0])).map(([name, rate]) => ({ name, rate: Number(rate.replace("%", "")) }));
  const lis = [...body.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => text(m[1]));
  const p1 = lis.find((l) => /^Price \(1\)/i.test(l));
  return { items, price_nx: p1 ? nx(p1.split(":")[1]) : null };
}

const exists = (f) => access(f).then(() => true, () => false);

async function download(url, file) {
  if (await exists(file)) return "kept";
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 40 || buf[0] !== 0x89) throw new Error("not a PNG");
  await writeFile(file, buf);
  await new Promise((ok) => setTimeout(ok, 120));        // be polite to the image hosts
  return "saved";
}

async function main() {
  await mkdir(ICONS, { recursive: true });
  await mkdir(CRATE_ICONS, { recursive: true });
  const csvFile = (await readdir(RAW)).filter((f) => /^meso-watch-cash-.*\.csv$/.test(f)).sort().pop();
  const csvRows = readCashCsv(await readFile(join(RAW, csvFile), "utf8")).rows;
  const p = progress({ name: "Cash catalog", total: CRATES.length + csvRows.length + CRATES.length, logFile: logPath(join(ROOT, "data"), "build-catalog") });

  // 1. Crates from Nexon
  const crates = [];
  for (const c of CRATES) {
    const sale = await post(c.post, "news");
    const html = section(sale.body, c.section);
    if (!html) throw new Error(`No "${c.section}" section in post ${c.post}`);
    const s = saleFacts(html);
    let items = s.names.map((name) => ({ name, rate: null, rate_source: null }));
    let rates_url = null;
    if (c.rates) {
      const r = rateFacts((await post(c.rates, "rates", c.ratesCache)).body);
      rates_url = GENERAL(c.rates);
      items = r.items.map((i) => ({ ...i, rate_source: "nexon" }));
      s.price_nx ??= r.price_nx;
    }
    crates.push({
      id: c.id, name: c.name, label: c.label || null, csv_icon: c.csvIcon,
      window: s.window, price_unit: s.price_unit, price_nx: s.price_nx, bundle: s.bundle, price_11_nx: s.price_11_nx, duration: s.duration,
      icon: null, icon_url: s.icon_url, source_url: POST(c.post), rates_url, items,
    });
    p.step(`${c.name}${c.label ? ` (${c.label})` : ""}: ${items.length} items, ${c.rates ? "Nexon rates" : "no published rates"}, ${s.price_nx ?? "?"} ${s.price_unit}, ${s.window ?? "no dates"}`);
  }

  // 2. Items from meso.watch, matched to crates by name and by the crate icon meso.watch shows
  const byNorm = new Map();
  for (const c of crates) for (const it of c.items) {
    const k = norm(it.name);
    if (!byNorm.has(k)) byNorm.set(k, []);
    byNorm.get(k).push(c);
  }
  const items = [];
  const unmatched = [];
  for (const row of csvRows) {
    const k = norm(row.item);
    const iconFile = row.icon_url ? row.icon_url.split("/").pop() : null;
    const crateIcon = row.crate_icon_url ? row.crate_icon_url.split("/").pop().replace(extname(row.crate_icon_url), "") : null;
    // "Buddy Overall Jeans (Blue or Red)" on meso.watch is listed per colour by Nexon
    const base = norm(row.item.replace(/\s*\(.*\)$/, ""));
    const keys = byNorm.has(k) ? [k] : [...byNorm.keys()].filter((x) => base && x.startsWith(base));
    let inCrates = [...new Set(keys.flatMap((x) => byNorm.get(x)))].filter((c) => !crateIcon || c.csv_icon === crateIcon);
    if (crateIcon && !inCrates.length) { unmatched.push(row.item); }
    // meso.watch's rate fills in crates whose rates Nexon no longer publishes
    for (const c of inCrates) {
      const hits = c.items.filter((i) => keys.includes(norm(i.name)));
      if (hits.length > 1) {                                // colours merged into one market listing
        const rate = hits.every((h) => h.rate != null) ? hits.reduce((s, h) => s + h.rate, 0) : null;
        c.items = c.items.filter((i) => !hits.includes(i));
        c.items.push({ name: row.item, rate: rate ?? row.rate, rate_source: rate != null ? "nexon" : "meso.watch", variants: hits.map((h) => h.name) });
        continue;
      }
      const it = hits[0] || c.items.find((i) => norm(i.name) === k);
      if (!it) continue;
      if (it.rate == null && row.rate != null) { it.rate = row.rate; it.rate_source = "meso.watch"; }
      it.name = row.item;                                   // one spelling everywhere: meso.watch's (it matches its CSV)
    }
    let icon = null;
    if (iconFile) {
      try { const r = await download(row.icon_url, join(ICONS, iconFile)); icon = `assets/icons/${iconFile}`; p.step(`${row.item}: icon ${r}`); }
      catch (e) { p.step(`${row.item}: icon failed (${e.message})`); }
    } else p.step(`${row.item}: no icon`);
    items.push({
      name: row.item, code: iconFile ? iconFile.replace(/^cash-/, "").replace(/\.png$/, "") : null, icon,
      crates: inCrates.map((c) => c.id), nx_price: row.nx_price, on_sale: row.on_sale,
    });
  }
  // crate items meso.watch has no listing for yet
  const known = new Set(items.map((i) => norm(i.name)));
  for (const c of crates) for (const it of c.items) if (!known.has(norm(it.name))) {
    known.add(norm(it.name));
    const id = ICON_IDS[it.name];
    let icon = null, code = null;
    if (id) {
      code = String(id).padStart(8, "0");
      try { await download(MSIO(id), join(ICONS, `cash-${code}.png`)); icon = `assets/icons/cash-${code}.png`; }
      catch (e) { p.line(`${it.name}: maplestory.io icon failed (${e.message})`); }
    }
    items.push({ name: it.name, code, icon, crates: crates.filter((x) => x.items.some((y) => norm(y.name) === norm(it.name))).map((x) => x.id), nx_price: null, on_sale: null });
  }

  // 3. Crate icons: Nexon's art, else meso.watch's crate icon
  for (const c of crates) {
    const local = join(CRATE_ICONS, `${c.id}.png`);
    const tries = [c.icon_url, `https://meso.watch/${c.csv_icon.startsWith("cash-") ? "data/icons" : "assets/items"}/${c.csv_icon}.png`].filter(Boolean);
    for (const u of tries) {
      try { await download(u, local); c.icon = `assets/crates/${c.id}.png`; break; } catch { /* next */ }
    }
    p.step(`${c.id}: crate icon ${c.icon ? "ready" : "missing"}`);
  }

  const catalog = {
    meta: {
      built_at: new Date().toISOString(),
      sources: [
        { name: "Nexon", url: "https://www.nexon.com/maplestory/news/all?gameVersion=mscw", use: "crate contents, dates, NX prices and official rates" },
        { name: "meso.watch", url: "https://meso.watch/", use: `item icons, NX prices and crate rates Nexon no longer publishes (${csvFile})` },
        { name: "maplestory.io", url: "https://maplestory.io/", use: "icons of crate items meso.watch does not list yet" },
      ],
      note: "Nexon updates one rate post for the current Mystery Fashion Crate, so the Grand Launch and Nov 4 editions show meso.watch's rates.",
      unmatched,
    },
    crates: crates.map(({ csv_icon, ...c }) => ({ ...c, csv_icon })),
    items: items.sort((a, b) => a.name.localeCompare(b.name)),
  };
  await writeFile(join(ROOT, "data", "catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
  if (unmatched.length) p.line(`Crate items meso.watch lists that no Nexon list names: ${unmatched.join(", ")}`);
  await p.done(`${crates.length} crates, ${items.length} items, ${items.filter((i) => i.icon).length} icons saved locally`);
}

main().catch((e) => { console.error(e); process.exit(1); });
