// Cash Portfolio page: event wiring (split from app.js).
import "./app-actions.js";
import { initTheme, initTabs, initPanels } from "/shared/js/ui.mjs";
import { initCursor, bindCursorSize } from "/shared/js/cursor.mjs";
import { initTooltips } from "/shared/js/tooltip.mjs";
import { initFeedback, toast, flash } from "/shared/js/feedback.mjs";
import { ask } from "/shared/js/dialog.mjs";
import { initReorder, initDropZone } from "/shared/js/drag.mjs";
import { moveHolding } from "./core.js";
import { $, ITEM_TYPE, api, change, history, saveSettings, setPref, state, today, when } from "./app-state.js";
import { addDialog, quickAdd, removeHolding, renderPortfolio, setHolding } from "./app-portfolio.js";
import { itemInfo, profileDialog, renderCrateFilter, renderCrates, renderHistory, renderMarket, shownNames } from "./app-market.js";
import { importFile, renderAll, renderRanking, setRates, setView, syncAddDate } from "./app-actions.js";

export function bind() {
  initTheme({ button: $("theme-btn"), icon: $("theme-icon") });
  initTabs($("tabs"), setView);
  document.getElementById("history-btn")?.addEventListener("click", () => setView(state.view === "history" ? "inventory" : "history"));
  initTooltips();
  initFeedback();
  initPanels("cash-panels");

  $("csv").addEventListener("change", async (e) => {
    const f = /** @type {any} */ (e.target).files[0];
    /** @type {any} */ (e.target).value = "";
    if (f) await importFile(f).catch((err) => toast(`Import failed: ${err.message}`, { tone: "bad" }));
  });
  $("rate-btn").addEventListener("click", () => { const last = state.snapshots[state.snapshots.length - 1]; if (last) setRates(last.taken_at); });
  document.querySelectorAll(".cur-btn").forEach((b) => b.addEventListener("click", () => {
    // "Meso" hides real money (the rates and numbers stay); $ or € shows it in that currency
    if (/** @type {any} */ (b).dataset.cur === "off") setPref({ show_money: false });
    else {
      setPref({ show_money: true });
      state.settings.currency = /** @type {any} */ (b).dataset.cur;
      saveSettings().catch(() => {});
    }
    renderAll();
  }));
  document.querySelectorAll(".hist-btn").forEach((b) => b.addEventListener("click", () => {
    state.hist = /** @type {any} */ (b).dataset.hist;
    document.querySelectorAll(".hist-btn").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    renderHistory();
  }));

  // portfolio
  $("pf-search").addEventListener("input", (e) => { state.pfFilter = /** @type {any} */ (e.target).value; renderPortfolio(); });
  document.querySelectorAll(".win-tab[data-mode]").forEach((b) => b.addEventListener("click", () => { setPref({ view: /** @type {any} */ (b).dataset.mode }); renderPortfolio(); }));
  $("grid-sort").addEventListener("change", (e) => { setPref({ grid_sort: /** @type {any} */ (e.target).value }); renderPortfolio(); });
  $("profile-btn").addEventListener("click", () => profileDialog());
  document.querySelectorAll(".add-date").forEach((b) => b.addEventListener("click", () => {
    const m = /** @type {any} */ (b).dataset.addDate;
    setPref({ add_date: m === "date" ? ($("add-date-pick").value || today()) : m });
    syncAddDate();
    if (m === "date") $("add-date-pick").showPicker?.();
  }));
  $("add-date-pick").addEventListener("change", (e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(/** @type {any} */ (e.target).value)) { setPref({ add_date: /** @type {any} */ (e.target).value }); syncAddDate(); } });
  initCursor({ theme: "maplestory" });
  bindCursorSize(document.getElementById("cursor-size"), document.getElementById("cursor-size-out"));
  $("rank-tab").addEventListener("click", () => setView("ranking"));
  document.querySelectorAll(".win-tab[data-period]").forEach((b) => b.addEventListener("click", () => {
    state.rankPeriod = /** @type {any} */ (b).dataset.period;
    document.querySelectorAll(".win-tab[data-period]").forEach((x) => x.classList.toggle("is-active", x === b));
    renderRanking();
  }));
  // amount: − and + buttons, and the mouse wheel over the box (saved once you stop scrolling)
  let wheelTimer = null;
  $("pf-table").addEventListener("click", (e) => {
    const s = /** @type {any} */ (e.target).closest("[data-step]");
    if (!s) return;
    const box = s.closest(".stepper"), input = box.querySelector("input");
    setHolding(box.dataset.id, "qty", Math.max(0, (Number(input.value) || 0) + Number(s.dataset.step)));
  });
  $("pf-table").addEventListener("wheel", (e) => {
    const box = /** @type {any} */ (e.target).closest(".stepper");
    if (!box) return;
    e.preventDefault();
    const input = box.querySelector("input");
    input.value = Math.max(0, (Number(input.value) || 0) + (e.deltaY < 0 ? 1 : -1));
    box.classList.add("is-changing");
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => setHolding(box.dataset.id, "qty", input.value), 450);
  }, { passive: false });
  // Add item: go to Cash items and start typing
  $("add-btn").addEventListener("click", () => {
    const s = $("mk-search");
    s.closest(".ms-window").scrollIntoView({ behavior: "smooth", block: "start" });
    s.focus({ preventScroll: true });
    s.select();
  });
  history.bindButtons($("undo-btn"), $("redo-btn"));
  history.bindKeys();
  // item names open their price history, wherever they are
  document.addEventListener("click", (e) => { const b = /** @type {any} */ (e.target).closest("[data-info]"); if (b) { e.preventDefault(); itemInfo(b.dataset.info); } });
  const pf = $("pf-table");
  pf.addEventListener("click", async (e) => {
    const s = /** @type {any} */ (e.target).closest("[data-sort]");
    if (s) {
      const k = s.dataset.sort;
      if (k === "order" || k === "actions") return;
      // ascending → descending → your own order
      if (state.sort.column !== k) state.sort = { column: k, dir: k === "name" || k === "crate" || k === "bought" ? 1 : -1 };
      else if (state.sort.dir === (k === "name" || k === "crate" || k === "bought" ? 1 : -1)) state.sort.dir *= -1;
      else state.sort = { column: null, dir: 1 };
      renderPortfolio();
      return;
    }
    const t = /** @type {any} */ (e.target).closest("[data-toggle-node]");
    if (t) { const id = t.dataset.toggleNode; state.open.has(id) ? state.open.delete(id) : state.open.add(id); renderPortfolio(); return; }
    const rm = /** @type {any} */ (e.target).closest("[data-remove]");
    if (rm) removeHolding(rm.dataset.remove);
  });
  pf.addEventListener("change", (e) => { const i = /** @type {any} */ (e.target).closest("[data-edit]"); if (i) setHolding(i.dataset.id, i.dataset.edit, i.value); });
  initReorder(pf, {
    row: "tr.tt-row--item", key: "key", enabled: () => !state.sort.column,
    onMove: (id, beforeId) => {
      const name = state.holdings.find((h) => h.id === id)?.name || "item";
      change(`move ${name}`, () => {
        const order = moveHolding(state.holdings.sort((a, b) => a.order - b.order).map((h) => h.id), id, beforeId);
        order.forEach((hid, i) => { state.holdings.find((h) => h.id === hid).order = i; });
      });
    },
  });

  // cash items and crates: + buttons (Shift+click for the full form), drag onto Inventory
  for (const host of [$("mk-table"), $("crate-panels")]) {
    host.addEventListener("click", (e) => { const a = /** @type {any} */ (e.target).closest("[data-add]"); if (a) { e.preventDefault(); e.shiftKey ? addDialog(a.dataset.add) : quickAdd(a.dataset.add); } });
    host.addEventListener("dragstart", (e) => {
      const tr = /** @type {any} */ (e.target).closest("tr[data-item]");
      if (!tr) return;
      e.dataTransfer.setData(ITEM_TYPE, tr.dataset.item);
      e.dataTransfer.setData("text/plain", tr.dataset.item);
      e.dataTransfer.effectAllowed = "copy";
      tr.classList.add("is-dragging");
    });
    host.addEventListener("dragend", (e) => /** @type {any} */ (e.target).closest?.("tr")?.classList.remove("is-dragging"));
  }
  // the whole Inventory window takes drops, and so does its tab (from Crates)
  initDropZone($("drop"), { type: ITEM_TYPE, onDrop: (name) => quickAdd(name) });
  initDropZone(document.querySelector('[data-view="inventory"]'), { type: ITEM_TYPE, onDrop: (name) => quickAdd(name) });
  $("copy-names").addEventListener("click", async (e) => {
    const names = shownNames;
    try { await navigator.clipboard.writeText(names.join("\n")); flash(e.currentTarget, `Copied ${names.length}`); }
    catch { toast("The browser did not allow copying.", { tone: "warn" }); }
  });
  $("mk-search").addEventListener("input", (e) => { state.mkFilter = /** @type {any} */ (e.target).value; renderMarket(); });
  $("mk-search").addEventListener("keydown", (e) => {
    // Enter adds the first match
    if (e.key !== "Enter") return;
    if (shownNames[0]) { e.preventDefault(); quickAdd(shownNames[0]); }
  });
  $("mk-crate").addEventListener("click", (e) => {
    const b = /** @type {any} */ (e.target).closest("[data-crate]");
    if (!b) return;
    state.mkCrate = state.mkCrate === b.dataset.crate ? "all" : b.dataset.crate;
    renderCrateFilter();
    renderMarket();
  });
  $("mk-table").addEventListener("click", (e) => {
    const s = /** @type {any} */ (e.target).closest("[data-mksort]");
    if (!s) return;
    const k = s.dataset.mksort;
    state.mkSort = state.mkSort.column === k ? { column: k, dir: -state.mkSort.dir } : { column: k, dir: k === "name" || k === "crate" ? 1 : -1 };
    renderMarket();
  });
  $("crate-table").addEventListener("click", (e) => {
    const s = /** @type {any} */ (e.target).closest("[data-crsort]");
    if (s) {
      const k = s.dataset.crsort;
      state.crateSort = state.crateSort.column === k ? { column: k, dir: -state.crateSort.dir } : { column: k, dir: k === "name" ? 1 : -1 };
      renderCrates();
      return;
    }
    const a = /** @type {any} */ (e.target).closest('a[href^="#crate-"]');
    if (a) { const d = document.querySelector(a.getAttribute("href")); if (d) { d.open = true; } }
  });

  // history
  $("imports").addEventListener("click", async (e) => {
    const r = /** @type {any} */ (e.target).closest("[data-rate]");
    if (r) return setRates(r.dataset.rate);
    const d = /** @type {any} */ (e.target).closest("[data-del-import]");
    if (d) {
      if (!(await ask({ title: "Delete this import?", text: `The prices and money rate of ${when(d.dataset.delImport)} are removed. Your portfolio stays.`, ok: "Delete import", tone: "danger" }))) return;
      await api("/api/delete-import", { taken_at: d.dataset.delImport });
      state.snapshots = state.snapshots.filter((s) => s.taken_at !== d.dataset.delImport);
      toast("Import deleted.", { tone: "good" });
      renderAll();
    }
  });
  $("export").addEventListener("click", (e) => {
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), holdings: state.holdings, snapshots: state.snapshots, settings: state.settings }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cash-portfolio-${today()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    flash(e.currentTarget, "Downloaded");
  });
}

// ---------- prices from the hub: the newest cozy.markets list of Cash items becomes an import ----------
export const normName = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Makes a snapshot from the hub's newest Cash price list (only items this app's catalog knows). force: even if a recent one exists. */
