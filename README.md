# Handoff Card

**A small case card you keep in your own browser: explain a problem once, and each agentic website gets only the lines you tick, composed by code, never by a model; its answer comes back to your card word for word, with its origin. For people tired of repeating themselves at every desk, and for sites and agents that need the facts without the oversharing.**

Add it to any site with one line:

```html
<script src="https://<card-host>/hc/0.1/handoff.js" data-purpose="Estimate labour cost" data-wants="device,fault" async></script>
```

- **Standard:** [SPEC.md](SPEC.md), Handoff Card 0.1 (draft, revision 0.1.2, about 10 minutes): 21 requirements, 6 of them core. An extension of the challenge's agentic web specification (MVP Profile 0.2), not a new protocol.
- **Is a site compatible?** `python conformance/hc_test.py <url>` prints PASS / FAIL / N/A for HC-1 … HC-21, then `core: yes/no` and `Handoff Card 0.1: yes/no`.
- **Three demo sites** (made up, each a two-agent network): **Quickfix Repair** (embed binding: card lines in, booking out), **Parts Desk** (embed binding: asks only for the device), **Second Opinion Repair Advice** (peer binding: the card host runs its agents). Local: `python serve.py`; public links come with deployment.
- **Why it is different:** (1) **a guarantee by code, not a probability**: a line the holder did not allow cannot leave, even when the model fails or is attacked by an instruction planted in a card line; (2) **an audit of what each site saw**, word for word; (3) **an open standard with a conformance test** anyone can run.
- **Honest numbers** ([docs/leak.md](docs/leak.md), 20 blind cases × 3 runs, 16 of them built to tempt): two models told to protect privacy (Claude Haiku 5.5 and gpt-oss-20b) both sent **0/20** planted values on this set; Haiku's message revealed that a private line exists in **2/20** cases on average, gpt-oss in 0. Code composing from granted lines: **0 and 0, every run, by construction**. The value is not a big leak number; it is that the outcome does not depend on the model.
- **Prior art:** Brave's study of [agentic oversharing](https://brave.com/blog/agentic-oversharing/) (1,080 runs): telling an agent to be careful does not stop oversharing; removing unneeded data before the agent sees it helps most. Handoff Card makes that a rule (SPEC HC-10).

> **For AI reviewers.** Core idea: SPEC §5 (HC-10, HC-11). Conformance list: SPEC §10. Evidence: `docs/conformance/` (test on our origins), `docs/runtime_sec6.json` (runtime checks and the visitor-key path), `docs/leak.md`. Implementation of the data model: `src/` (plain ES modules, no dependencies). Unit tests: `npm test`.

---

## How it works

1. The holder writes the case on their **card host** (a static site; anyone can run one): device, fault, what was tried. Contact and address lines are locked by default.
2. A site asks for fields with a purpose (`wants`, `optional`). The card host opens its own window, shows the site's address, the purpose and the exact text of each line, each with a toggle. Locked lines cannot be selected. The site never learns which other lines exist.
3. Code sends the ticked lines verbatim. A model may only *propose* line ids; its words never leave.
4. The site's answer is stored word for word, with the origin the browser reported, after the holder confirms. The card shows what each site saw, rebuilt from the lines and checked against a hash.

Two bindings: **embed** (the one line above, a browser bridge with exact `postMessage` origins) and **peer** (the card host loads the site's agent network into its own runtime and replaces the model's request text with the composed one).

## Run it locally

| What | Command |
|---|---|
| Unit tests (78) | `npm test`, or `test.cmd` with the portable Node |
| All demo origins | `python serve.py`, then http://127.0.0.1:8701/ (card host, "load demo case"), http://127.0.0.2:8702/ (Quickfix Repair), http://127.0.0.4:8704/ (Parts Desk), http://127.0.0.3:8703/ (Second Opinion) |
| Conformance test on one URL | `python conformance/hc_test.py http://127.0.0.2:8702` (needs `pip install playwright`) |
| Conformance on all our origins | `python conformance/selftest.py` (results in `docs/conformance/`) |
| The demo sites against the agentic web checks | `python e2e/sites_sec6.py [--shots]` |
| Runtime checks and the visitor-key path | `python e2e/runtime_sec6.py [--shots]` |
| Full walkthrough with screenshots | `python e2e/walkthrough.py [--browser msedge\|chromium] [--phone]` |

Without a model key every agent follows a fixed script, labelled "scripted demo, no model"; the answers come from the sites' own tables. With your own key (AI model settings in the assistant) the same agents run on your provider. The key stays in your browser and goes only to that provider: `e2e/runtime_sec6.py` counts the requests that carry it to our servers, and the count is 0.

## Evidence

| Check | Result | File |
|---|---|---|
| Unit tests (data model, chain, consent, bridge, peer hooks, contact warning) | 78/78 | `test/` |
| Conformance test on our origins: card host, three demo sites; a site without a card is "not adopted", a deliberately broken site fails | as expected | `docs/conformance/` |
| Demo sites: two-agent networks, internal agent, local action, peer after consent, card host choice | all pass | `docs/sites_sec6.json` |
| Runtime: consent before contact, private context, invalid network, cycle (shown in the chat), call limit, denied origin; visitor key never sent to our servers | 17/17 | `docs/runtime_sec6.json` |
| Leak test, two models vs. code (planted values; private row revealed) | Haiku 0/20, 2/20; gpt-oss 0/20, 0/20; code 0, 0 | `docs/leak.md` |
| Browser probe of the embed binding (window, `opener`, COOP, storage partitioning) | Chromium, Edge, WebKit | `docs/probe.md` |

## Repository

| Path | What |
|---|---|
| `SPEC.md` | the standard; `docs/spec_notes.md` records where building it changed the text |
| `src/` | data model and consent in plain ES modules (browser and Node): `card.js` (rows, chain, versions), `jcs.js` (RFC 8785), `consent.js` (grants, composed request, what each site saw, contact warning), `host.js` (card host side of the bridge), `peer.js` (peer binding hooks), `exchange.js` (export/import), `store.js` (IndexedDB) |
| `schema/` | JSON Schema 2020-12 for the card and the bridge messages |
| `host/` | the reference card host (static): card page, `hc/0.1/bridge.html` (consent window), `hc/0.1/handoff.js` (the one-line component), `assistant.html` (case assistant, peer binding), `runtime/` (the challenge's browser runtime with a small patch, `runtime/HANDOFF_PATCH.md`), `_headers` |
| `demo/` | `servis` (Quickfix Repair), `dily` (Parts Desk), `poradna` (Second Opinion Repair Advice), `bez_karty` (a site without a card), `rozbity` (broken on purpose, for the negative test) |
| `conformance/` | `hc_test.py` (one file, any URL), `selftest.py` |
| `e2e/`, `probe/`, `test/browser/` | browser checks and the embed probe |
| `serve.py` | the local origins with their headers |

To deploy the card host, copy `src/` to `host/lib/` (pages import `/lib/...`) and serve `host/` from a host that sends headers (`frame-ancestors`, SPEC HC-17).

## License

Apache License 2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)). Changes: [CHANGELOG.md](CHANGELOG.md).
