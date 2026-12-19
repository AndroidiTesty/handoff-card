# Changelog

The data format version is `"hc": "0.1"` throughout. SPEC revisions are listed in `SPEC.md`.

## 0.1.0 (draft, 19 December 2026)

First version, built in steps 1 to 11 of our plan.

- **Standard:** `SPEC.md` revision 0.1.2 (21 requirements, 6 core); `docs/spec_notes.md` records every place where building it changed the text (N1–N21).
- **Data model** (`src/`, `schema/`): rows with SHA-256 and a `prev` chain (RFC 8785), locks, deletion that keeps the chain, export and import that refuse a failing row, IndexedDB store.
- **Consent and composition:** per-row consent with exact text, grants per request and destination, the outgoing request composed by code (HC-10), model proposals as ids only, "what each site saw" checked against `sent_sha256`, contact warning for phone, e-mail and street addresses including the European "Street 12, Town" and postal-code order.
- **Embed binding:** the one-line component `hc/0.1/handoff.js` and the consent window `hc/0.1/bridge.html` with exact `postMessage` origins; the holder can choose another card host.
- **Peer binding:** the challenge's browser runtime with a small patch (`host/runtime/HANDOFF_PATCH.md`): row dialog after contact consent, composed request, answer written verbatim, further hops refused when they carry card lines; a cycle is now also shown in the chat.
- **Demo:** card host, three made-up demo sites with two-agent networks, a site without a card and a deliberately broken site; a scripted demo model for the path without a key.
- **Tests and evidence:** 78 unit tests; `conformance/hc_test.py` for any URL; browser checks of the demo sites and of the runtime (consent, private context, limits, the visitor-key path); the leak test (`docs/leak.md`).

Not yet: public deployment of the card host and the demo sites.
