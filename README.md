# Handoff Card 0.1: reference implementation (work in progress)

Standard: `../SPEC.md` · plan: `../plan.md`. Local repo, no remote yet.

| Path | What |
|---|---|
| `src/` | data model in plain ES modules, no dependencies, browser and Node: `card.js` (HC-1, HC-2, HC-19 versions, rows, chain), `jcs.js` (RFC 8785), `hash.js`, `messages.js` (descriptor and bridge messages), `exchange.js` (export/import, HC-20), `store.js` (IndexedDB and in-memory) |
| `schema/` | JSON Schema 2020-12 for the card and the bridge messages |
| `test/` | unit tests (`node:test`); `test/browser/` checks the IndexedDB store in real browsers |
| `probe/` | step 1 probe of the embed binding; result in `docs/probe.md` |
| `docs/spec_notes.md` | places where SPEC and the build disagree (N1-N8 are in SPEC 0.1.1; N10-N16 new) |
| `src/consent.js`, `src/host.js`, `src/peer.js` | row consent and grants, the composed request (HC-10), "what each site saw"; card host side of the bridge (embed); peer binding hooks |
| `host/` | the card host H (static): card page (rows, locks, add, delete, export/import, what each site saw), `hc/0.1/bridge.html` (consent window), `hc/0.1/handoff.js` (the one-line component), `assistant.html` (case assistant, peer binding), `runtime/` (A150 runtime 588a6b1 with a small patch, `runtime/HANDOFF_PATCH.md`), `_headers` |
| `demo/` | `servis` (S, embed binding, made-up repair shop), `poradna` (P, peer agent network with a `handoff` descriptor), `dily` (D, only a further hop of P) |
| `serve.py` | the four local origins H, S, P, D with their headers |
| `e2e/walkthrough.py` | the scenario in a real browser (probe REAL flags), checks + screenshots to `docs/shots/` |

Run the unit tests (portable Node, no install): `test.cmd`
Or, with Node on PATH: `npm test`
Browser store check (Playwright): `python test/browser/run_idb.py`
Probe: `python probe/run_probe.py --headful-check > probe/results.json`
Demo by hand: `python serve.py`, then open http://127.0.0.1:8701/ (load the demo case), http://127.0.0.2:8702/ (the shop) and http://127.0.0.1:8701/assistant.html
Walkthrough with checks: `python e2e/walkthrough.py [--browser msedge|chromium] [--phone]` (result in `docs/walkthrough_*.json`)
Deploying H later: copy `src/` to `host/lib/` (pages import `/lib/...`; `serve.py` maps it).
