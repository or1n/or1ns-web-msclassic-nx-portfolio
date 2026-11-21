# MSClassic Cash Portfolio

Track what your MapleStory Classic World Cash Shop items are worth, in meso and in real money (USD or EUR). It uses the same shared UI as the other apps in `web-apps/`.

## Start

```
node server.mjs          (or double-click "Start Cash Portfolio.cmd")
```

Then open http://localhost:8766. The server answers only on this PC and only to this app's own page.

## How it works

1. **Import** a meso.watch Cash Shop CSV export (Import CSV). After each import you can enter how many meso $1 and €1 buy now. This is optional, and you can change it later under History.
2. **Add items** on the Inventory tab. The Inventory window is on top and Cash items are below it. You can add an item in several ways:
   - drag a cash item anywhere onto the Inventory window, or onto the Inventory tab from Crates;
   - press **+** on its row (Shift+click to set the amount, price and date first);
   - press Add item: it jumps to the Cash items search, and Enter adds the first match.
   Filter Cash items by crate with the crate icons next to the search box.
3. **Edit inline**: the amount, the price you paid each (9.5M and 250K work) and the purchase date. The bin removes an item at once, with no question asked. **Undo/Redo** (the buttons, or Ctrl+Z and Ctrl+Y) steps back and forth through up to 60 changes.
4. **Price history**: click an item's name to see its price over your imports. Each CSV you import adds a point.
   meso.watch's terms forbid scripts, macros and extensions that collect its data or graphs, so this app doesn't scrape them. Open meso.watch yourself for an item's full sales chart.
5. **Sort** by clicking a column title. One click sorts one way, a second click the other way, and a third click returns to your own order.
6. **Reorder** by dragging a row by its handle, or with Alt+↑/↓. The order is saved.
7. **By crate** groups your items by the crate they come from. Each crate gets a total row for amount, paid, worth, gain and real gain.

### Real money and inflation

- **What you paid** is converted to money with the rate of the import nearest your purchase date.
- **What your items are worth** is converted with the newest rate.
- **Real gain** shows whether a meso gain is still a gain once meso lose value.
- **Meso vs money** shows how much more meso one unit of money buys now than at your oldest purchase.

### Crates

Each crate shows:

- its contents with Nexon's official rates;
- **worth of one**: rate × price, summed over the priced items;
- **meso per NX**;
- its worth against its price in money, at 1,000 NX per $1 (Nexon's list price; change `nx_per_usd` in `data/settings.json` if you buy NX at a discount);
- the chance of getting an item worth more than the crate costs.

Nexon updates one rate post for the current Mystery Fashion Crate. The Grand Launch and Nov 4 editions therefore use meso.watch's rates, marked with *.

## Data

| File | What |
| --- | --- |
| `data/catalog.json` | Crates and items, built by `npm run catalog` (`scripts/build-catalog.mjs`) |
| `data/raw/` | Sources of the build: Nexon CMS posts (JSON) and the meso.watch CSV |
| `assets/icons/`, `assets/crates/` | Local copies of every icon, so nothing breaks when an outside link goes away |
| `data/history.json`, `portfolio.json`, `settings.json`, `imports/` | Your own data (git-ignored) |

**When a new crate comes out:**

1. Save Nexon's Cash Shop post id and its rate post id in `CRATES` (`scripts/build-catalog.mjs`).
2. Put a fresh meso.watch CSV in `data/raw/`.
3. Run `npm run catalog`. It runs with visible progress and writes a log to `data/logs/`.

## Tests

```
npm test
```

## Code

- `js/core.js`: the maths (pure, tested).
- `js/csv.js`: reads the meso.watch export.
- `js/app.js`: the page.
- `server.mjs`: storage.

Shared parts used:

- design tokens and components;
- tabs, theme, tooltips, toasts and dialogs;
- the grouped table (`tree-table.mjs`);
- the chart (`chart.mjs`);
- drag and drop (`drag.mjs`);
- undo and redo (`history.mjs`);
- CSV parsing (`csv.mjs`);
- server helpers.
