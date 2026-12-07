# MSClassic NX Portfolio

> **How this is made:** I am a software developer (or1n). I build and learn in the open, and I use Claude (Anthropic) as a coding assistant: for drafting, reviewing and explaining code. I write, test and decide on every change myself. This is stated openly, not hidden.

> Tracks what your Cash Shop items are worth in meso and real money: per purchase, per crate, and over time.

Part of [or1n's web hub](https://github.com/or1n/or1ns-web-hub) · repo `or1ns-web-hub-msclassic-nx-portfolio` · app

## What it does

- Inventory view and a history view: worth over time, every purchase with gain and day, week and month change.
- Price history from your CSV imports plus the hub's cozy.markets and meso.watch history.
- Money rates (USD, EUR) per import, profiles and drag-and-drop ordering.

## Run

`node server.mjs` (or `Start Cash Portfolio.cmd`), then open http://127.0.0.1:8766/

## Built with

Node.js server, vanilla JavaScript on the shared UI.

## Related repos

| Repo | Relation |
| --- | --- |
| [or1ns-web-hub](https://github.com/or1n/or1ns-web-hub) | umbrella: links every repo as a submodule |
| [or1ns-web-hub-shared](https://github.com/or1n/or1ns-web-hub-shared) | used by this repo |
| [or1ns-web-hub-msclassic-wiki](https://github.com/or1n/or1ns-web-hub-msclassic-wiki) | used by this repo |

## Thanks and credits
Open source. This project takes no credit for any dataset: it only gathers what players can already see, to help players and to learn. Thanks to [cozy.markets](https://cozy.markets/), [meso.watch](https://meso.watch/), [meowdb](https://meowdb.com/msclassic), [msclassicfashion.com](https://msclassicfashion.com/), [maplestory.io](https://maplestory.io/), [kerning.gg](https://kerning.gg/), [henesys.gg](https://henesys.gg/) and [OSMLib](https://osmlib.com/), and to Nexon for MapleStory.

## Data and privacy

This repo holds methods (code, algorithms, parsers, tests). Personal data (saved profiles, holdings, databases, raw captures of other sites) stays on the PC and is never committed.

## Saving changes

From the umbrella repo: `node scripts/sync.mjs "what changed"` checks only the changed files, runs the tests (`node tests/portfolio.test.mjs`), refuses private-looking files, commits and pushes.
