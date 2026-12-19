# Handoff Card 0.1: reference implementation (work in progress)

Standard: `../SPEC.md` · plan: `../plan.md`. Local repo, no remote yet.

**Is a site Handoff Card compatible? One command:**

    python conformance/hc_test.py https://the-site.example

It prints `HC-1` … `HC-21` as PASS / FAIL / N/A with the reason, then `core: yes/no` and `Handoff Card 0.1: yes/no`; a site without `/.well-known/handoff-card.json` is "not adopted" (exit 2). It runs a real browser with popup blocking and storage partitioning on (Python + `pip install playwright`). Our own origins: `python conformance/selftest.py` (H, S, D, P conform; the site without a card is "not adopted"; the broken site fails).

| Path | What |
|---|---|
| `src/` | data model in plain ES modules, no dependencies, browser and Node: `card.js` (HC-1, HC-2, HC-19 versions, rows, chain), `jcs.js` (RFC 8785), `hash.js`, `messages.js` (descriptor and bridge messages), `exchange.js` (export/import, HC-20), `store.js` (IndexedDB and in-memory) |
| `schema/` | JSON Schema 2020-12 for the card and the bridge messages |
| `test/` | unit tests (`node:test`); `test/browser/` checks the IndexedDB store in real browsers |
| `probe/` | step 1 probe of the embed binding; result in `docs/probe.md` |
| `docs/spec_notes.md` | places where SPEC and the build disagree (N1-N8 are in SPEC 0.1.1; N10-N16 new) |
| `src/consent.js`, `src/host.js`, `src/peer.js` | row consent and grants, the composed request (HC-10), "what each site saw"; card host side of the bridge (embed); peer binding hooks |
| `host/` | the card host H (static): card page (rows, locks, add, delete, export/import, what each site saw), `hc/0.1/bridge.html` (consent window), `hc/0.1/handoff.js` (the one-line component), `assistant.html` (case assistant, peer binding), `runtime/` (A150 runtime 588a6b1 with a small patch, `runtime/HANDOFF_PATCH.md`), `_headers` |
| `demo/` | three made-up demo sites, each with a two-agent network, `agent-manifest.json` and `/.well-known/handoff-card.json`: `servis` (S, Quickfix Repair: one-line embed + `repair_desk`/`scheduler`, `book_technician` and `read_booking`), `dily` (D, Parts Desk: one-line embed + `parts_desk`/`catalog_clerk`, `read_catalog`; also a further hop of P), `poradna` (P, Second Opinion Repair Advice: peer binding, `repair_advice`/`triage`, `repair_costs`); `bez_karty` (N, a site that has not adopted) and `rozbity` (X, broken on purpose for the negative test) |
| `conformance/` | `hc_test.py` (the conformance test, one file, any URL) and `selftest.py` (runs it on our origins; results in `docs/conformance/`) |
| `serve.py` | the local origins H, S, P, D, H2 (a second card host), X and N with their headers |
| `e2e/walkthrough.py` | the scenario in a real browser (probe REAL flags), checks + screenshots to `docs/shots/` |
| `e2e/sites_sec6.py` | the three demo sites against [AW] §6, locally (result `docs/sites_sec6.json`) |

Run the unit tests (portable Node, no install): `test.cmd`
Or, with Node on PATH: `npm test`
Browser store check (Playwright): `python test/browser/run_idb.py`
Probe: `python probe/run_probe.py --headful-check > probe/results.json`
Demo by hand: `python serve.py`, then open http://127.0.0.1:8701/ (load the demo case), http://127.0.0.2:8702/ (the repair shop), http://127.0.0.4:8704/ (the parts shop), http://127.0.0.3:8703/ (the advice site) and http://127.0.0.1:8701/assistant.html. Without a model key every agent follows a fixed script ("scripted demo, no model"); the answers come from the sites' own tables.
Conformance against the running demo: `python conformance/hc_test.py http://127.0.0.2:8702` (any of the origins above)
§6 of the demo sites: `python e2e/sites_sec6.py [--shots]`
Walkthrough with checks: `python e2e/walkthrough.py [--browser msedge|chromium] [--phone]` (result in `docs/walkthrough_*.json`)
Deploying H later: copy `src/` to `host/lib/` (pages import `/lib/...`; `serve.py` maps it).
