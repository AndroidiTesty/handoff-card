# Handoff Card 0.1: reference implementation (work in progress)

Standard: `../SPEC.md` · plan: `../plan.md`. Local repo, no remote yet.

| Path | What |
|---|---|
| `src/` | data model in plain ES modules, no dependencies, browser and Node: `card.js` (HC-1, HC-2, HC-19 versions, rows, chain), `jcs.js` (RFC 8785), `hash.js`, `messages.js` (descriptor and bridge messages), `exchange.js` (export/import, HC-20), `store.js` (IndexedDB and in-memory) |
| `schema/` | JSON Schema 2020-12 for the card and the bridge messages |
| `test/` | unit tests (`node:test`); `test/browser/` checks the IndexedDB store in real browsers |
| `probe/` | step 1 probe of the embed binding; result in `docs/probe.md` |
| `docs/spec_notes.md` | places where SPEC and the build disagree |

Run the unit tests (portable Node, no install): `test.cmd`
Or, with Node on PATH: `npm test`
Browser store check (Playwright): `python test/browser/run_idb.py`
Probe: `python probe/run_probe.py --headful-check > probe/results.json`
