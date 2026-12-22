# MSClassic NX Portfolio (or1ns-web-msclassic-nx-portfolio)

**Tracks MapleStory Classic cash items in meso and money**

<!-- shared:begin -->
> **How this is made.** I'm a software developer (or1n). I build and learn in the open and use AI coding assistants, mainly Claude (Anthropic), to draft, review and explain code. I design, test and decide every change myself. This is stated openly.
<!-- shared:end -->

<!-- showcase:begin -->

[![Open repo](https://img.shields.io/badge/Open%20repo-or1ns--web--msclassic--nx--portfolio-2ea043?style=for-the-badge&logo=github)](https://github.com/or1n/or1ns-web-msclassic-nx-portfolio)

**MSClassic:** [Hub (Wiki)](https://github.com/or1n/or1ns-web-msclassic-hub) · [Sin Builder](https://github.com/or1n/or1ns-web-msclassic-sin-builder) · [Scroll Lab](https://github.com/or1n/or1ns-web-msclassic-scroll-lab) · [Market](https://github.com/or1n/or1ns-web-msclassic-market) · [NX Portfolio](https://github.com/or1n/or1ns-web-msclassic-nx-portfolio) · [Chrome extension](https://github.com/or1n/or1ns-web-msclassic-market-chromium-extension) · [Tray](https://github.com/or1n/or1ns-web-msclassic-tray)  
**Personal:** [Planner](https://github.com/or1n/or1ns-web-personal-planner) · [Resume Builder](https://github.com/or1n/or1ns-web-personal-resume) · [Invoices](https://github.com/or1n/or1ns-web-personal-invoices) · [Expense Splitter](https://github.com/or1n/or1ns-web-personal-splitter) · [App Inventory](https://github.com/or1n/or1ns-web-personal-app-inventory) · [Tray](https://github.com/or1n/or1ns-web-personal-tray)  
**Monoframe:** [Monoframe site](https://github.com/or1n/or1ns-web-monoframe)  
**Shared base:** [Shared UI/UX library](https://github.com/or1n/or1ns-web-shared)

**Theme.** The pixel-art MapleStory style, used only by the MapleStory Classic web apps, MWatch and the Chrome extension. Its loader is a ring with the percent, the time left, a title and what is being read.

<img src="docs/screenshots/00-app.png" width="900" alt="NX Portfolio: the whole page">

Track the Cash Shop items you hold: what they are worth now in meso and in euro, what you paid, and which crates give the best value. The page is shown with sample inventory data.

**Stack.** Front end: plain ES modules drawn with lit-html (Trusted Types, strict CSP) and the shared design system. Back end: the MSClassic hub (Node 26, `node:http`, `node:sqlite`, port 8770), which owns the prices, the rates and all the maths; this app asks and draws.

**Coding methods.** Portfolio maths and prices stay on the hub; the page keeps only what you entered, with undo and redo, and one suite loader.

## Screenshots

Dark theme, menu on the left, 1440 x 900. Personal data is covered with black boxes.

NX Portfolio: prices, summary tiles and the cash inventory reader. Character and holdings are covered.

<img src="docs/screenshots/nx-portfolio.png" width="900" alt="NX Portfolio">

Wide screens: the same page at 2560 and 3840 wide.

<img src="docs/screenshots/nx-portfolio-2560.png" width="900" alt="NX Portfolio at 2560 wide">

## Features

- **Start-up and loading.** Every wait shows what is read, the percent and the time left. Static game data (names, icons, lists) is kept in the shared cache with a version and refreshed in the background; prices, listings and your own data are never cached. A failed start shows an error banner with Retry. Price history, crate rates and the forecast load after the first paint with their own progress line.

### Summary

The NX rate, items to let go, what the portfolio is worth now, what you paid, the gain in meso and in euro, and the meso against money change. All numbers come from the hub.

<img src="docs/screenshots/f1-summary.png" width="900" alt="Summary">

### Read the Cash inventory

Open the Cash inventory in the game and let the page read it; the items it finds are matched on their game id.

<img src="docs/screenshots/f2-read-inventory.png" width="900" alt="Read the Cash inventory">

### Inventory

Your holdings as lines, shown all together, by crate or as a grid: quantity, price paid, price now, worth, gain and gain in percent. Filter, undo and redo, add an item, or drag cash items in and drag rows to set your own order. The hub gives the newest price for each.

<img src="docs/screenshots/f3-inventory.png" width="900" alt="Inventory">

### Cash items

Every Cash Shop item with its newest price, ready to add to the inventory.

<img src="docs/screenshots/f4-cash-items.png" width="900" alt="Cash items">

### Crates compared

Each crate's worth of one, per 1K NX and against its list price in euro, with its best item. The crate dates and rates come from the hub.

<img src="docs/screenshots/f5-crates.png" width="900" alt="Crates compared">

### Ranking
Every profile on this PC ranked on percentage gain, meso gain and biggest inventory, by total, month, week or day.

<img src="docs/screenshots/f7-ranking.png" width="900" alt="Ranking">

### Portfolio over time

Worth and paid over time in meso or money, total, per crate or per item, with the market drift shown so a gain is only real if it beats it.

<img src="docs/screenshots/f6-portfolio-over-time.png" width="900" alt="Portfolio over time">

### Light theme

The same tiles in the light theme.

<img src="docs/screenshots/f8-light-summary.png" width="900" alt="Light theme">

### Loader

A ring with the percent, the time left, the page title and what is being read while the page starts.

<img src="docs/screenshots/f9-loader.png" width="231" alt="Loader">

## How it works

![How it works](docs/diagrams/how-it-works.svg)

- **Hub** (port 8770): owns the database, the API and all maths. NX Portfolio asks for field groups, paged and capped, and draws the answers.
- **Chrome extension** (`msclassic-market`): reads market pages in your own browser and posts what it saw to the hub.
- **Shared** (`shared/`): the design system, the lit-html view helper and the server guard.

## Run

Served by the hub: start the hub, then open http://127.0.0.1:8770/nx-portfolio/

## Built with

Small Node server (`server.mjs`, Node built-ins and shared helpers only; inside the hub it runs on the hub's port) and vanilla JavaScript drawn with lit-html.
- **Lean state**: the client holds holdings, the catalog and the price snapshots (`/api/snapshots`) only; merged hub history is memoised by snapshot and history count.
- **Row patching**: add, remove or edit redraws the inventory and totals only, and patches the "You own" cells of the market list in place (`patchOwned`) instead of rebuilding its rows.
- **keepPosition**: each edit runs inside `keepPosition` so scroll, focus and caret stay.
- **Debounced save**: portfolio writes are batched (350 ms and on tab hide) and written atomically by the server (`writeAtomic`).
- **Cash inventory reader** (`js/inv-capture.js`): reads the in-game inventory from a shared window on your screen, in the browser only.
- **Tests**: `node tests/portfolio.test.mjs` and `tests/add.test.mjs`.
- **Security**: answers only on this PC and only to its own page (shared `shield`/guard); data stays in the hub's data folder and is never committed.

## Related repos

| Repo | Relation |
| --- | --- |
| [or1ns-web-apps](https://github.com/or1n/or1ns-web-apps) | umbrella: links every repo as a submodule |
| [or1ns-web-shared](https://github.com/or1n/or1ns-web-shared) | used by this repo |
| [or1ns-web-msclassic-hub](https://github.com/or1n/or1ns-web-msclassic-hub) | used by this repo |

## Security and licence



<!-- credits:begin -->

## Thanks and credits

MapleStory and all its art, sprites, icons and game data are by Nexon (originally Wizet). The game art and data used here were extracted from the MapleStory Classic client at `C:/Nexon/Library/maplestorycw` (client version 779, extracted 13 Dec 2026), with our own extractor, `msclassic/apps/hub/tools/wz` (a PKG1 `.wz` reader and an encrypted `.ms` pack reader; `ms-file.mjs` is ported from [WzComparerR2](https://github.com/Kagamia/WzComparerR2), MIT), by or1n. Used non-commercially; all rights belong to Nexon.

Open source, and no credit is taken for any dataset. What the game client does not hold comes from players' sites, which belong to their makers. Cash Shop prices come from [cozy.markets](https://cozy.markets/) and [meso.watch](https://meso.watch/), crate data from [msclassicfashion.com](https://msclassicfashion.com/), the Meso price from [g2g.com](https://www.g2g.com/), and the shop listing from [nexon.com](https://www.nexon.com/maplestory/), all through the hub. Thank you.
<!-- credits:end -->

## Rules for changes
Sections, front end, back end, database and safety follow [`shared/UI-RULES.md`](../../../shared/UI-RULES.md); this app's own rules are in its `AGENTS.md`.
