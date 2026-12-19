# Probe: embed binding through a window and postMessage (plan step 1)

Task #4264 · 19 Dec 2026 · run with `python probe/run_probe.py --headful-check > probe/results.json` (raw results in `probe/results.json`)

## Result: PASS, under these conditions

The embed binding works in all three engines we have here: Chromium 153, Edge 159 and WebKit 26.6, at desktop size and with emulated phones (Pixel 7, iPhone 15). One row went site → card host → site and an answer came back, with `event.origin` correct on both sides. It works only if all of the following hold:

1. **The window opens inside the click handler.** Real Chromium and Edge block `window.open` without a gesture, and `window.open` then returns `null`. The component must open the bridge synchronously in its own button's click handler. If it gets `null`, it shows "Open my Handoff Card" again and does not retry on its own.
2. **The bridge page sends no COOP, or `unsafe-none`.** Both `same-origin` *and* `same-origin-allow-popups` on the bridge cut `window.opener` (bridge saw `opener = false`) in all three engines. SPEC §7.2 forbids only `same-origin`. See `spec_notes.md` N5.
3. **The requesting page does not send `COOP: same-origin`.** If it does, the bridge loses its opener and the round trip fails. `same-origin-allow-popups` on the requesting page works. SPEC does not say this yet (N5).
4. **The bridge learns the requesting origin from its URL (`?site=`) and uses it only as the `postMessage` target and as the expected `event.origin`.** The browser delivers only to that exact origin, so a wrong `?site=` gets nothing. Provenance is still `event.origin` (HC-3). SPEC does not describe this handshake (N7).
5. **The card is read and written only in the top-level card host window.** A card host frame inside the site sees **0 of 4 rows** in real Chromium, Edge and WebKit (storage is partitioned), which confirms the plan's "window, not a hidden frame" [now V].

## Matrix (headless unless noted)

| Check | Chromium 153 real | Chromium real, Pixel 7 | Edge 159 real | Edge real, Pixel 7 | WebKit 26.6 | WebKit, iPhone 15 |
|---|---|---|---|---|---|---|
| Round trip after click: rows `device`, `fault` only, canary rows not sent, answer stored on H with issuer origin S | PASS | PASS | PASS | PASS | PASS | PASS |
| Open without a gesture | opened (headless) / **blocked, `null`** (headful) | opened | **blocked, `null`** | **blocked, `null`** | opened ¹ | opened ¹ |
| Bridge with COOP `same-origin` | opener cut, FAIL | same | same | same | same | same |
| Bridge with COOP `same-origin-allow-popups` | opener cut, FAIL | same | same | same | same | same |
| Requesting page with COOP `same-origin` | opener cut, FAIL | same | same | same | same | same |
| Requesting page with COOP `same-origin-allow-popups` | PASS | PASS | PASS | PASS | PASS | PASS |
| Card host frame inside the site: rows seen | 0 of 4 (partitioned) | 0 of 4 | 0 of 4 | 0 of 4 | 0 of 4 | 0 of 4 |
| Bridge framed with `frame-ancestors 'none'` | blocked | blocked | blocked | blocked | blocked | blocked |
| Requesting page from `file://` | bridge gets `event.origin = "null"`, refuses it, sends no rows | same | same | same | same | same |

Headful (a real window on screen) Chromium and Edge: the round trip after a click passed, and opening without a gesture was blocked (`null`).
¹ Playwright's WebKit build does not block popups; we did not test Safari's own popup policy here.

Origins: card host H = `http://127.0.0.1:8701`, site S = `http://127.0.0.2:8702`. They are different *sites*, not only different ports, so third-party partitioning applies (with `localhost:8701` and `localhost:8702` it would not).

## A trap for the conformance test (plan step 8)
By default Playwright starts Chromium and Edge with `--disable-popup-blocking` and with `ThirdPartyStoragePartitioning` turned off (driver `coreBundle.js`, `chromiumSwitches`). Under those defaults (column "pw default" in `results.json`) a hidden frame *does* see the card (4 of 4) and gesture-less popups open. So `hc_test.py` must launch with the `REAL` flags from `probe/run_probe.py`. Otherwise it would pass designs that fail in a user's browser.

## What this probe does not show
- **Real phones.** The phone runs are only viewport and user-agent emulation. A real Android Chrome or iOS Safari opens the bridge as a new tab. The probe does not show that `window.opener` survives there, or that the holder can get back to the site tab. That is to verify on a phone before the video, by hand, on the deployed origins (step 12).
- Firefox is not installed (not tested). Neither is Safari itself, whose ITP rules go beyond WebKit.
- Plain HTTP on loopback (127.0.0.0/8 counts as a secure context). HTTPS on real hosts is expected to behave the same; checking it is step 12.
- The probe pages are a minimal bridge, not the component of step 5 (no consent dialog, no grant, no log).

## Files
- `probe/serve.py`: static server; `?coop=` and `?fa=none` set headers per request
- `probe/www/`: `seed.html` (seeds 4 rows, 2 of them canaries), `bridge.html`, `site.html`, `frame.html`, `read.html`, `idb.js`
- `probe/run_probe.py`: the matrix; `probe/results.json`: raw output of the run
