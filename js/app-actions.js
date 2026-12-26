// Cash Portfolio page: profiles, ranking, dialogs (split from app.js).
import "./app-market.js";
import { toast } from "/shared/js/feedback.mjs";
import { ask } from "/shared/js/dialog.mjs";
import { html, fresh } from "/shared/js/view.mjs";
import { errorBanner } from "/shared/js/data-states.mjs";
import { cratesOf, crateStart, performance } from "./core.js";
import { $, api, avatarView, history, load, market, meso, pct, prefs, signed, state, today, tone } from "./app-state.js";
import { renderInfo, renderPortfolio } from "./app-portfolio.js";
import { renderFit } from "./app-fit.js";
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
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${view}`));
  renderAll();   // a hidden view is not kept drawn: draw the one that opens
}

export function renderAll() {
  if (!state.catalog) return;   // the hub answers (insights, forecast) can come before the catalog: draw once it is there
  renderInfo();
  syncAddDate();
  if (state.view === "inventory") { renderPortfolio(); renderMarket(); }
  else if (state.view === "fit") renderFit();
  else if (state.view === "crates") renderCrates();
  else if (state.view === "history") renderHistory();
  else if (state.view === "ranking") renderRanking();
}
