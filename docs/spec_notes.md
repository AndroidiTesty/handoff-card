# SPEC 0.1: places where the spec and the build disagree

Status: N1–N8 are in SPEC revision 0.1.1, N10–N21 in revision 0.1.2 (`../SPEC.md`, task #4271). N9 and N19 concern the test and the demo, not the SPEC text.

Task #4264 (steps 1 and 3). SPEC.md is not changed here. Each note gives the conflict, the evidence, what the code does now, and suggested wording for whoever edits SPEC.

## N1 · `prev` over the whole previous row breaks on allowed changes (HC-2)
- **SPEC §3.1:** `prev` = sha256 of the RFC 8785 canonical JSON "of the previous row". The same section allows **deletion** (text becomes `""`, `deleted: true`), §3.3 allows **lock/unlock**, and §3.1 says "the holder may **relabel** freely". Each of these changes the previous row's canonical JSON, so the next row's `prev` no longer matches and the card fails the chain check (HC-20 import, HC-19).
- **Code:** `prev` covers a *chain view* of the previous row: `{id, issuer, issued, sha256, prev, truncated}` (`src/card.js` `CHAIN_MEMBERS`). Text stays bound through `sha256`. Tests: `hc2.test.js` "deletion … still verifies" and "locking … keep the chain valid".
- **Cost:** relabelling `field` is not tamper-evident. Neither are unknown extension members (they are outside the view).
- **Suggested text:** "`prev` SHOULD be the sha256 of the canonical JSON (RFC 8785) of the previous row restricted to `id`, `issuer`, `issued`, `sha256`, `prev` and `truncated`."

## N2 · A deleted row's sha256 no longer matches its text (HC-2 vs HC-19)
- HC-2 keeps `sha256` on deletion with `text: ""`. HC-19 requires failing closed on "a row whose `sha256` does not match".
- **Code:** a row with `deleted: true` must have `text === ""`, and its text hash is not checked. The row stays in the chain.
- **Suggested text (HC-19):** "… a row whose `sha256` does not match its `text` (rows with `deleted: true` and empty `text` excepted) …"

## N3 · Import: "show the holder before accepting" vs fail closed (HC-20 vs HC-19)
- HC-20 says import must "show the holder any row that fails before accepting it", which reads as if the holder can still accept. HC-19 says a bad hash fails closed.
- **Code:** `importCard` never accepts a card with a failing row. It returns `failingRows` (index and id) and the errors, so the card host can show them. There is no override in 0.1.
- **Suggested text:** "… and show the holder every row that fails; a card with a failing row MUST NOT be imported."

## N4 · Request ids in the examples are too short (HC-18)
- HC-18 asks for at least 96 bits. The SPEC examples use `q_91c2` (16 bits). SPEC gives no format.
- **Code:** request id = base64url, 16–128 characters (`src/messages.js` `REQUEST_ID`). `newRequestId()` makes 128 bits (22 characters).
- **Suggested:** define the format in §7.2 and replace the examples with a 22-character id.

## N5 · COOP: the SPEC forbids too little (§7.2) [probe]
- SPEC: "the bridge page MUST NOT send `Cross-Origin-Opener-Policy: same-origin`".
- **Probe** (`docs/probe.md`), in Chromium 153, Edge 159 and WebKit 26.6:
  - `same-origin-allow-popups` on the bridge also cuts `window.opener`.
  - `COOP: same-origin` on the *requesting page* breaks the bridge too.
  - `same-origin-allow-popups` on the requesting page works.
- **Suggested text:** "The bridge page MUST NOT send a `Cross-Origin-Opener-Policy` other than `unsafe-none`. A requesting page MUST NOT send `same-origin`; `same-origin-allow-popups` is compatible."

## N6 · Opening without a gesture fails silently [probe]
- Real Chromium and Edge return `null` from `window.open` outside a click. SPEC says the window is "opened by a user gesture" but says nothing about the failure.
- **Suggested (component, §7.2):** "The component MUST call `window.open` synchronously in the holder's click handler. If it returns `null`, it MUST show the holder a button to try again and MUST NOT retry on its own."

## N7 · The bridge messages and handshake are not specified (§7.2)
- SPEC names `request`/`append`, but gives no message shapes, no `type` member, no ready signal, and does not say how the bridge learns which origin to answer. HC-7 names only `status: "none"`.
- **Code and probe:**
  - Messages `ready`, `request`, `response` (`status` `ok` or `none`), `append` and `append-result`, each with `hc`, `type` and `request` (`schema/messages.schema.json`, `src/messages.js`).
  - The requesting origin travels in the bridge URL (`?site=`). The bridge uses it only as the `postMessage` target and as the expected `event.origin`; provenance comes only from `event.origin`.
- **Suggested:** add a short normative table of messages to §7.2, as in `schema/messages.schema.json`.

## N8 · Log decision naming (§3.4)
- The prose says "allow, partial allow, decline". The example shows `"allow"`, and no value is given for a partial allow.
- **Code:** `decision` ∈ `allow | partial | decline`.

## N9 · Note for plan step 8, not the SPEC
Playwright's default Chromium flags turn off storage partitioning and popup blocking. A conformance test run with those defaults gives false passes. Details are in `docs/probe.md`.

# Steps 4-6 (task #4267): what the build does where SPEC 0.1.1 is silent or differs

N1-N8 are now in SPEC 0.1.1. These notes are new; SPEC is not changed for them.

## N10 · Log members that let "what each site saw" be rebuilt (HC-5)
- HC-5 asks to show the exact text each origin received. Keeping a copy of that text in the log would keep a deleted row's text alive (HC-2 says deletion removes the content).
- **Code:** each log entry also records `binding` (`embed` or `peer`), `purpose` (one line) and, for the peer binding, `network`. The panel rebuilds the sent text from the rows (`src/consent.js` `sentText`) and checks it against `sent_sha256`, which is the sha256 of that exact text (embed: RFC 8785 JSON of `[{field, text}]`; peer: the composed request). A row deleted since shows as `[deleted]` and the entry as not verifiable.
- **Suggested:** name these three members in §3.4 and define `sent_sha256` as the hash of the exact outgoing text.

## N11 · allow vs partial (§3.4)
- **Code:** `allow` = every selectable row whose field the site *wants* was released; `partial` = something was released but not all of that; `decline` = nothing. Optional rows do not change the value.

## N12 · Peer binding: one dialog, but contact comes before the row list (§4.2)
- SPEC wants one dialog "Load *network* from *origin*? It will see: [rows]". The rows to offer come from the peer's `handoff` descriptor, which is in its manifest, and [AW] says consent comes before contact. Both cannot hold in one step.
- **Code:** one dialog with two stages. Stage 1 names origin and network and says nothing from the card is sent; on "Continue" the runtime reads the peer's public files (manifest, network). Stage 2, in the same dialog, shows purpose and rows. Declining at either stage sends no card line; a decline at stage 2 is logged.
- **Suggested:** "… SHOULD be one dialog in two steps: contact (no card data), then rows."

## N13 · Peers that publish no descriptor; private context
- **Code:** a peer network without a valid `handoff` descriptor gets nothing from the card host's assistant (fail closed, visible error). The card host hands a peer no private context at all; the optional `handoff` field of HC-12 is not sent.

## N14 · Further hop is checked by text match only (§4.2)
- **Code:** a call made by a peer network is refused when its text contains the Handoff header or any released row text verbatim (6+ characters). A peer model that rewords a row is not caught; SPEC §9 "Leakage" already says code cannot see inside text.

## N15 · Framing on hosts without headers (HC-17)
- GitHub Pages cannot send `frame-ancestors` (Radek, `../hosting.md`); a `<meta>` CSP cannot carry it.
- **Code:** `serve.py` and `host/_headers` send the header; every card host page also refuses to render when `window.top !== window` (belt and braces). The SPEC requirement stays the header; the card host should be deployed where headers work.

## N16 · Smaller points
- The embed response carries `{field, text}` per row, no row ids (the site does not need them).
- An `append` is accepted once per request.
- The demo site S does not yet let the holder enter another card host (§7.2 "MUST let the holder enter another"): plan step 7. Done in step 7, see N17.

# Step 7 (task #4269): the three demo sites

## N17 · Choosing the card host (§7.2 "MUST let the holder enter another")
- **Embed binding (S, D):** the component shows "Card host: <origin> (suggested by this site) · use another card host". The holder types an origin; the component reads that origin's `/.well-known/handoff-card.json`, requires `host.hc` to contain `"0.1"` and a `host.bridge` on the same origin, keeps the choice in the site's `localStorage` (`hc.cardHost`) and from then on opens *that* host's bridge and checks `event.origin` against it. "Suggested" goes back. Only the bridge moves: the component script itself still comes from the site's suggested host.
- **Peer binding (P):** the site's page names a default card host, lets the holder enter another (checked the same way) and opens that host's case assistant.
- **`.well-known`:** the demo sites publish `"card_host": {"default": "<origin>", "holder_may_choose": true}`. SPEC §7.2 names no member for the suggestion. **Suggested:** an optional `card_host` member with these two keys.
- **Checked:** `e2e/sites_sec6.py` switches S to a second card host H2 (same code, another origin, no card): the window opens on H2 and nothing is shared; the choice survives a reload.

## N18 · A peer's own actions when a card host loads it
- [AW] gives a partner network only the actions its own action bridge shares. P (`repair_costs`) and D (`read_catalog`) share one read-only action each through `bridge/action-bridge.html` (`callerOrigins: ["*"]`, a fixed table, nothing private), so the peer's triage still has its grounded capability when the card host runs it. Without the bridge the runtime asked the holder to open the peer's window.
- The card lines never reach these actions unless the peer's own agent passes them; SPEC §4.2 "per hop" covers further *networks*, not a peer's own actions on its own origin.

## N19 · Scripted demo model (plan §6, the path without a key)
- The runtime's generic mock answered "(mock summary) Based on the tools I consulted: …". Each demo agent now carries `x-scripted` (tool calls in order, answer templates). Used only with the `browser://mock` router; a real model ignores it. The answers come from the sites' fixed tables, so the scripted path shows what the sites compute, not what a model would say. Patch: `host/runtime/HANDOFF_PATCH.md`.

# Step 8 (task #4269): the conformance test

## N20 · Test hooks: what `hc_test.py` needs from a card host
- SPEC §10 promises "one script, pointed at any URL". A requesting site and the card host's public files can be tested with no help (they are a protocol). The card host's *holder* side cannot: the test must import a card with canary lines and answer consent dialogs, and SPEC defines no machine interface for that.
- **Code:** `hc_test.py` drives the card host through the element ids of the reference card host: card page `#import` (file input), `#export`, `#saw`, `#errors`; consent window `input[data-row]`, `#hc-share`, `#hc-decline`, `#hc-origin`, `#hc-purpose`; answer `#hc-answer`, `#hc-add`, `#hc-skip`; assistant (runtime role) `#ns-input`, `#ns-send`, `#hc-contact-allow`, `#hc-box`, the runtime's `window.__nsweb.trace`. A card host without them gets **N/A, not PASS** for those checks, and `/.well-known` can name its assistant as `host.assistant`.
- **Suggested:** an informative appendix "Test hooks" listing these ids, so another card host can opt in to the full test.

## N21 · What the test does not prove
- HC-12 forwarding (a further network named in an allow rule) and HC-19 "a destination without a grant" are checked only as far as our runtime shows them (no private context to the peer; a second hand-off asks again).
- HC-15 in the peer binding is N/A: the answer comes back on the runtime's tool-result path, there is no separate transport that can be lost.
- HC-16 "exact target origin": seen from outside as "a window opened for another origin delivers nothing to us and ignores us"; a component that posts to `"*"` is caught only if it also accepts forged answers (the broken site X does both).
- The opaque-origin check of a component uses a sandboxed frame; a `file://` page is not opened (Playwright's `file://` has other rules).

# v1.2 (task #4278): second review, SPEC 0.1.4

## M1 · Further hop after the §5 line-break rule
- Since 0.1.3 a multi-line row reaches the peer with its continuation lines indented, so a peer forwarding it word for word no longer matched the raw row text. The check now folds runs of white space and line breaks to one space and compares the whole row and each of its lines (at least 6 characters each). Still textual: a reworded row passes (§9).

## M3 · "Remember" and the purpose
- A remembered choice also records the purpose (white space folded). The same fields for another purpose ("Sell to advertisers") open the dialog again. Chosen over a sentence saying the purpose is outside the scope: the holder agreed to a reason, not only to fields.

## M4 · Holder lines in a file
- Import marks every row `imported`, not only site rows: a file can carry a holder line such as "From your bank: call ...". The card host shows it as "you · from a file", models see "holder (came in a file)". Cost: a holder who moves their own card sees the mark on their own lines, which is true.

## `why` with a one-line component, fields not on the card
- The one-line component sends only field names. It now reads its own origin's `/.well-known/handoff-card.json` and, for the request with the same `purpose` and no `network`, adds each field's `why`. A site without the file works as before.
- The consent view lists the fields the request names that the card has no line for; the window shows them as "not on your card". Nothing about them goes to the site (HC-7).

# v1.6 (task #4779): SPEC 0.1.6

## HC-8 · Nothing ticked in advance
- Up to 0.1.5 the rows a site *wants* started selected. That let the site's request decide the default, and one press of "Share" sent lines the holder had not touched. Now every row starts unselected; "asked for", "optional" and "suggested by your assistant" are labels only.
- "Share" with nothing ticked and no note does not answer the site; the dialog asks the holder to tick a line or press "Don't share". When there is no line that could be ticked, it answers "none" as before (HC-7).
- "Remember for this origin" (HC-9) is unchanged: it covers lines the holder ticked before.
