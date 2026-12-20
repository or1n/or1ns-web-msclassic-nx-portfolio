// Cash Portfolio page: profiles, ranking, dialogs (split from app.js).
import "./app-market.js";
import { toast } from "/shared/js/feedback.mjs";
import { ask } from "/shared/js/dialog.mjs";
import { html, fresh } from "/shared/js/view.mjs";
import { errorBanner } from "/shared/js/data-states.mjs";
import { readCashCsv } from "./csv.js";
import { buildSnapshot, cratesOf, newestRate, crateStart, performance } from "./core.js";
import { $, api, avatarView, history, load, market, meso, pct, prefs, signed, state, today, tone } from "./app-state.js";
import { renderInfo, renderPortfolio } from "./app-portfolio.js";
import { renderCrates, renderHistory, renderMarket } from "./app-market.js";

export async function switchProfile(id) {
  if (id) await api("/api/profiles", { action: "select", id });
  await load(id);
  history.reset(); // undo steps belong to the profile you were on
  renderAll();
}

// ---------- ranking ----------
export async function renderRanking() {
  const host = $("ranking");
  let players;
  try { players = (await api("/api/ranking")).players; } catch (e) { fresh(errorBanner({ message: e.message }), host); return; }
  const per = state.rankPeriod;
  const rows = players.map((pl) => ({ pl, perf: performance(pl.holdings, market(), per), items: pl.holdings.reduce((s, h) => s + (Number(h.qty) || 0), 0) }));
  const board = (title, tip, get, fmt) => {
    const list = rows.filter((r) => get(r) != null).sort((a, b) => get(b) - get(a));
    return html`<div class="rank-board"><h3 class="rank-board__title" title=${tip}>${title}</h3>
      ${list.length ? html`<ol class="rank-list rank-list--card">${list.map((r, i) => html`<li class=${`rank-item ${r.pl.id === state.profile ? "is-me" : ""}`}>
        <span class=${`rank-pos rank-pos--${i + 1}`}>${i + 1}</span><span class="avatar">${avatarView(r.pl, 144)}</span>
        <span class="rank-who"><span class="strong">${r.pl.name}</span>${r.pl.discord ? html`<span class="small muted">@${r.pl.discord}</span>` : ""}</span>
        <span class="rank-val">${fmt(r)}</span></li>`)}</ol>` : html`<p class="small muted">No data for this period yet.${per !== "total" ? " It needs an import from that long ago." : ""}</p>`}</div>`;
  };
  fresh([
    board("Most % gain", "Change as a share of the starting worth (Total: of what was paid)", (r) => r.perf.pct, (r) => html`<span class=${tone(r.perf.pct)}>${pct(r.perf.pct)}</span>`),
    board("Most meso gain", "Change in meso", (r) => r.perf.change, (r) => html`<span class=${tone(r.perf.change)}>${signed(r.perf.change, meso)}</span>`),
    board("Biggest inventory", "Worth now in meso", (r) => r.perf.value, (r) => html`${meso(r.perf.value)}<span class="small muted"> · ${r.items} items</span>`),
  ], host);
}

// ---------- money rates ----------
async function rateDialog(taken_at, { title = "Money rate", isImport = false } = {}) {
  const snap = state.snapshots.find((s) => s.taken_at === taken_at);
  const last = newestRate(state.snapshots, "USD"), lastE = newestRate(state.snapshots, "EUR");
  // entered per 1,000 meso, the way sellers list it (e.g. 0.02656942 EUR); kept as meso per 1 unit
  const v = (n) => (n ? String(+(1000 / n).toPrecision(7)) : "");
  const ok = await ask({
    title,
    ok: "Save",
    cancel: isImport ? "Skip" : "Cancel",
    text: "What do 1,000 meso sell for right now? Leave a box empty if you don't know. You can change it later under History.",
    html: html`<div class="add-form__row">
      <label class="field"><span class="field__label">$ per 1K meso</span><input class="input" name="usd" inputmode="decimal" value=${v(snap?.rates?.USD || last?.rate)} placeholder="e.g. 0.0285"></label>
      <label class="field"><span class="field__label">€ per 1K meso</span><input class="input" name="eur" inputmode="decimal" value=${v(snap?.rates?.EUR || lastE?.rate)} placeholder="e.g. 0.02656942"></label></div>`,
    note: "Use the price sellers ask for 1,000 meso (G2G and similar). It values what you paid and what your items are worth in real money, so you can see whether meso inflation ate a gain.",
  });
  if (!ok) return null;
  const d = document.querySelector("dialog.ask");
  const read = (n) => { const x = parseFloat(String(/** @type {any} */ (d).querySelector(`[name=${n}]`).value).replace(",", ".").replace(/[^\d.]/g, "")); return x > 0 ? 1000 / x : null; };
  return { USD: read("usd"), EUR: read("eur") };
}

export async function setRates(taken_at) {
  const rates = await rateDialog(taken_at);
  if (!rates) return;
  await api("/api/rates", { taken_at, rates });
  state.snapshots.find((s) => s.taken_at === taken_at).rates = Object.fromEntries(Object.entries(rates).filter(([, x]) => x > 0));
  toast("Money rate saved.", { tone: "good" });
  renderAll();
}

// ---------- import ----------
export async function importFile(file) {
  const text = await file.text();
  let rows;
  try { rows = readCashCsv(text).rows; } catch (e) { toast(e.message, { tone: "bad" }); return; }
  const known = new Set(state.catalog.items.map((i) => i.name));
  const unknown = rows.filter((r) => !known.has(r.item)).length;
  const snapshot = buildSnapshot(rows, { takenAt: new Date() });
  const rates = await rateDialog(null, { title: "Money rate for this import", isImport: true });
  if (rates) snapshot.rates = buildSnapshot([], { rates }).rates;
  await api("/api/import", { snapshot, csv: text });
  state.snapshots.push(snapshot);
  toast(`Imported ${rows.length} prices${unknown ? ` (${unknown} items are new to the catalog: run npm run catalog to add their icons)` : ""}.`, { tone: "good" });
  renderAll();
}

// ---------- wiring ----------
/** The bought-on date new items get: today, their crate's release (when known), or the date you set. */
export function addDateFor(name) {
  const a = prefs().add_date;
  if (a === "release") return crateStart(cratesOf(state.catalog, name)[0]) ? "release" : today();
  return /^\d{4}-\d{2}-\d{2}$/.test(a) ? a : today();
}
export function syncAddDate() {
  const a = prefs().add_date;
  const mode = /^\d{4}/.test(a) ? "date" : a;
  document.querySelectorAll(".add-date").forEach((x) => { const on = /** @type {any} */ (x).dataset.addDate === mode; x.classList.toggle("is-active", on); x.setAttribute("aria-pressed", String(on)); });
  // one control: the Date button shows the chosen date; the picker is kept (invisible) and opens from that button
  const pick = $("add-date-pick"); pick.hidden = false; if (mode === "date") pick.value = a;
  const db = document.querySelector(".add-date[data-add-date=\"date\"]"); if (db) db.textContent = mode === "date" ? "Date · " + a : "Date";
}

export function setView(view) {
  state.view = view;
  // the Ranking tab sits in its own group at the top: keep both groups' highlight in step
  document.querySelectorAll(".tab[data-view]").forEach((t) => { const on = /** @type {any} */ (t).dataset.view === view; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", String(on)); });
  const hb = document.getElementById("history-btn"); if (hb) { hb.textContent = view === "history" ? "Inventory" : "History"; hb.setAttribute("aria-pressed", String(view === "history")); }
  if (view === "ranking") renderRanking();
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${view}`));
}

export function renderAll() {
  if (!state.catalog) return;   // the hub answers (insights, forecast) can come before the catalog: draw once it is there
  renderInfo();
  renderPortfolio();
  renderMarket();
  renderCrates();
  renderHistory();
  syncAddDate();
  if (state.view === "ranking") renderRanking();
}
