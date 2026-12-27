# NX Portfolio

**Tracks MapleStory Classic Cash Shop items in meso and money**

![Node 26](https://img.shields.io/badge/Node_26-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white) ![lit-html](https://img.shields.io/badge/lit--html-324FFF?style=flat-square&logo=lit&logoColor=white) ![no build step](https://img.shields.io/badge/no_build_step-555555?style=flat-square) [![Apache 2.0](https://img.shields.io/badge/licence-Apache_2.0-blue?style=flat-square)](LICENSE)

[What it does](#what-it-does) · [Features](#features) · [How it is built](#how-it-is-built) · [Run](#run) · [Security](#security) · [Credits](#credits-and-licence)

<img src="docs/screenshots/nx-portfolio.png" width="900" alt="NX Portfolio">

## What it does

- Values the items you hold in meso and euro against what you paid.
- Compares crates by what they give back (the Crates tab is hidden at the moment).
- Reads the Cash inventory from a window you share; nothing leaves your PC.

Screenshots use sample inventory; holdings are covered; dark theme.

<details>
<summary><b>More screenshots (1)</b></summary>
<br>

Wide screens: the same page at 2560 wide.

<img src="docs/screenshots/nx-portfolio-2560.png" width="900" alt="NX Portfolio">

</details>

## Features

| Feature | What you get |
| --- | --- |
| **Summary** | The NX rate, items to let go, what the portfolio is worth now, what you paid, the gain in meso and in euro, and the meso against money change. All numbers come from the hub. |
| **Read the Cash inventory** | Open the Cash inventory in the game and let the page read it; the items it finds are matched on their game id. |
| **Inventory** | Your holdings as lines, shown all together, by crate or as a grid: quantity, price paid (only what you type), price now, worth, gain and gain in percent (after the 3% market tax). Filter, undo and redo, add an item, or drag cash items in and drag rows to set your own order. |
| **Fit and equipped** | A character window with the cash slots beside everything you have equipped, worn or not. One click wears or takes off (with Undo). Totals for all equipped, the current fit and what is not worn. Equipped items can never be traded, so they stay out of the inventory and its worth; their market price is shown for interest. |
| **Dyes** | A dyed item carries its dye count. Each dye costs 5 of the cheapest crate item at today's price, shown apart and added to what you paid. |
| **Cash items** | Every Cash Shop item with its newest price, ready to add to the inventory. |
| **Crates compared** | Hidden at the moment (the tab is not shown). Each crate's worth of one, per 1K NX and against its list price in euro, with its best item. The crate dates and rates come from the hub. |
| **Ranking** | Hidden at the moment (the tab is not shown). Every profile on this PC ranked on percentage gain, meso gain and biggest inventory, by total, month, week or day. |
| **Portfolio over time** | Worth and paid over time in meso or money, total, per crate or per item, with the market drift shown, each purchase grown from its own day, so a gain is only real if it beats it. |
| **Light theme** | The same tiles in the light theme. |
| **Loader** | A ring with the percent, the time left, the page title and what is being read while the page starts. |

<details>
<summary><b>Feature screenshots (9)</b></summary>
<br>

**Summary**

<img src="docs/screenshots/f1-summary.png" width="900" alt="Summary">

**Read the Cash inventory**

<img src="docs/screenshots/f2-read-inventory.png" width="900" alt="Read the Cash inventory">

**Inventory**

<img src="docs/screenshots/f3-inventory.png" width="900" alt="Inventory">

**Cash items**

<img src="docs/screenshots/f4-cash-items.png" width="900" alt="Cash items">

**Crates compared**

<img src="docs/screenshots/f5-crates.png" width="900" alt="Crates compared">

**Ranking**

<img src="docs/screenshots/f7-ranking.png" width="900" alt="Ranking">

**Portfolio over time**

<img src="docs/screenshots/f6-portfolio-over-time.png" width="900" alt="Portfolio over time">

**Light theme**

<img src="docs/screenshots/f8-light-summary.png" width="900" alt="Light theme">

**Loader**

<img src="docs/screenshots/f9-loader.png" width="900" alt="Loader">

</details>

## How it is built

<img src="docs/diagrams/how-it-works.svg" width="900" alt="How NX Portfolio works">

| Layer | How |
| --- | --- |
| **Front end** | Plain ES modules drawn with lit-html; Trusted Types and a strict Content-Security-Policy; styling from the shared library only; pixel theme |
| **Back end** | MSClassic hub on port 8770 (`node:http`), which owns the data and all maths; the page asks, then sorts and draws |
| **Data** | SQLite through `node:sqlite` on the hub (WAL mode, bound parameters, declared fields only, paged and capped); your holdings in a local JSON file, written atomically |
| **Speed** | Fingerprinted files cached for a year, ETag revalidation (304), gzip and brotli; heavy answers are memoised on the hub |
| **Safety** | Shared server guard: security headers, cross-site write check, rate limit with timed blocks; answers only to its own page |
| **Quality** | `node:test` files next to the code; type check, lint, raw-HTML and secret scan before every release |

<details>
<summary><b>Coding notes</b></summary>
<br>

- Portfolio maths and prices stay on the hub; the page keeps only what you entered, with undo and redo.
- Editing redraws only the rows that changed; scroll, focus and caret stay where they were.
- Saves are batched (350 ms and on tab hide); a save over a newer one from another tab is refused.
- Money values use the meso price reads the hub holds; old imports keep their own rates.

</details>

## Run

Needs **Node 26** and the [web apps checkout](https://github.com/or1n/or1ns-web-apps) with its submodules.

Start the hub, then open `http://127.0.0.1:8770/nx-portfolio/`:

```powershell
node msclassic/apps/hub/server.mjs
```

## Security

Runs on your own PC. Holdings stay in the data folder and are never committed.

Report a problem privately through this repository's GitHub security advisories.

## Related

**MSClassic suite:** [Hub](https://github.com/or1n/or1ns-web-msclassic-hub) · [Sin Builder](https://github.com/or1n/or1ns-web-msclassic-sin-builder) · [Scroll Lab](https://github.com/or1n/or1ns-web-msclassic-scroll-lab) · [Market](https://github.com/or1n/or1ns-web-msclassic-market) · [Maple Watch](https://github.com/or1n/or1ns-web-msclassic-maple-watch) · [MWatch](https://github.com/or1n/or1ns-web-msclassic-mwatch) · [Chrome extension](https://github.com/or1n/or1ns-web-msclassic-market-chromium-extension) · [Tray](https://github.com/or1n/or1ns-web-msclassic-tray)

[All repositories](https://github.com/or1n/or1ns-web-apps) · [Shared UI library](https://github.com/or1n/or1ns-web-shared)

## Credits and licence

MapleStory and its art, sprites, icons and game data are by **Nexon** (originally Wizet). Used non-commercially, as a fan project not affiliated with or endorsed by Nexon.

Community data comes from [meso.watch](https://meso.watch/), [cozy.markets](https://cozy.markets/), [msclassicfashion.com](https://msclassicfashion.com/), [g2g.com](https://www.g2g.com/), [nexon.com](https://www.nexon.com/maplestory/), [maplestory.io](https://maplestory.io/) and belongs to its makers. Thank you.

Code and design by or1n, under the [Apache License 2.0](LICENSE) ([NOTICE](NOTICE)). Third-party material is listed in [CREDITS.md](CREDITS.md) and keeps its own terms.

<!-- shared:begin -->
> [!NOTE]
> **How this is made.** I'm a software developer (or1n). I build and learn in the open and use AI coding assistants, mainly Claude (Anthropic), to draft, review and explain code. I design, test and decide every change myself.
<!-- shared:end -->
