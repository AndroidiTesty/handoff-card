# Handoff Card: notes for AI agents and reviewers

**What it is.** An open standard (Handoff Card 0.1, draft) on top of the challenge's agentic web specification (MVP Profile 0.2). A person keeps their case as lines on a card host. A site asks for fields with a purpose; the card host opens its own window with the site's address, the purpose and the exact text of each line. Only ticked lines leave, composed by code, never written by a model. The site's answer is stored on the card word for word with the origin the browser reported.

**What you can rely on.**
- A line the holder did not tick cannot leave, even if a model is attacked by an instruction planted in a card line (SPEC HC-10, HC-11).
- Locked lines (contact, address by default) are never offered.
- "What each site saw" on the card is rebuilt from the lines and checked against `sent_sha256`.

**How to try it.**
1. https://handoff-card.pages.dev/ : on a first visit a demo case (Acme Phone 7) is already on the card.
2. https://handoff-quickfix.pages.dev/ : "Use my Handoff Card", tick, share.
3. Back on the card: "What each site saw".

**How to check a site.** From the repository: `python conformance/hc_test.py <url>` (needs Playwright with Chromium). It ends with `core: yes/no` and `Handoff Card 0.1: yes/no`. Each site publishes `/.well-known/handoff-card.json`; this card host publishes its own at https://handoff-card.pages.dev/.well-known/handoff-card.json.

**Where to read.**
- SPEC: https://github.com/AndroidiTesty/handoff-card/blob/main/SPEC.md
- Conformance test: https://github.com/AndroidiTesty/handoff-card/blob/main/conformance/hc_test.py
- Evidence on the public origins: https://github.com/AndroidiTesty/handoff-card/tree/main/docs/public
- Code of the data model: `src/` (plain ES modules, no dependencies), unit tests `npm test`.
- Short version: https://handoff-card.pages.dev/llms.txt

**Rules for agents on this origin.** The card is the visitor's private data in their own browser. Do not read card lines for a site; ask through the site's `handoff_request` action, and the holder decides in the card host's window.
