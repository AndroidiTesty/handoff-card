# Changelog

The data format version is `"hc": "0.1"` throughout. SPEC revisions are listed in `SPEC.md`.

## 1.7 (the demo desks speak only about the lines they got, 25 December 2026)

No change to the standard or to the data format (SPEC revision 0.1.6).

- **Second Opinion answers from the lines it was given:** its script had one fixed sentence, so with only the fault ticked it still said "outlasted the steps already tried", with only the steps ticked it named a touch fault, and a "screen protector" among the steps turned a battery fault into a screen repair. Nothing had leaked (the line was never sent), but it read as if it had. Now the steps are mentioned only when they were shared, the fault is judged from the fault line alone, and without it the desk says that it needs it. With fault and steps ticked the answer is the same as before. Its cost table reads only the fault line too.
- **Quickfix Repair's agents** pick the job from the fault line alone, as its page already did. **Parts Desk's agents** ask for the device when nothing was shared instead of looking up nothing.
- **"Don't share" and "Don't contact":** the case assistant says that the desk was not asked; before, it said that the desk had answered.
- The scripted demo model can choose a reply by what a tool said (`result`, `host/runtime/HANDOFF_PATCH.md`). The instructions for a real model say the same rules.
- Checks: four new unit tests (96/96; all four fail on 1.6), `e2e/assistant_path.py` 14/14 (11/14 on 1.6: 22 of 30 combinations wrong) with every combination of ticked lines on two cards, `e2e/sites_sec6.py` 23/23. `assistant_path.py --help` only prints the help.
- Deployed on the five public origins (Cloudflare Pages) and checked there: `e2e/assistant_path.py` 14/14 with mouse and keyboard, desktop and 390 px, hc_test "Handoff Card 0.1: yes" on all five, walkthrough 31/31 on Edge desktop and phone, sites 23/23, runtime 17/17 (`docs/public/`); the organiser's checker `--scripted-only`: Result PASS on all five.

## 1.6 (the assistant's hand-off shows its result, 25 December 2026)

SPEC revision 0.1.6 (HC-8: no row starts selected); the data format does not change.

- **The card page tells the truth at once:** after "Add to my card" in the case assistant on `/`, the new line and "What each site saw" appear on the same page without a reload. Before, only other tabs were told (a `BroadcastChannel` does not deliver to its own page), and they were told before the card was written.
- **No red error when you did nothing wrong:** the demo advice desk (Second Opinion) passed the visitor's lines on to Parts Desk, against its own instructions, and our check refused it on screen. The desk now answers a Handoff Card from its lines alone and, on its own page, asks Parts Desk in its own words. The check is unchanged: a partner that does pass card lines on is still refused, and you still see it (`e2e/assistant_path.py`).
- **The consent window opens with nothing ticked (HC-8):** the holder ticks every line, the ones the site wants included. "Share" with nothing ticked says so and sends nothing. `hc_test.py` now fails a card host that ticks lines in advance.
- **A partner's own question to another site** can be answered: the hand-off window closes so that it no longer covers the question in the chat (met only with a real model).
- New browser check `e2e/assistant_path.py` (mouse, keyboard, 390 px); on 1.5 it fails, on 1.6 it passes. Two new unit tests (92/92).
- Deployed on the five public origins (Cloudflare Pages) and checked there: `e2e/assistant_path.py` 11/11 with mouse and keyboard, desktop and 390 px, hc_test "Handoff Card 0.1: yes" on all five, walkthrough 31/31 on Edge desktop and phone, sites 21/21, runtime 17/17 (`docs/public/`); the organiser's checker `--scripted-only`: Result PASS on all five.

## After 1.5 (on main and deployed 23 December 2026, no own tag; part of 1.6)

No change to the data format or to the requirements; SPEC revision stays 0.1.5.

- **Further hops:** a released row passed on with invisible characters in place of its spaces is refused too (`src/peer.js`, new unit test; unit 90/90).
- **Try to break it:** two steps in README that a reader can repeat on the live sites, with what they should see.
- **Demo case:** README, `/llms.txt` and `/agents.md` no longer send a first visitor to a button that is not shown; since 1.4 the demo case is already on the card.
- **Local server:** `serve.py` queues more connections, so a page opened locally no longer loses a script now and then.
- **SPEC §3.1** says that the card's `title` is not covered by any hash. README names SPEC revision 0.1.5.

## 1.5 (first screen and small fixes, 20 December 2026)

SPEC revision 0.1.5 (the further-hop check also ignores letter case and invisible characters); the data format does not change.

- **Message box in the first screen:** on `/` at 1366×900 the chat's message box and Send now sit above the fold (they were about 140 px below it): the "More sites" line moved under the card and the assistant, the assistant's notes are shorter, and the chat box is 360 px high on wide screens (460 px when stacked, 420 px on a phone).
- **One sentence about the model:** without a key `/` says once "Works without a key (a scripted demo answers); paste your own API key … and a real model answers", instead of three notes. The runtime's orange "MOCK LLM" badge is hidden on `/` only (the runtime is unchanged and `/assistant.html` keeps it); with the visitor's key the note goes and the badge says "live model (your key)".
- **Further hops (D2):** a released row passed on in other letter case or with a zero-width space, soft hyphen or other invisible format character is refused too (`src/peer.js`, new unit test; a reworded row is still outside what code can see, SPEC §9).
- **Guesthouse partners:** README says that the organiser's guesthouse names two partner sites on `localhost`, which do not run publicly; we keep the organiser's files unchanged.
- Tidy-up: `docs/public/stage_one.txt` in English with the card host's real status, README pictures from the deployed origins, `test.cmd` needs Node on PATH (no fallback path), NOTICE explains the two GitHub organisation names.
- Organiser's checker `--local-site --scripted-only`: Result PASS (P1, P3, P5, P6 PASS; P2 and P4 INFO; S2 WARN for http on this computer). hc_test H 21/21 and S 5/5, unit 89/89 (one new), walkthrough 31/31 Edge desktop and phone, sites 21/21.
- Deployed on the five public origins (Cloudflare Pages) and checked there: hc_test "Handoff Card 0.1: yes" on all five, walkthrough 31/31 on Edge desktop and phone against the deployed origins (`docs/public/`, pictures in `docs/shots/public/`).

## 1.4 (assistant on the card page, 20 December 2026)

No change to the standard or to the data format. From the organiser's checker (`check_site.mjs` at agentic-web 588a6b1), which opens only `/` in a fresh browser and does not follow links: v1.3 failed P1 page.runs there.

- **Case assistant on `/`**, next to the card (below it on a phone): the same runtime and hand-off dialogs as `/assistant.html` (now both use `host/assistant-boot.js`); no iframe, so `refuseFramed()` (HC-17) stays on every page. `/assistant.html` still works on its own.
- **Demo case on the first visit:** a browser with no card gets the demo case (Acme Phone 7) once; a card that is there is never replaced, and after "Delete this card" the page stays empty until the holder chooses.
- **Key field in view:** the runtime's AI model settings (`#ns-key`, `#ns-apply`) are open on `/`, with a line saying a scripted demo answers without a key and where the key goes.
- **Chat stays in its box:** on `/` the chat no longer runs past its slot, so Send and New chat do not cover the AI model settings row (on a phone the buttons wrap to a second line).
- The e2e scripts accept the demo case already loaded. Organiser's checker `--local-site --scripted-only`: Result PASS (P1, P3, P5, P6 PASS; P2 and P4 INFO; S2 WARN for http on this computer). hc_test H 21/21 and S 5/5, unit 88/88, walkthrough 31/31 Edge desktop and phone, sites 21/21, as on v1.3.
- Deployed on the five public origins (Cloudflare Pages) and checked there: hc_test "Handoff Card 0.1: yes" on all five, walkthrough 31/31 on Edge desktop and phone against the deployed origins (`docs/public/`).

## 1.3 (phone card, links back, notes for agents, 20 December 2026)

No change to the standard or to the data format.

- **Card on a phone:** below 600 px each line of the card is a block (id, field, lock and delete on top, the text across the full width, who wrote it below); before, the text column was two to four letters wide.
- **Wording:** a site adopts Handoff Card with one line and one public file (10 lines), the same everywhere (README, card host, index page).
- **Links back:** each demo site links to the card host and to this repository.
- **`/llms.txt` and `/agents.md`** on the card host: what it is, how to try it, where the SPEC and `hc_test.py` are (served as `text/plain` and `text/markdown`).
- **Walkthrough** accepts the bridge window at `/hc/0.1/bridge` (Cloudflare Pages drops `.html`), so it passes on the deployed origins too.

## 1.2.1 (deployment, 20 December 2026)

No change to the standard or to the code of the card host and the sites. Deployed on five origins (Cloudflare Pages), checked there.

- **`python build.py --public`** builds the folders for the origins in `deploy/public_origins.json`; every demo folder now carries its own `_headers` (CORS, COOP for Quickfix Repair), so the headers are part of the build, not a hand setting on the host.
- **`HC_PUBLIC=1`** runs `e2e/sites_sec6.py` and `e2e/runtime_sec6.py` against the deployed origins; results in `docs/public/` (conformance test on the five origins, sites 21/21, runtime 17/17, Stage One 4/4).
- Found on deployment: Cloudflare Pages answers the default `Python-urllib` agent with 403 and serves `bridge.html` as `/bridge`; the e2e check names its client and accepts both.

## 1.2 (draft, 20 December 2026)

From the second review (findings M1 to M4) and the product owner proxy's second round. SPEC revision 0.1.4.

- **Further hops (M1):** a multi-line line passed on word for word as the peer received it (indented), or one of its lines alone, is now refused; the check folds white space and line breaks. v1.1 let both through (the reviewer's probe); unit test in `test/peer.test.js`.
- **Demo case has a time line (M2):** the guesthouse in `adopters/` now gets a line from the demo case alone, and the one-line component shows the received lines as text under its button (`data-show-lines="no"` hides them).
- **"Remember" covers one purpose (M3):** the same fields for another purpose open the dialog again (HC-9).
- **Every line from a file is marked (M4):** holder lines too ("came in a file"), on the card, in the dialog and for models (HC-20).
- **Consent window:** the `why` from the site's `/.well-known/handoff-card.json` is shown at each field even when the page has only the one-line component; a field the site asks for that the card has no line for is shown as "not on your card" (the site is still not told).
- **Card table:** times in the reader's own format, ISO in the tooltip.
- U+0085, VT and FF also count as line breaks in the peer template (§5).
- Unit tests 88; walkthrough 31 checks, desktop and phone.

## 1.1 (draft, 20 December 2026)

From the first review (findings N1 to N9) and the product owner proxy's first round (Z1 to Z4). SPEC revision 0.1.3.

- **"Remember" covers only what was granted (N1).** After "remember", a request for a new field, or one that would offer a line the dialog did not show then, opens the dialog again; embed and peer binding. SPEC HC-9 says it as a MUST, `hc_test.py` checks it, and the old rule fails that check (`docs/conformance/remember_negative.txt`).
- **A site we did not write (N2):** the challenge organiser's guesthouse example in `adopters/`, Apache-2.0 with NOTICE, plus one `<script>` line and `/.well-known/handoff-card.json` (10 added lines); `hc_test.py` 5/5 PASS.
- **Card host first minute (N3, Z3, Z4):** intro with a 60-second path and links to all sites; no card yet → the consent window offers the demo case or a new card and shows the request again; "what each site saw" in plain lines, what stayed with you, exact text and fingerprint behind a toggle; "Lock"/"Unlock" as actions.
- **Leak test in the repository (N4):** cases, meter, scripts and runs of all three arms with SHA-256 hashes in `docs/leak/`.
- **Imported site lines are marked (N5)** "came in a file, address not checked", on the card, in the dialog and for models (HC-20).
- **Peer template (N6):** a line break in a line continues with two spaces, so a line cannot forge a header or a `field:` line.
- **`why` shown in the dialog (N7).**
- **Hygiene (N8):** an answer only after a request released lines (HC-18); at most 32 fields per request; no bidirectional or invisible characters in purpose or `why`; URL field tags only `http`, `https`, `urn`; `script-src 'self' blob:` in the card host CSP.
- **Deploy anywhere (N9):** `build.py` makes one static folder per site and swaps the origins; `serve.py --dist` serves them as they are; `test.cmd` uses Node from PATH.
- **README (Z1, Z2):** first screen in one sentence with the consent window and the card; "Add it to your site" in three steps (line, public file, using the lines); `playwright install chromium`; `hc_test.py` defaults to Chromium.
- Unit tests 85; walkthrough 28 checks, desktop and phone.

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
