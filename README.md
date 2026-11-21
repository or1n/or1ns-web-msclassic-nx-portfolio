# MSClassic Cash Portfolio

Track what your MapleStory Classic World Cash Shop items are worth, in meso and in real money (USD or EUR). It uses the same shared UI as the other apps in `web-apps/`.

## Start

```
node server.mjs          (or double-click "Start Cash Portfolio.cmd")
```

Then open http://localhost:8766. The server answers only on this PC and only to this app's own page.

## How it works

1. **Import** a meso.watch Cash Shop CSV export (Import CSV). After each import you can enter how many meso $1 and €1 buy now. This is optional, and you can change it later under History.
2. **Add items** in one of these ways:
   - press Add item and search by name;
   - press **+** on a row in Market or in a crate;
   - drag a row onto the drop area, the Portfolio tab or the portfolio table.
3. **Edit inline**: the amount, the price you paid each (9.5M and 250K work) and the purchase date. Remove an item with the bin button; Undo brings it back.
4. **Sort** by clicking a column title. One click sorts one way, a second click the other way, and a third click returns to your own order.
5. **Reorder** by dragging a row by its handle, or with Alt+↑/↓. The order is saved.
6. **By crate** groups your items by the crate they come from. Each crate gets a total row for amount, paid, worth, gain and real gain.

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
- CSV parsing (`csv.mjs`);
- server helpers.
