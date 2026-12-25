# Handoff Card 0.1

Status: draft for discussion · revision 0.1.6, 25 December 2026 · Night Shift team
Builds on: *Minimum Viable Specification for a Worldwide Agentic Web*, MVP Profile 0.2 (6 November 2026), cited as **[AW]** with its section numbers. An extension of [AW], not a new protocol (Appendix A). Reading time: about 10 minutes.

**Changelog** (the data version stays `"hc": "0.1"`; details in `docs/spec_notes.md`).
**0.1.6** (25 Dec 2026): no row starts selected in the consent dialog, `wants` rows included; the holder ticks each one (HC-8).
**0.1.5** (20 Dec 2026), from the third review: the further-hop check also ignores letter case and invisible format characters such as a zero-width space (§4.2).
**0.1.4** (20 Dec 2026), from the second review: "remember" covers one purpose too (HC-9); every row from a file is marked, the holder's own included (HC-20); the further-hop check ignores white space and line breaks and looks at each line of a row (§4.2); `why` and fields the card has no line for are shown to the holder (HC-6); U+0085, VT and FF are line breaks in the peer template (§5).
**0.1.3** (20 Dec 2026), from the first review: "remember" covers only the rows granted for the fields asked (HC-9); an answer only after rows were released (HC-18); site rows from a file are marked (HC-20); line breaks in the peer template (§5); limits on descriptors and URL field tags (HC-6, §3.1).
**0.1.2** (19 Dec 2026), from the reference implementation and its conformance test (N10–N21): log members and `sent_sha256`, meaning of `allow`/`partial` (§3.4); peer consent in two steps, further hops, a peer's own actions (§4.2); nothing for a peer without a descriptor (§7.1); choosing a card host, `card_host` (§7.2); one append per request (HC-18); framing without headers (HC-17); contact warning for European addresses (§9); test hooks and test limits (§10, Appendix B); shorter examples.
**0.1.1**: chain view for `prev`, deleted rows, import, request id format, COOP, window opening, bridge messages, log values (N1–N8). **0.1**: first draft.

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are used as in RFC 2119 and RFC 8174. Numbered requirements (**HC-n**) are the conformance surface; Section 10 lists them as a checklist.

## 1. Purpose

People explain the same problem again at every desk. A Handoff Card is a small, user-held record of one case: what the problem is, what was already tried, and what each website or agent answered, word for word and with its source. Agentic websites ask the card for specific lines; the holder sees exactly which lines a site will get and decides. The answer is added back verbatim, so the next desk starts where the last one stopped.

*The card does not remember who you are; it remembers what already happened.*

One data model, one consent rule and one write-back rule, with two thin bindings:
- **peer binding:** the card host is the caller site of [AW] §3.2 and loads a site's agent network into its own runtime;
- **embed binding:** any website adds one `<script>` line and asks the holder's card host for lines through an origin-checked browser bridge (an instance of the cross-site browser actions extension listed in [AW] §7).

**Goals.** A site gets the facts without asking again. The holder controls and can lock each line. What leaves is assembled by code from allowed lines only; a model may propose, never write it. Answers come back verbatim with a source the sender cannot forge. Any static origin can host a card; no central server or registry.

**Non-goals.** Identity, login or verified attributes (a row is a claim by its issuer, nothing more). Sync, multi-user cases, payments, server storage: the card lives in the holder's browser on the card host origin, and a file is the only transport in 0.1. Trust in what a site says. Replacing [AW] consent, private context or limits: Handoff Card adds row-level disclosure on top.

## 2. Terms
- **Holder:** the person whose case it is.
- **Card host:** an origin that stores cards in its origin-scoped browser storage ([AW] §3.3) and runs the card UI; a static site anyone MAY run.
- **Requesting site:** a website or agent network that asks for rows and may append an answer.
- **Row:** one line of the card. **Locked row:** one the holder marked as never shareable.
- **Grant:** the holder's decision that given rows may go to one destination for one request.

## 3. Data model

A card is a JSON document with media type `application/vnd.handoff-card+json`.

```json
{ "hc": "0.1", "id": "c_7f3a9e", "title": "Acme Phone 7: touch dead in bottom third",
  "created": "2026-12-19T20:41:07Z",
  "rows": [
    { "id": "r1", "field": "device", "text": "Acme Phone 7", "issuer": { "kind": "holder" },
      "issued": "2026-12-19T20:41:07Z", "lock": false, "sha256": "…", "prev": null },
    { "id": "r5", "field": "answer", "text": "Labour estimate for screen replacement: 89 USD …",
      "issuer": { "kind": "site", "origin": "https://repair.example", "tool": "get_labor_quote",
                  "request": "q7Hc2mX0bR4tLw9eKpZ1aQ" },
      "issued": "2026-12-19T20:44:12Z", "lock": false, "sha256": "…", "prev": "…" } ],
  "log": [
    { "at": "2026-12-19T20:43:58Z", "request": "q7Hc2mX0bR4tLw9eKpZ1aQ", "origin": "https://repair.example",
      "binding": "embed", "purpose": "Estimate labour cost", "decision": "allow",
      "sent": ["r1", "r3"], "sent_sha256": "…" } ] }
```

### 3.1 Rows
- **HC-1** Every row MUST have `id` (unique in the card), `field`, `text`, `issuer`, `issued` (RFC 3339 UTC), `lock` and `sha256`; `prev` is optional.
- `text` is plain UTF-8, at most 4096 bytes, never markup. `field` is one of `device`, `item`, `fault`, `tried`, `goal`, `place`, `time`, `contact`, `note`, `answer`, or starts with `x-`, or is an absolute `http`, `https` or `urn` URL. Sites match rows by `field`; the holder may relabel freely.
- **HC-2** `sha256` MUST be the lowercase hex SHA-256 of the UTF-8 bytes of `text`. `prev` SHOULD be the `sha256` of the RFC 8785 canonical JSON of the previous row restricted to `id`, `issuer`, `issued`, `sha256`, `prev` and `truncated` (`null` for the first): a tamper-evident chain that the allowed changes (deletion, `lock`, relabelling) do not break. Rows are append-only; a correction is a new row. Deletion empties `text` and sets `"deleted": true`, keeping `sha256`. The card's `title` is not covered by any hash, so a changed title is not detected. Signed rows (SD-JWT style, RFC 9901) are left to a later version.

### 3.2 Issuer and provenance
`issuer` and `issued` follow W3C Verifiable Credentials 2.0 naming. `issuer.kind` is `holder` or `site`.
- **HC-3** For a `site` row, `issuer.origin` MUST come from a source the sender cannot choose: the `origin` of the bridge message event (embed) or the origin of the peer-network URL the runtime loaded (peer). Origins, names or tools claimed in the payload MUST NOT be used as provenance. A display name MAY be shown next to the origin, never instead of it.

### 3.3 Locks
- **HC-4** A locked row MUST NOT be included in any outgoing payload, request text, private-context field, export to a site, or model prompt used to compose a request. Locking and unlocking MUST be possible only in the card host's own UI by direct holder action, never from a request dialog, a bridge message or a model tool call.
- Rows with field `contact` or `place` SHOULD default to locked; others default to unlocked, and every share still needs a grant.

### 3.4 Disclosure log
- **HC-5** The card host MUST log every request decision with time, requesting origin, request id and the ids of rows sent, and MUST show the holder, per origin, the exact text each origin received ("what each site saw").
- `decision` is `allow` (every selectable row whose field the site *wants* was released), `partial` (some, not all of those) or `decline` (nothing); optional rows do not change it. An entry also carries `binding` (`embed` or `peer`), `purpose`, `network` (peer) and `sent_sha256`, the SHA-256 of the exact outgoing text (embed: RFC 8785 JSON of `[{field, text}]`; peer: the composed request). The log keeps no copy of the text, so a deleted row is gone there too: the card host rebuilds the text from the rows, checks the hash, and shows a row deleted since as `[deleted]`.

## 4. Asking for rows

### 4.1 Request descriptor
A site says what it wants and why: in its `agent-manifest.json` as optional per-network metadata (peer, [AW] §3.3) or as the object passed to the component (embed).

```json
{ "handoff": { "hc": "0.1", "purpose": "Estimate labour cost and open slots for a phone repair",
    "wants": [ { "field": "device", "why": "to price the part" }, { "field": "fault", "why": "to pick the repair" } ],
    "optional": [ { "field": "tried" } ], "returns": "answer" } }
```

- **HC-6** A request MUST carry `purpose` (at most 200 characters) and at least one entry in `wants` or `optional`, at most 32 together; `purpose` and `why` MUST NOT contain bidirectional or invisible format characters (U+061C, U+200B–U+200F, U+202A–U+202E, U+2060–U+2069, U+FEFF). Each `why` SHOULD be shown next to its row, and a field the request names that the card has no line for SHOULD be shown to the holder as such (the site is not told, HC-7). A site MAY publish the same request with its `why` in `/.well-known/handoff-card.json`; a component that sends only fields MAY take the `why` from there for a request with the same `purpose`. The card host MUST show the purpose and the requesting origin before any row is released.
- **HC-7** The card host MUST NOT reveal which fields or rows exist, and MUST return the same shape for "declined" and "nothing matching" (empty rows, `status: "none"`).

### 4.2 Consent
Handoff consent is layered on [AW] consent, not a replacement for it.

- **HC-8** Before any row leaves, the holder MUST see the requesting origin, the purpose and the exact text of each row proposed, each with its own toggle. Every row MUST start unselected, whether it is in `wants` or `optional` or a model proposed it; the dialog MAY label which is which. Locked rows are greyed and not selectable. The holder MAY add a note; it becomes a holder row.
- **HC-9** A grant covers one request id and one destination: the origin and, in the peer binding, the exact network URL ([AW] §5 "Destination-scoped private-context policies"). Released rows MUST NOT go to another origin, or to the same origin for a new request, without a new grant. "Remember for this origin" MAY skip the dialog for the session only ([AW] §5 "Consent before contact") and MUST still apply locks and the log. It MUST cover only the rows the holder granted, for the fields and the purpose that request named, to that destination: a request that names another field or another purpose (compared after folding white space), or would offer a row the dialog did not show then, MUST open the dialog again.
- **Peer binding, two steps in one dialog.** The rows to offer come from the peer's descriptor, readable only after contact, and [AW] puts consent before contact. The dialog SHOULD first name origin and network and say nothing from the card is sent; after "Continue" the runtime reads the peer's public files and the same dialog shows purpose and rows. Declining at either step sends no card line.
- **Further hops.** Each hop the peer makes repeats [AW] origin consent ("Per hop policy") and gets **no** card rows without its own grant. A runtime SHOULD refuse a further hop whose text carries the Handoff header or a released row verbatim, comparing after folding runs of white space and line breaks to one space, ignoring letter case and invisible format characters (Unicode Cf, such as a zero-width space), and also each line of a multi-line row on its own (the peer received it indented, §5); this check is textual and misses a reworded row (§9). A peer's own site actions on its own origin are not a further hop.

## 5. Composing what leaves

[AW] §5 says the delegated request text "is ordinary input to the destination network and is not filtered as private context". A model writing that text from a full card can carry a locked row out. Handoff Card takes the pen away from the model.

- **HC-10** The outgoing request (request text in the peer binding, row payload in the embed binding) MUST be assembled by deterministic code from the fixed template, the granted rows' `field` and `text` verbatim, and the holder's own note if added. Nothing else.
- **HC-11** A model MAY propose rows as a list of ids. The card host MUST show it as a suggestion in the consent dialog and drop any id that is locked, unknown or not granted. The model's own words MUST NOT be in the outgoing request.
- Peer-binding template (normative): a header line, then `field: text` per granted row. A line break inside `text` (CR, LF, CRLF, U+0085, VT, FF, U+2028, U+2029) MUST be written as LF followed by two spaces, so no row can start a header or a `field:` line of its own.

```
[Handoff Card 0.1 · request q7Hc2mX0bR4tLw9eKpZ1aQ · purpose: <descriptor purpose>]
device: Acme Phone 7
fault: Touch does not respond in the bottom third of the screen.
```

- The rows MAY also go as a private-context field `handoff` ([AW] §1.2) to networks whose allow rules name it. **HC-12** That field MUST contain only granted rows and MUST NOT be forwarded unless the next network's allow rule names it and the holder granted it.

## 6. Writing the answer back

- **HC-13** An answer row MUST store the received text byte for byte (after UTF-8 validation and the 4096-byte cap, truncation marked `"truncated": true`). No model may summarise, translate or rewrite it first; a model MAY add a separate holder-confirmed `note` row.
- **HC-14** Writing a site row MUST require a holder confirmation showing the origin and exact text, unless the holder chose "add answers from this origin automatically" for the session. A site MUST NOT be able to change, delete, lock or unlock any existing row.
- Peer: the answer is the peer front agent's text on the caller's tool-result path ([AW] §3.2); structured envelopes (CRUSE, [AW] §7) are unwrapped by code, and if no text comes out nothing is stored and the failure is shown. Embed: the site calls `append({ request, text, tool })`, accepted only for an open request from the same origin.
- **HC-15** An append whose outcome is unknown (bridge closed, timeout) MUST be shown as unknown and MUST NOT be retried automatically.

## 7. Bindings

### 7.1 Peer binding
The card host runs an [AW]-conforming runtime and a small network of its own (case assistant). Any [AW] agent site whose manifest carries a `handoff` descriptor can be asked. [AW] §3.2 applies unchanged: the peer's agents run in the holder's browser on the card host's router, never see the user key, and stay within its limits. At the peer-call boundary the runtime applies HC-8 to HC-14: it replaces the model-written arguments with the composed request (HC-10) and turns the returned text into an answer row (HC-13). A peer without a valid descriptor gets nothing from the card (fail closed, visible error). In 0.1 the card host hands a peer no private context.

### 7.2 Embed binding
Any page adds:

```html
<script src="https://<card-host>/hc/0.1/handoff.js" data-purpose="Estimate labour cost" data-wants="device,fault" async></script>
```

The component exposes `HandoffCard.request(descriptor)` and `HandoffCard.append(...)` and registers both as local site actions ([AW] §3.1) when an [AW] runtime is on the page. Card access happens only in a top-level card host window opened by a user gesture, never in a hidden frame: browsers partition frame storage, and the holder must see the card host's address. On phones it opens as a tab; `window.opener` still works.
- **Window.** The component MUST call `window.open` synchronously in the holder's click handler; if it gets `null`, it MUST show a button to try again and MUST NOT retry on its own.
- **COOP.** The bridge MUST NOT send a `Cross-Origin-Opener-Policy` other than `unsafe-none`. A requesting page MUST NOT send `same-origin`; `same-origin-allow-popups` is compatible.
- **Handshake.** The component opens `<bridge>?site=<requesting origin>`; the bridge uses that value only as the `postMessage` target and the expected `event.origin`. Provenance comes only from `event.origin` (HC-3).
- **Messages** carry `hc`, `type` and, except `ready`, `request` (schema: `schema/messages.schema.json`):

| `type` | From | Members |
|---|---|---|
| `ready` | card host | none; sent to the opener once the bridge has loaded |
| `request` | site | `request`, `descriptor` |
| `response` | card host | `request`, `status` (`ok` or `none`), `rows` (`[{field, text}]`; empty when `none`) |
| `append` | site | `request`, `text`, optional `tool` |
| `append-result` | card host | `request`, `status` (`stored`, `declined` or `error`) |

- **HC-16** Bridge messages MUST use `postMessage` with an exact target origin, and both sides MUST check `event.origin` on every message, ignore any other origin, and refuse an opaque origin (`"null"`), which cannot be named on a row.
- **HC-17** The card host's consent and card pages MUST refuse to be framed (`Content-Security-Policy: frame-ancestors 'none'`). A `<meta>` CSP cannot carry it, so a card host needs hosting that sends headers; pages SHOULD also refuse to render when framed.
- **HC-18** Each request MUST carry a fresh random id of at least 96 bits, written as 16 to 128 base64url characters (16 random bytes give 22). The card host MUST reject a reused id, an append for a request not open from that origin, and a second append for the same request. A request is open only after it released at least one row (`status: "ok"`); after `none` an append is rejected like any other.
- **Public file.** `/.well-known/handoff-card.json` says what an origin does with cards: a card host lists `"host": { "hc": ["0.1"], "bridge": "/hc/0.1/bridge.html" }`; a requesting site lists `"requests": [ <descriptors> ]`. Anyone can read what a site will ask for before visiting it.
- **Choosing a card host.** The holder chooses. A site MAY suggest a default (`"card_host": { "default": "<origin>", "holder_may_choose": true }`) and MUST let the holder enter another. Before using it, the component MUST read that origin's public file, require `host.hc` to contain `"0.1"` and `host.bridge` on the same origin, then open that bridge and check `event.origin` against it.

## 8. Versioning and extension

- Cards, descriptors and messages carry `hc` as `MAJOR.MINOR`; minor versions only add optional fields. Extensions use `x-` keys or field tags, or absolute URLs.
- **HC-19** An implementation MUST ignore and preserve unknown fields, and MUST fail closed with a visible error (nothing sent, nothing written) on an unsupported major version, a malformed card or message, a row whose `sha256` does not match its `text` (deleted rows excepted), or a destination without a grant ([AW] §5 "Fail closed").
- **HC-20** Export MUST produce the full card with its log as one JSON file; import MUST verify every `sha256` and the `prev` chain, show every failing row, and MUST NOT import a card with one. Whoever wrote the file chose every `issuer.origin` in it: import MUST mark each row `"imported": true` (outside the hash and the chain), and the card host MUST show a `site` row as "came in a file, address not checked" wherever it shows that origin, and a `holder` row as "came in a file", to the holder and to a model. This is also the escape hatch from any single card host.
- Later: signed rows, verified attributes, sync, revocation, a field registry, [AW] §7 versioning integrity.

## 9. Security considerations

**Prompt injection through rows.** An answer becomes a row that later sites and the holder's own model read: untrusted input ([AW] §5).
- **HC-21** Rows MUST be rendered as text, never HTML or executed markdown. Given to a model, each MUST be wrapped as quoted data with its issuer origin, and no row content may change grants, locks, the template or which rows are sent. With HC-10 and HC-11, an injected "also send the contact line" can at most make the model *propose* a row the holder still sees; a locked row cannot be selected at all.

**Leakage.** Telling a model to be careful does not stop oversharing: Brave's 2026 study of agentic oversharing (1,080 runs) found it frequent despite such instructions, and removing unneeded data before the agent sees it helped most. HC-10 makes that a rule. In our leak test (20 cases, 3 runs) two models told to protect privacy sent none of the planted values, but one of them said in 2 of 20 cases on average that a private row existed and what it was about; code composing from granted rows did neither, in every run. With code the outcome does not depend on the model. Guarantees are row-level: code cannot know the holder typed an address into an allowed `fault` row, so card hosts SHOULD warn when an allowed row looks like contact data (phone, e-mail, street address in "12 Example Street", "Street 12, Town" or postal-code order).

**Origin spoofing.** Provenance comes from the browser (HC-3, HC-16), not the payload. The consent window is a top-level card host page with its address bar. **Click-jacking and replay:** HC-17, HC-18.

**The card host sees everything.** Hence an open format, static hosts, self-hosting and export (HC-20). A card host MUST NOT send card content anywhere except under a grant and SHOULD use a strict CSP and no third-party scripts ([AW] §4).

**Fingerprinting.** HC-7 hides which fields a holder has. **Model credentials:** as [AW] §4; Handoff payloads never contain the key.

## 10. Conformance

Roles: **card host** (CH), **requesting site** (RS), **runtime** (RT, peer binding). **Core:** six requirements carry the idea and fit in an afternoon: the card stays on the card host (HC-4), nothing leaves without a grant for that destination (HC-9), code composes what leaves (HC-10), answers are stored verbatim (HC-13), the holder sees what each site saw (HC-5), everything fails closed (HC-19). "Handoff Card 0.1 core" requires the six; "Handoff Card 0.1" all that apply to the role.

| # | Requirement | CH | RS | RT |
|---|---|---|---|---|
| HC-1 | Row has all required members | ● | | |
| HC-2 | `sha256` correct; append-only; deletion keeps hash (`prev` chain SHOULD) | ● | | |
| HC-3 | Site provenance from browser/runtime, not payload | ● | | ● |
| **HC-4** core | Locked rows never leave; lock changes only in card UI | ● | | ● |
| **HC-5** core | Disclosure log and "what each site saw" | ● | | |
| HC-6 | Request has purpose; shown with origin before release | ● | ● | |
| HC-7 | No field enumeration; decline and none look the same | ● | | |
| HC-8 | Per-row consent with exact text; nothing preselected; locked not selectable | ● | | ● |
| **HC-9** core | Grant per request and destination; session memory only, for the granted rows only | ● | | ● |
| **HC-10** core | Outgoing request assembled by code from granted rows only | ● | | ● |
| HC-11 | Model proposes ids only; its words never leave | ● | | ● |
| HC-12 | `handoff` private-context field only granted rows, no forwarding | | | ● |
| **HC-13** core | Answer stored verbatim, capped, not rewritten | ● | | ● |
| HC-14 | Holder confirms site rows; sites cannot edit existing rows | ● | | |
| HC-15 | Unknown append outcome shown, not retried | ● | ● | ● |
| HC-16 | Exact target origin; `event.origin` checked; opaque origin refused | ● | ● | |
| HC-17 | Consent pages not frameable | ● | | |
| HC-18 | Fresh request id; reused, foreign and second appends rejected | ● | ● | |
| **HC-19** core | Unknown fields kept; bad version, card, hash or grant: fail closed | ● | ● | ● |
| HC-20 | Export full card; import verifies chain | ● | | |
| HC-21 | Rows as text, quoted with origin for models, cannot steer grants | ● | | ● |

**The test.** `python conformance/hc_test.py <url>` prints PASS, FAIL or N/A per HC-n with what is missing. It drives a real browser (popup blocking and storage partitioning on) with canary rows, forged origins, replayed ids, framing attempts and injected instructions; passing it defines "Handoff Card 0.1 compatible". A card host's holder side needs the hooks of Appendix B; without them those checks are N/A, not PASS. The test cannot see inside a runtime or a component: HC-12 forwarding, HC-16's exact target origin and part of HC-19 are checked only from outside (`docs/spec_notes.md` N21).

## Appendix A. Relation to [AW]

| [AW] | Handoff Card uses it as |
|---|---|
| §1.2 Private context (sly_data) | optional `handoff` field, HC-12 |
| §3.2 Local execution, Consent, Result return, Per hop policy | peer binding, §4.2, §6 |
| §3.3 manifest metadata; origin-scoped storage | `handoff` descriptor; card on the card host origin |
| §3.1 local site actions; §7 cross-site browser actions | `request`/`append` as site actions; the bridge as transport |
| §5 Untrusted instructions; Private context by exception; User-owned writes; Observable execution; Fail closed | HC-21; HC-10 to HC-12; HC-14; HC-5; HC-19 (§8) |
| §7 "Additional work": sly_data transport, consent policies, conformance tests | Handoff Card is a candidate extension for these three |

## Appendix B. Test hooks (informative)

A card host opts in to the full test by using the reference element ids and may name its case assistant as `host.assistant` in its public file. Card page: `#import`, `#export`, `#saw`, `#errors`. Consent window: `input[data-row]`, `#hc-share`, `#hc-decline`, `#hc-origin`, `#hc-purpose`, `#hc-remember`; answer: `#hc-answer`, `#hc-add`, `#hc-skip`. Case assistant: `#ns-input`, `#ns-send`, `#hc-contact-allow`, `#hc-box`, trace at `window.__nsweb.trace`.
