// Read the in-game Cash Inventory from a shared MapleStory window.
// Mark the item grid once (2 rows × 6 columns; remembered). Every half second the grid is read: each cell's icon is matched
// to the catalog icons and the red "C" badge (not worn yet, can be traded) is checked. Scrolling the inventory moves both
// rows up by one, so a frame whose two rows equal the last two is the same view and is skipped; a frame whose top row
// equals the last bottom row adds only its bottom row. The result is a count per item to compare with the portfolio.
let ROWS = 2, COLS = 6; const N = 16;                    // icons compared at 16×16; rows × columns can be set for the whole section
const KEY = "nx.invcapture.box.v1";

// ---- pixels ----
const ctxOf = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d", { willReadFrequently: true }); };
/** Red badge: strong red pixels in the lower-right part of the cell. */
export function hasBadge(img, w, h) {
  let red = 0, tot = 0;
  for (let y = Math.floor(h * 0.55); y < h; y++) for (let x = Math.floor(w * 0.55); x < w; x++) {
    const i = (y * w + x) * 4, r = img[i], g = img[i + 1], b = img[i + 2]; tot++;
    if (r > 170 && g < 90 && b < 90) red++;
  }
  return tot > 0 && red / tot > 0.08;
}
/** The cell's background colour: the median of its border pixels. */
function bgOf(img, w, h) {
  const px = []; const at = (x, y) => { const i = (y * w + x) * 4; px.push([img[i], img[i + 1], img[i + 2]]); };
  const m = Math.max(2, Math.round(Math.min(w, h) * 0.06));   // inside the cell's own frame line
  for (let x = m; x < w - m; x++) { at(x, m); at(x, h - 1 - m); } for (let y = m; y < h - m; y++) { at(m, y); at(w - 1 - m, y); }
  const med = (k) => px.map((p) => p[k]).sort((a, b) => a - b)[px.length >> 1]; return [med(0), med(1), med(2)];
}
/** 16×16 RGBA of the icon inside a cell: background removed, badge corner ignored, cropped to the drawn pixels. */
export function signature(img, w, h, { badge = false } = {}) {
  const bg = bgOf(img, w, h), far = (i) => Math.abs(img[i] - bg[0]) + Math.abs(img[i + 1] - bg[1]) + Math.abs(img[i + 2] - bg[2]) > 60 && img[i + 3] > 40;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const fm = Math.max(2, Math.round(Math.min(w, h) * 0.06));
  for (let y = fm; y < h - fm; y++) for (let x = fm; x < w - fm; x++) { if (badge && x > w * 0.6 && y > h * 0.6) continue; if (far((y * w + x) * 4)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
  if (x1 < 0) return null;                              // empty cell
  const out = new Float32Array(N * N * 4), sw = (x1 - x0 + 1) / N, sh = (y1 - y0 + 1) / N;
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let y = Math.floor(y0 + gy * sh); y < Math.max(Math.floor(y0 + gy * sh) + 1, Math.floor(y0 + (gy + 1) * sh)); y++)
      for (let x = Math.floor(x0 + gx * sw); x < Math.max(Math.floor(x0 + gx * sw) + 1, Math.floor(x0 + (gx + 1) * sw)); x++) {
        if (badge && x > w * 0.6 && y > h * 0.6) continue; const i = (y * w + x) * 4; n++; if (far(i)) { r += img[i]; g += img[i + 1]; b += img[i + 2]; a++; }
      }
    const o = (gy * N + gx) * 4; if (a) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; } out[o + 3] = n ? a / n : 0;
  }
  return { sig: out, aspect: (x1 - x0 + 1) / (y1 - y0 + 1) };
}
const dist = (a, b) => { let d = 0, n = 0; for (let i = 0; i < a.sig.length; i += 4) { const wa = a.sig[i + 3], wb = b.sig[i + 3]; if (wa < 0.3 && wb < 0.3) continue; n++; d += wa < 0.3 || wb < 0.3 ? 255 : (Math.abs(a.sig[i] - b.sig[i]) + Math.abs(a.sig[i + 1] - b.sig[i + 1]) + Math.abs(a.sig[i + 2] - b.sig[i + 2])) / 3; } return (n ? d / n : 255) + Math.abs(Math.log(a.aspect / b.aspect)) * 40; };

/** Signatures of the catalog icons (drawn on a flat background like a cell). */
export async function iconLibrary(items, onProgress) {
  // 16 pictures at a time (all 2700 at once made most of them time out, so only a few hundred items were known)
  const lib = [], todo = items.filter((i) => i.icon); let done = 0;
  const one = (it) => new Promise((ok) => {
    setTimeout(ok, 8000);   // a picture that never answers does not hold up the rest
    const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => { const w = im.naturalWidth + 8, h = im.naturalHeight + 8, c = ctxOf(w, h); c.fillStyle = "rgb(167,181,201)"; c.fillRect(0, 0, w, h); c.drawImage(im, 4, 4); let s = null; try { s = signature(c.getImageData(0, 0, w, h).data, w, h); } catch { /* a picture from a site that does not allow reading it */ } if (s) lib.push({ name: it.name, pet: !!it.pet, ...s }); ok(); }; im.onerror = ok; im.src = /^https?:\/\//.test(it.icon) && !it.icon.startsWith(location.origin) ? "/api/icon?src=" + encodeURIComponent(it.icon) : it.icon;   // the hub's saved copy: same site, so it can be read
  }).then(() => { done++; if (done % 100 === 0) onProgress?.(done, todo.length); });
  let next = 0; await Promise.all(Array.from({ length: 16 }, async () => { while (next < todo.length) await one(todo[next++]); }));
  return lib;
}
// Best catalog icon: the shape-and-colour distance, then a colour check (something drawn over an icon changes its shape a little but
// not its colours) to separate close ones. Sure = clearly closer than the next different item, or very close.
const hist = (s) => { const h = new Float32Array(27); let n = 0; for (let i = 0; i < s.sig.length; i += 4) { const a = s.sig[i + 3]; if (a < 0.3) continue; h[Math.min(2, Math.floor(s.sig[i] / 86)) * 9 + Math.min(2, Math.floor(s.sig[i + 1] / 86)) * 3 + Math.min(2, Math.floor(s.sig[i + 2] / 86))] += a; n += a; } if (n) for (let k = 0; k < 27; k++) h[k] /= n; return h; };
const hdist = (a, b) => { let d = 0; for (let k = 0; k < 27; k++) d += Math.abs(a[k] - b[k]); return d * 50; };
export function bestMatch(lib, s) {
  const hs = hist(s), all = [];
  for (const L of lib) { L.h ??= hist(L); all.push({ name: L.name, pet: L.pet, d: dist(s, L) * 0.75 + hdist(hs, L.h) * 0.25 }); }
  all.sort((a, b) => a.d - b.d); const best = all[0]; if (!best) return null;
  const next = all.find((x) => x.name !== best.name), gap = next ? next.d - best.d : 99;
  return best.d < 45 || (best.d < 90 && gap > 8) ? { ...best, gap } : { ...best, gap, unsure: true };
}

/** One frame of the grid: rows of cells { name, badge, empty, unsure }. box = { x, y, w, h } in source pixels. */
// The cells inside a box marked loosely (wider than the grid is fine): the game draws a yellow line around every cell, so the
// columns and rows of yellow pixels give the cell edges. Returns { xs, ys } (edges in box pixels) or null when no grid is seen.
export function findCells(d, W, H) {
  const yel = (i) => d[i] > 190 && d[i + 1] > 190 && d[i + 2] < 150;
  const colS = new Float32Array(W), rowS = new Float32Array(H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (yel((y * W + x) * 4)) { colS[x]++; rowS[y]++; }
  // a line counts when it runs along most of the grid (at least half as long as the longest yellow line); neighbours merge
  const lines = (S) => { const mx = Math.max(...S); if (mx < 8) return []; const out = []; for (let k = 0; k < S.length; k++) if (S[k] > mx * 0.5) { if (out.length && k - out.at(-1).e <= 2) out.at(-1).e = k; else out.push({ s: k, e: k }); } return out.map((r) => (r.s + r.e) / 2); };
  const X = lines(colS), Y = lines(rowS);
  // the cell size: each cell has its own frame, so the short gaps between two frames are skipped
  const tidy = (L) => { if (L.length < 2) return null; const g = L.slice(1).map((v, k) => v - L[k]).sort((a, b) => a - b), cell = g[Math.floor(g.length * 0.75)]; const out = [L[0]]; for (const v of L.slice(1)) if (v - out.at(-1) > cell * 0.6) out.push(v); return out.length >= 2 ? out : null; };
  const tx = tidy(X), ty = tidy(Y); return tx && ty ? { xs: tx, ys: ty } : null;
}
export function readGrid(source, box, lib, debug = false) {
  const c = ctxOf(Math.round(box.w), Math.round(box.h)); c.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  let cw = box.w / COLS, ch = box.h / ROWS, xs = Array.from({ length: COLS + 1 }, (_, k) => k * cw), ys = Array.from({ length: ROWS + 1 }, (_, k) => k * ch);
  const g = findCells(c.getImageData(0, 0, Math.round(box.w), Math.round(box.h)).data, Math.round(box.w), Math.round(box.h));
  if (g) { xs = g.xs; ys = g.ys; }
  const rows = []; readGrid.last = { xs, ys, auto: !!g };
  for (let r = 0; r + 1 < ys.length; r++) { const row = []; for (let k = 0; k + 1 < xs.length; k++) {
    const pad = Math.max(2, Math.round((xs[k + 1] - xs[k]) * 0.04)), x = Math.round(xs[k]) + pad, y = Math.round(ys[r]) + pad, w = Math.round(xs[k + 1] - xs[k]) - 2 * pad, h = Math.round(ys[r + 1] - ys[r]) - 2 * pad;
    const px = c.getImageData(x, y, w, h).data, badge = hasBadge(px, w, h), s = signature(px, w, h, { badge });
    if (!s) { row.push({ empty: true }); continue; }
    const m = bestMatch(lib, s); row.push({ name: m?.name ?? null, pet: !!m?.pet, d: m?.d, unsure: !!m?.unsure, badge, ...(debug ? { s } : {}) });
  } rows.push(row); }
  return rows;
}
const rowKey = (row) => row.map((c) => (c.empty ? "-" : (c.name || "?") + (c.badge ? "*" : ""))).join("|");

/** Keeps the rows seen so far while the inventory is scrolled; add(frameRows) returns how many rows were new. */
export function rowCollector() {
  const rows = [];
  return {
    rows,
    add(fr) {
      // any number of rows: the longest run of rows already read at the end that the new view starts with is the overlap
      const k = fr.map(rowKey), last = rows.slice(-k.length).map(rowKey);
      if (k.every((x) => x.split("|").every((c) => c === "-"))) return 0;
      for (let o = Math.min(k.length, last.length); o > 0; o--) if (last.slice(-o).every((x, j) => x === k[j])) { const add = fr.slice(o); rows.push(...add); return add.length; }
      rows.push(...fr); return fr.length;
    },
    counts() { const m = new Map(); for (const r of rows) for (const c of r) if (!c.empty && c.badge && c.name && !c.pet && !c.unsure) m.set(c.name, (m.get(c.name) || 0) + 1); return m; },
    unsure() { return rows.flat().filter((c) => !c.empty && !c.pet && (c.unsure || !c.name)).length; },
  };
}

// ---- the panel ----
export function mountInvCapture(host, { items, moreItems, holdings, onAdd, priceOn, dateForPrice }) {
  host.innerHTML = `<div class="stack inv-cap">
    <p class="small muted">Open the Cash Shop in the game. Share the MapleStory window, drag a box around the whole <b>Cash Inventory</b> item area (set how many rows and columns of cells it shows; a magnifier follows the pointer and the edges snap to the cell lines), then scroll that inventory with the mouse wheel to the end. Only items with the red <b>C</b> (not worn, can be traded) are counted.</p>
    <div class="cluster"><button type="button" class="btn btn--primary" data-ic="share">Share the MapleStory window</button><button type="button" class="btn" data-ic="test">Try with a picture</button><input type="file" accept="image/*" data-ic="file" hidden><button type="button" class="btn" data-ic="reset" title="Mark the grid again">Mark the grid again</button><button type="button" class="btn" data-ic="stop" hidden>Stop sharing</button><label class="small">Rows <input class="input input--num" data-ic="rows" type="number" min="1" max="12" value="2" style="inline-size:4ch"></label><label class="small">Columns <input class="input input--num" data-ic="cols" type="number" min="1" max="12" value="6" style="inline-size:4ch"></label><span class="small" data-ic="status" role="status" aria-live="polite"></span></div>
    <div class="inv-cap__view" style="position:relative"><canvas data-ic="canvas"></canvas><canvas data-ic="loupe" width="160" height="160" hidden style="position:absolute;pointer-events:none;border:2px solid #ff0;border-radius:8px;image-rendering:pixelated;box-shadow:0 4px 14px #0008"></canvas></div>
    <div data-ic="result"></div></div>`;
  const $ = (k) => host.querySelector(`[data-ic="${k}"]`), cv = $("canvas"), cx = cv.getContext("2d", { willReadFrequently: true });
  let src = null, stream = null, box = null, timer = null, lib = null, col = rowCollector(), drag = null;
  try { box = JSON.parse(localStorage.getItem(KEY)); if (box?.rows) { ROWS = box.rows; COLS = box.cols; } } catch { /* none */ }
  $("rows").value = ROWS; $("cols").value = COLS;
  const setGrid = () => { ROWS = Math.max(1, Math.min(12, Number($("rows").value) || 2)); COLS = Math.max(1, Math.min(12, Number($("cols").value) || 6)); if (box) { box.rows = ROWS; box.cols = COLS; try { localStorage.setItem(KEY, JSON.stringify(box)); } catch { /* blocked */ } } col = rowCollector(); draw(); };
  $("rows").addEventListener("change", setGrid); $("cols").addEventListener("change", setGrid);
  // magnifier: 8× of the pixels around the pointer, with a cross on the exact pixel
  const lp = $("loupe"), lx = lp.getContext("2d");
  const loupe = (e, p) => { if (!src) return; const Z = 8, R2 = 10, r = cv.getBoundingClientRect(), vr = cv.parentElement.getBoundingClientRect(); lp.hidden = false; lx.imageSmoothingEnabled = false; lx.fillStyle = "#000"; lx.fillRect(0, 0, 160, 160); lx.drawImage(cv, Math.round(p.x) - R2, Math.round(p.y) - R2, R2 * 2, R2 * 2, 0, 0, R2 * 2 * Z, R2 * 2 * Z); lx.strokeStyle = "#f0f"; lx.lineWidth = 1; lx.strokeRect(R2 * Z, R2 * Z, Z, Z);
    const left = e.clientX - vr.left + 24, top = e.clientY - vr.top + 24; lp.style.left = Math.min(left, vr.width - 164) + "px"; lp.style.top = Math.min(top, Math.max(0, vr.height - 164)) + "px"; };
  // snap: each edge moves (at most 4 px) to the strongest straight line in the picture (a cell border)
  const snap = (b) => { const w = cv.width, h = cv.height; let d; try { d = cx.getImageData(0, 0, w, h).data; } catch { return b; } const L = (x, y) => { const i = (Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))) * 4; return d[i] + d[i + 1] + d[i + 2]; };
    const col = (x, y0, y1) => { let s = 0; for (let y = y0; y < y1; y += 2) s += Math.abs(L(x, y) - L(x - 1, y)); return s; }, row = (y, x0, x1) => { let s = 0; for (let x = x0; x < x1; x += 2) s += Math.abs(L(x, y) - L(x, y - 1)); return s; };
    const best = (v, f) => { let bv = v, bs = -1; for (let k = -4; k <= 4; k++) { const sc = f(Math.round(v) + k); if (sc > bs) { bs = sc; bv = Math.round(v) + k; } } return bv; };
    const x0 = best(b.x, (x) => col(x, b.y, b.y + b.h)), x1 = best(b.x + b.w, (x) => col(x, b.y, b.y + b.h)), y0 = best(b.y, (y) => row(y, b.x, b.x + b.w)), y1 = best(b.y + b.h, (y) => row(y, b.x, b.x + b.w));
    return x1 - x0 > 20 && y1 - y0 > 10 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : b; };
  const say = (t) => { $("status").textContent = t; };
  const draw = () => { if (!src) return; const w = src.videoWidth || src.naturalWidth, h = src.videoHeight || src.naturalHeight; if (!w) return; cv.width = w; cv.height = h; cx.drawImage(src, 0, 0); const b = drag || box; if (b) { cx.strokeStyle = "#ff0"; cx.lineWidth = 2; cx.strokeRect(b.x, b.y, b.w, b.h); for (let k = 1; k < COLS; k++) cx.strokeRect(b.x + (b.w / COLS) * k, b.y, 0, b.h); for (let k = 1; k < ROWS; k++) cx.strokeRect(b.x, b.y + (b.h / ROWS) * k, b.w, 0); const L = readGrid.last; if (L?.auto && !drag) { cx.strokeStyle = "#0f0"; for (const x of L.xs) cx.strokeRect(b.x + x, b.y + L.ys[0], 0, L.ys.at(-1) - L.ys[0]); for (const y of L.ys) cx.strokeRect(b.x + L.xs[0], b.y + y, L.xs.at(-1) - L.xs[0], 0); } } };
  const toSrc = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * cv.width, y: ((e.clientY - r.top) / r.height) * cv.height }; };
  cv.addEventListener("pointerdown", (e) => { const p = toSrc(e); drag = { x: p.x, y: p.y, w: 0, h: 0, x0: p.x, y0: p.y }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointerleave", () => { lp.hidden = true; });
  cv.addEventListener("pointermove", (e) => { const p0 = toSrc(e); if (!drag) draw(); loupe(e, p0); if (!drag) return; const p = p0; drag = { ...drag, x: Math.min(p.x, drag.x0), y: Math.min(p.y, drag.y0), w: Math.abs(p.x - drag.x0), h: Math.abs(p.y - drag.y0) }; draw(); });
  cv.addEventListener("pointerup", () => { if (drag && drag.w > 30 && drag.h > 15) { box = { ...snap({ x: drag.x, y: drag.y, w: drag.w, h: drag.h }), rows: ROWS, cols: COLS }; try { localStorage.setItem(KEY, JSON.stringify(box)); } catch { /* blocked */ } col = rowCollector(); tick(); } drag = null; draw(); });

  async function tick() {
    if (!src || !box) { draw(); say(src ? `Drag a box around the ${ROWS * COLS} item cells.` : ""); return; }
    if (!lib) { say("Reading the item icons…"); const more = (await moreItems?.()) || [], seen = new Set(items.map((i) => i.name)); const pet = new Set(more.filter((i) => i.pet).map((i) => i.name)); lib = await iconLibrary([...items.map((i) => (pet.has(i.name) ? { ...i, pet: true } : i)), ...more.filter((i) => !seen.has(i.name))], (d, n) => say(`Reading the item icons… ${d} of ${n}`)); say(`${lib.length} item icons known.`); }   // a pet stays a pet whichever list it came from
    draw();
    const added = col.add(readGrid(src, box, lib));
    say(`${col.rows.length} rows read${added ? ` (+${added})` : ""}${col.unsure() ? `, ${col.unsure()} icons not sure` : ""}. Scroll the inventory to read more.`);
    renderResult();
  }
  function renderResult() {
    const seen = col.counts(), have = new Map(); for (const h of holdings()) have.set(h.name, (have.get(h.name) || 0) + (Number(h.qty) || 1));
    const names = [...new Set([...seen.keys(), ...have.keys()])].filter((n) => seen.has(n) || col.rows.length).sort();
    const pets = new Set((lib || []).filter((l) => l.pet).map((l) => l.name));   // pets: not tradeable once registered, never compared
    const rows = names.filter((n) => !pets.has(n)).map((n) => ({ n, s: seen.get(n) || 0, h: have.get(n) || 0 })).filter((r) => r.s !== r.h);
    const un = col.unsure(), unNote = un ? `<p class="small neg">${un} icons were not recognised for sure and are not counted (their pictures may not be saved in the hub yet).</p>` : "";
    $("result").innerHTML = !col.rows.length ? "" : unNote + rows.length ? `<table class="sort-table sort-table--fit"><thead><tr><th>Item</th><th class="num">In the game</th><th class="num">In the portfolio</th><th>Then</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r.n}</td><td class="num">${r.s}</td><td class="num">${r.h}</td><td>${r.s > r.h ? `<label class="small">Paid <input class="input input--num" data-ic-price="${r.n}" size="8" placeholder="meso"></label> <label class="small">on <input class="input" type="date" data-ic-date="${r.n}"></label> <button type="button" class="btn btn--sm" data-ic-add="${r.n}" data-n="${r.s - r.h}">Add ${r.s - r.h}</button>` : `<span class="small muted">${r.h - r.s} more in the portfolio than in the game (sold, worn or not scrolled to yet)</span>`}</td></tr>`).join("")}</tbody></table>` : (un ? "" : `<p class="small">The portfolio matches the ${col.rows.length} rows read.</p>`);
  }
  // amount or moment: fill one, the other follows from the market history; both filled are kept as they are
  host.addEventListener("change", (e) => {
    const p = e.target.dataset.icPrice, d = e.target.dataset.icDate, name = p || d; if (!name) return;
    const pr = host.querySelector(`[data-ic-price="${CSS.escape(name)}"]`), dt = host.querySelector(`[data-ic-date="${CSS.escape(name)}"]`);
    if (p && pr.value && !dt.value) { const v = dateForPrice(name, pr.value); if (v) dt.value = v; }
    if (d && dt.value && !pr.value) { const v = priceOn(name, dt.value); if (v) pr.value = Math.round(v).toLocaleString("en-US"); }
  });
  host.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-ic-add]"); if (a) { const n = a.dataset.icAdd; onAdd({ name: n, qty: Number(a.dataset.n), price: host.querySelector(`[data-ic-price="${CSS.escape(n)}"]`).value, date: host.querySelector(`[data-ic-date="${CSS.escape(n)}"]`).value }); renderResult(); return; }
    const k = e.target.closest("[data-ic]")?.dataset.ic;
    if (k === "share") { stop(true); try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false, selfBrowserSurface: "exclude" }); } catch (err) { say("Not shared: " + err.message); return; } const v = document.createElement("video"); v.muted = true; v.srcObject = stream; await v.play(); src = v; col = rowCollector(); $("stop").hidden = false; clearInterval(timer); timer = setInterval(tick, 500); stream.getVideoTracks()[0].addEventListener("ended", stop); tick(); }
    if (k === "test") $("file").click();
    if (k === "reset") { box = null; try { localStorage.removeItem(KEY); } catch { /* */ } col = rowCollector(); draw(); say("Drag a box around the 12 item cells."); }
    if (k === "stop") stop();
  });
  $("file").addEventListener("change", (e) => { const f = e.target.files[0]; if (!f) return; const im = new Image(); im.onload = () => { src = im; tick(); }; im.src = URL.createObjectURL(f); });
  // Stop ends the share itself (Chrome's "sharing this window" bar goes away): every track is stopped and the video lets go of it
  function stop(quiet = false) { clearInterval(timer); timer = null; stream?.getTracks().forEach((t) => t.stop()); if (src?.srcObject) { src.pause(); src.srcObject = null; src = null; } stream = null; $("stop").hidden = true; lp.hidden = true; if (!quiet) say(`Stopped sharing. ${col.rows.length} rows read.`); }
  return { load: (img) => { src = img; return tick(); }, setBox: (b) => { box = b; col = rowCollector(); }, collector: () => col };
}
