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

**Theme.** The pixel-art MapleStory style, used only by the MapleStory Classic web apps, MWatch and the Chrome extension. It has a pixel loading bar with percent and time left.

### How NX Portfolio works

![How NX Portfolio works](docs/diagrams/how-it-works.svg)

### Screenshots

**Stack.** Front end: plain ES modules drawn with lit-html (Trusted Types and a strict CSP). Back end: the MSClassic hub (Node 26, `node:http`, `node:sqlite`) on port 8770, which owns the data and the maths; the page only sorts, filters and draws.

#### Summary tiles

Total value in meso and money, and the change since the last snapshot.

<img src="docs/screenshots/01-hero.png" width="900" alt="Summary tiles">

#### Portfolio over time

A chart of the portfolio's value in meso over time.

<img src="docs/screenshots/02-value-over-time.png" width="900" alt="Portfolio over time">

#### Holdings table

Every cash item held, with its price and value.

<img src="docs/screenshots/03-holdings.png" width="900" alt="Holdings table">

#### Light theme

The same page in the light theme.

<img src="docs/screenshots/99-light.png" width="900" alt="Light theme">

Dark theme, transparent PNG, one isolated element, rounded corners, tight crop; one light-theme shot per repo.

<!-- showcase:end -->

<!-- credits:begin -->

## Thanks and credits

MapleStory and all its art, sprites, icons and game data are by Nexon (originally Wizet). The game art and data used here were extracted from the MapleStory Classic client at `C:/Nexon/Library/maplestorycw` (client version 779, extracted 13 Dec 2026), with our own extractor, `msclassic/apps/hub/tools/wz` (a PKG1 `.wz` reader and an encrypted `.ms` pack reader; `ms-file.mjs` is ported from [WzComparerR2](https://github.com/Kagamia/WzComparerR2), MIT), by or1n. Used non-commercially; all rights belong to Nexon.

Open source, and no credit is taken for any dataset. Only what the game client does not hold comes from players' sites, which belong to their makers: prices, price history, sold lists, player-gathered drops and formulas from [cozy.markets](https://cozy.markets/), [meso.watch](https://meso.watch/), [meowdb](https://meowdb.com/msclassic), [ClassicRank](https://classicrank.com/), [g2g.com](https://www.g2g.com/) and [henesys.gg](https://henesys.gg/) (a guide used in the Sin workbook). Thank you.
<!-- credits:end -->

Track what your Cash Shop items are worth in meso and real money, per purchase, per crate and over time. Shown here with a demo portfolio, never real holdings.

![NX Portfolio](docs/screenshots/01-hero.webp)

## Features

### The inventory

![The inventory](docs/screenshots/01-hero.webp)

Every item you own with quantity, price paid, worth, gain and gain %, edited in place with undo and redo. Totals, NX rate and the real-money value sit above it.

### By crate

![By crate](docs/screenshots/02-by-crate.webp)

The same items grouped per crate, so you see which crate paid off.

### Grid

![Grid](docs/screenshots/03-grid.webp)

A compact picture view of the inventory, sorted by value or gain.

### History

![History](docs/screenshots/04-history.webp)

Worth over time against what you paid and against inflation, by total, crate or item, for periods from 6 hours to since release.

### Money rate

![Money rate](docs/screenshots/05-money-rate.webp)

Set a meso to real-money rate (per 1K meso, USD or EUR) to see the portfolio in money.

### Light theme

![Light theme](docs/screenshots/06-light-theme.webp)

Every shared app has a light and a dark theme from the same design tokens.

## How it is built

- **Stack**: vanilla JavaScript drawn with lit-html, the shared design system, and the MSClassic hub (Node 26, built-ins only, `node:sqlite`) for data and maths.
- **Data flow**: the extension and the game extract feed the hub; the app only asks and draws.

```mermaid
flowchart LR
  X[Chrome extension] -->|captures| H[(Hub: node:sqlite)]
  G[Game extract] --> H
  H -->|memoised JSON, ETag| A[NX Portfolio]
  A -->|lit-html + shared design| U[You]
```

- **Security**: answers only on this PC and to its own pages; the shared guard adds rate limits and blocking, a strict Content-Security-Policy with Trusted Types (pages draw only through lit-html), and no secrets in code. Personal data stays in the user's data folder and is never committed.
- **Caching and speed**: app files are fingerprinted (`?v=`) and cached for a year, pages revalidate with ETag and answer 304; responses are gzip/brotli compressed; the hub memoises heavy endpoints.
- **Testing**: unit tests sit next to the code; `node scripts/check.mjs` runs tests, types, lint, raw-HTML, secret and docs checks.
- **Performance (measured)**: DOM ready in about 120 ms (measured on the hub).

## How it works with the rest

- **Hub** (`msclassic/apps/hub`, port 8770): owns the database, the API and all game maths. NX Portfolio only asks for field groups, paged and capped, and draws the answers.
- **Chrome extension** (`msclassic-market`): reads market pages in the user's own browser and posts what it saw to the hub; the apps then show the fresh data.
- **Shared** (`shared/`): one design system (tokens, tables, charts, steppers, loader, menu), the lit-html view helper and the server guard, imported by path so every app changes together.

> Tracks what your Cash Shop items are worth in meso and real money: per purchase, per crate, and over time.

Part of [or1n's web apps](https://github.com/or1n/or1ns-web-apps) · repo `or1ns-web-msclassic-nx-portfolio` · app

## What it does

- Inventory view and a history view: worth over time, every purchase with gain and day, week and month change.
- Price history from your CSV imports plus the hub's cozy.markets and meso.watch history.
- Money rates (USD, EUR) per import, profiles and drag-and-drop ordering.

## Speed

Adding, removing or editing an item redraws only the inventory and its totals, and updates the "You own" cells of the market list in place instead of rebuilding its ~1000 rows. The crate and history views refresh when the browser is idle, the inventory is diffed by lit-html (one added item adds one row), and the save to the hub is debounced (350 ms, and on tab hide) so it never blocks the screen. The click-to-JS time of a quick add fell from about 860 ms to about 70-100 ms on a 153-line inventory.

## Run

`node server.mjs` (or `Start Cash Portfolio.cmd`), then open http://127.0.0.1:8770/nx-portfolio/ (inside the hub)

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

## Data and privacy

This repo holds methods (code, algorithms, parsers, tests). Personal data (saved profiles, holdings, databases, downloaded copies of other sites) stays on the PC and is never committed.

## Saving changes

From the umbrella repo: `node scripts/sync.mjs "what changed"` checks only the changed files, runs the tests (`node tests/portfolio.test.mjs`), refuses private-looking files, commits and pushes.

## Staying in place

Edits (add, change, remove, reload) are wrapped in `keepPosition` from `shared/js/keep-position.mjs`, so the row or box you worked on stays at the same spot in the window: no scroll jump, focus and caret kept. See `shared/UI-DATABASE.md`.
