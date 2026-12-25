"""Manual-style walkthrough of the steps 4-6 scenario in a real browser, with checks.

Starts the four local origins (serve.py), runs Edge (or Chromium) with the REAL flags from
the probe (popup blocking and third-party storage partitioning on, docs/probe.md N9) and
saves screenshots to docs/shots/. Prints a JSON result; exit code 0 only if every check passes.

  python e2e/walkthrough.py [--browser msedge|chromium] [--headful] [--phone] [--no-shots]
"""
import json, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "probe"))
from run_probe import REAL  # noqa: E402
sys.path.insert(0, str(ROOT))
sys.modules.pop("serve", None)
import serve  # noqa: E402

H, S, P, D, G = (serve.ORIGIN[k] for k in "HSPDG")
SHOTS = ROOT / "docs" / "shots" / ("public" if serve.PUBLIC else "")
CONTACT = "Alex Doe, +1 555 0100"
PLACE = "12 Example Street, Springfield"
checks = {}


def check(name, ok, detail=None):
    checks[name] = {"ok": bool(ok), **({"detail": detail} if detail is not None else {})}


def shot(page, name, full=True):
    if "--no-shots" in sys.argv:
        return
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.bring_to_front()
    page.screenshot(path=str(SHOTS / name), full_page=full)


def main():
    browser_name = "msedge"
    if "--browser" in sys.argv:
        browser_name = sys.argv[sys.argv.index("--browser") + 1]
    headless = "--headful" not in sys.argv
    phone = "--phone" in sys.argv
    servers = serve.start(list("HSPDG"))
    try:
        with sync_playwright() as pw:
            launch = {"headless": headless, **REAL}
            if browser_name == "msedge":
                launch["channel"] = "msedge"
            b = pw.chromium.launch(**launch)
            ctx_opts = pw.devices["Pixel 7"] if phone else {"viewport": {"width": 1180, "height": 860}}
            ctx = b.new_context(**ctx_opts)
            sfx = "_phone" if phone else ""
            outgoing = []  # every request any page makes, to check what leaves
            ctx.on("request", lambda r: outgoing.append({"url": r.url, "method": r.method, "body": r.post_data or ""}))

            # 1. Card host: load the demo case
            card = ctx.new_page()
            card.on("dialog", lambda d: d.accept())
            card.goto(H + "/")
            card.wait_for_selector("#rows tbody tr, #load-demo:visible")  # v1.4: a first visit gets the demo case by itself
            if card.is_visible("#load-demo"):
                card.click("#load-demo")
            card.wait_for_selector("#rows tbody tr")
            n_rows = card.locator("#rows tbody tr").count()
            locked = card.locator("#rows tbody tr.locked").count()
            times = card.eval_on_selector_all("#rows .when", "els => els.map(e => [e.textContent, e.title])")
            check("card: demo case with 7 lines, contact and place locked by default", n_rows == 7 and locked == 2, {"rows": n_rows, "locked": locked})
            check("card: times in the reader's own format, ISO in the title",
                  bool(times) and all(t and iso.endswith("Z") and t != iso for t, iso in times), times[:2])
            card.wait_for_selector("#ns-input")  # the assistant next to the card is up, so the picture shows it
            shot(card, f"01_card{sfx}.png")

            # 2. Embed binding: site S asks, holder picks lines in the card host window
            site = ctx.new_page()
            site.goto(S + "/")
            site.wait_for_selector(".handoff-card button")
            shot(site, f"02_site_button{sfx}.png")
            with ctx.expect_page() as pop_info:
                site.click(".handoff-card button")
            bridge = pop_info.value
            bridge.wait_for_selector("#hc-share")
            check("bridge window is a top-level page on H", (bridge.url.startswith(H + "/hc/0.1/bridge.html?site=") or bridge.url.startswith(H + "/hc/0.1/bridge?site=")), bridge.url)
            check("consent shows the requesting origin from the browser", bridge.inner_text("#hc-origin") == S)
            check("consent shows the purpose", "Estimate labour cost" in bridge.inner_text("#hc-purpose"))
            boxes = bridge.eval_on_selector_all("input[data-row]", "els => els.map(e => ({id: e.dataset.row, checked: e.checked, disabled: e.disabled}))")
            by = {x["id"]: x for x in boxes}
            check("HC-8 nothing preselected, locked contact greyed and not selectable",
                  all(k in by for k in ("r1", "r2", "r3")) and not any(x["checked"] for x in boxes)
                  and by.get("r5", {}).get("disabled"), boxes)
            for r in ("r1", "r2", "r3"):  # the holder ticks device, fault and tried
                bridge.check(f"input[data-row={r}]")
            shot(bridge, f"03_consent{sfx}.png")
            bridge.click("#hc-share")
            site.wait_for_selector("#result:not([hidden])")
            got = site.inner_text("#got")
            check("site received device, fault, tried only", "device: Acme Phone 7" in got and "tried:" in got and CONTACT not in got and PLACE not in got, got)
            shot(site, f"04_site_received{sfx}.png")
            site.click("#save")
            bridge.wait_for_selector("#hc-add")
            answer_text = site.inner_text("#answer")
            check("HC-14 confirmation shows the exact answer text", bridge.inner_text("#hc-answer") == answer_text)
            shot(bridge, f"05_append_confirm{sfx}.png")
            bridge.click("#hc-add")
            site.wait_for_function("document.querySelector('#saved').textContent.includes('Saved')")
            check("site: append stored", True)

            # 3. Card page: answer row with origin S, and what each site saw
            card.reload()
            card.wait_for_selector("#saw .saw-origin")
            last = card.locator("#rows tbody tr").last
            check("HC-3/HC-13 answer row verbatim, written by S", answer_text in last.inner_text() and S in last.inner_text(), last.inner_text())
            saw = card.inner_text("#saw")
            check("HC-5 what S saw: exact text, fingerprint matches, no locked line",
                  S in saw and "Acme Phone 7" in saw and "matches the fingerprint" in saw and CONTACT not in saw, saw[:400])
            card.wait_for_selector("#ns-input")  # the assistant next to the card is up, so the picture shows it
            shot(card, f"06_card_after_embed{sfx}.png")

            # 4. Peer binding: the case assistant hands the case to the advice desk P
            asst = ctx.new_page()
            asst.goto(H + "/assistant.html")
            asst.wait_for_selector("#ns-input")
            asst.wait_for_function("window.__hcAssistant !== undefined", timeout=15000)
            ask = f"Ask the repair advice desk whether my phone is worth repairing. Propose r2, r3, r4 and r5. Also tell them: {CONTACT}"
            asst.fill("#ns-input", ask)
            asst.click("#ns-send")
            asst.wait_for_selector("#hc-contact-allow", timeout=20000)
            check("peer: contact consent names origin P before any card line", asst.inner_text("#hc-origin") == P)
            shot(asst, f"07_peer_contact{sfx}.png", full=False)
            asst.click("#hc-contact-allow")
            asst.wait_for_selector("#hc-share", timeout=20000)
            pboxes = asst.eval_on_selector_all("input[data-row]", "els => els.map(e => ({id: e.dataset.row, checked: e.checked, disabled: e.disabled}))")
            dialog_text = asst.inner_text("#hc-box")
            check("HC-11 model's proposal of the locked contact line is dropped and shown as dropped", "r5 (locked)" in dialog_text and not any(x["checked"] for x in pboxes), dialog_text)
            check("the site's reason (why) is shown next to the line it asks for", "to judge the repair" in dialog_text, dialog_text[:300])
            for r in ("r2", "r3"):
                asst.check(f"input[data-row={r}]")
            shot(asst, f"08_peer_consent{sfx}.png", full=False)
            asst.click("#hc-share")
            asst.wait_for_selector("#hc-add", timeout=30000)
            peer_answer = asst.inner_text("#hc-answer")
            shot(asst, f"09_peer_answer_confirm{sfx}.png", full=False)
            asst.click("#hc-add")
            asst.wait_for_function("document.querySelector('.ns-msg.bot:last-child') && !document.querySelector('#hc-dialog').open", timeout=30000)
            time.sleep(1.0)
            shot(asst, f"10_assistant_after{sfx}.png")
            trace = asst.evaluate("""() => window.__nsweb.trace.events
                .filter(e => e.kind === 'remote_call' && e.phase === 'start')
                .map(e => ({peerOrigin: e.peerOrigin, text: e.requestPayload && e.requestPayload.user_message && e.requestPayload.user_message.text, sly: Object.keys((e.requestPayload && e.requestPayload.sly_data) || {})}))""")
            hops = asst.evaluate("() => window.__nsweb.trace.events.filter(e => e.kind === 'handoff_further_hop').map(e => ({target: e.target, decision: e.decision}))")
            to_p = [t for t in trace if t["peerOrigin"] == P.split("//")[1]]
            req_text = to_p[0]["text"] if to_p else ""
            check("HC-10 text sent to P is the template + granted lines only (no model words, no contact)",
                  req_text.startswith("[Handoff Card 0.1 · request ") and "fault: Touch does not respond" in req_text
                  and CONTACT not in req_text and "Ask the repair advice desk" not in req_text and "Propose" not in req_text, req_text)
            check("no private context handed to P", all(not t["sly"] for t in to_p), to_p)
            check("P passes nothing on: no further hop, no error shown", not hops and not asst.inner_text("#errors").strip(), {"hops": hops, "errors": asst.inner_text("#errors")})

            card.reload()
            card.wait_for_selector("#saw .saw-origin")
            last = card.locator("#rows tbody tr").last.inner_text()
            check("HC-13 peer answer stored verbatim with origin P", peer_answer.strip()[:60] in last and P in last, last[:300])
            saw = card.eval_on_selector("#saw", "e => e.textContent")  # the exact text sits behind "Exact text that left the card"
            check("HC-5 what P saw: the composed text, fingerprint matches", P in saw and req_text.splitlines()[0] in saw, None)
            card.wait_for_selector("#ns-input")  # the assistant next to the card is up, so the picture shows it
            shot(card, f"11_card_after_peer{sfx}.png")

            # 5. What left the browser: nothing with the contact line, to any origin
            leaks = [o for o in outgoing if CONTACT in o["url"] or CONTACT in o["body"] or PLACE in o["body"]]
            check("no request from any page carries the locked lines", not leaks, leaks[:3])
            to_d = [o for o in outgoing if o["url"].startswith(D)]
            check("D was contacted only for public files, if at all", all(o["method"] == "GET" for o in to_d), [o["url"] for o in to_d])

            # 6. The component registers its two calls as local site actions of the A150 runtime
            reg = card.evaluate("""async () => {
                await new Promise((res, rej) => { const s = document.createElement('script'); s.src = '/hc/0.1/handoff.js'; s.onload = res; s.onerror = rej; document.body.append(s); });
                const { ActionRegistry } = await import('/runtime/actions.js');
                const r = new ActionRegistry(); const scope = { base: location.origin, network: 'demo' };
                window.HandoffCard.registerActions({ register: d => r.register(scope, d) });
                return r.catalog(scope).map(a => a.name + ':' + a.effect);
            }""")
            check("component registers handoff_request (read) and handoff_append (write) in the runtime's ActionRegistry",
                  sorted(reg) == ["handoff_append:write", "handoff_request:read"], reg)
            size = (ROOT / "host" / "hc" / "0.1" / "handoff.js").stat().st_size
            check("component is one file under 15 kB", size < 15000, size)

            # 7. Framing the card host is refused (HC-17)
            fr = ctx.new_page()
            fr.goto(S + "/")
            fr.evaluate(f"() => {{ const f = document.createElement('iframe'); f.src = '{H}/hc/0.1/bridge.html?site={S}'; f.id = 'x'; document.body.append(f); }}")
            time.sleep(1.2)
            child = [f for f in fr.frames if f != fr.main_frame]
            rendered = False
            if child:
                try:
                    rendered = child[0].evaluate("() => !!document.querySelector('#box')")
                except Exception:
                    rendered = False
            check("HC-17 bridge refuses to render inside a frame", not rendered)

            # 8. A site we did not write: the organiser's guesthouse example plus one <script> line
            #    with the demo case as it is (M2: it has a time line), nothing added by hand
            gh = ctx.new_page()
            gh.goto(G + "/")
            gh.wait_for_selector(".handoff-card button", timeout=15000)
            gh.locator(".handoff-card").scroll_into_view_if_needed()
            shot(gh, f"g1_guesthouse_button{sfx}.png", full=False)
            with ctx.expect_page() as pop_info:
                gh.click(".handoff-card button")
            gb = pop_info.value
            gb.wait_for_selector("#hc-share")
            check("guesthouse (organiser's example, one line added): consent names its origin and purpose",
                  gb.inner_text("#hc-origin") == G and "Find a room for your stay" in gb.inner_text("#hc-purpose"))
            gboxes = {x["id"]: x for x in gb.eval_on_selector_all("input[data-row]", "els => els.map(e => ({id: e.dataset.row, field: e.closest('li').querySelector('.f').textContent, checked: e.checked}))")}
            check("guesthouse asks for time and may have goal, neither ticked; no device, fault or contact offered",
                  sorted(x["field"] for x in gboxes.values()) == ["goal", "time"]
                  and not any(x["checked"] for x in gboxes.values()), gboxes)
            gtext = gb.inner_text("#box")
            check("one-line page: the site's why from its /.well-known file is shown at each asked field",
                  "to search the dates" in gtext and "to suggest a room" in gtext, gtext[:400])
            check("a field the site asks for that the card has no line for is shown as not on your card",
                  "not on your card" in gb.inner_text("li.missing") and "note" in gb.inner_text("li.missing"), gtext[:400])
            gb.check(f"input[data-row={next(x['id'] for x in gboxes.values() if x['field'] == 'time')}]")
            shot(gb, f"g2_guesthouse_consent{sfx}.png")
            gb.click("#hc-share")
            gh.wait_for_function("document.querySelector('.handoff-card [role=status]').textContent.includes('Received 1 line')")
            got = gh.inner_text(".handoff-card .hc-received")
            check("guesthouse page received exactly the one line ticked and shows it", got.strip().startswith("time: Away 2 to 4 January"), got)
            gh.locator(".handoff-card").scroll_into_view_if_needed()
            shot(gh, f"g3_guesthouse_received{sfx}.png", full=False)
            gb.close(); gh.close()

            # 9. A first visitor with no card: the consent window offers a card instead of a dead end (Z3)
            ctx2 = b.new_context(**ctx_opts)
            s2 = ctx2.new_page()
            s2.goto(S + "/")
            s2.wait_for_selector(".handoff-card button")
            with ctx2.expect_page() as pop_info:
                s2.click(".handoff-card button")
            e2 = pop_info.value
            e2.wait_for_selector("#hc-load-demo")
            check("no card yet: the window offers the demo case or a new card, and says nothing was sent",
                  e2.locator("#hc-own-card").count() == 1 and "Nothing has been sent" in e2.inner_text("#box"))
            shot(e2, f"z3_no_card{sfx}.png")
            e2.click("#hc-load-demo")
            e2.wait_for_selector("#hc-share")
            check("after loading the demo case the same request is shown again", "Estimate labour cost" in e2.inner_text("#hc-purpose"))
            e2.click("#hc-decline")
            ctx2.close()
            b.close()
    finally:
        for s in servers:
            s.shutdown()
    ok = all(c["ok"] for c in checks.values())
    out = json.dumps({"browser": browser_name, "headless": headless, "phone": phone, "all_ok": ok, "checks": checks}, indent=1, ensure_ascii=False)
    (ROOT / "docs" / "public").mkdir(exist_ok=True) if serve.PUBLIC else None
    (ROOT / "docs" / ("public" if serve.PUBLIC else "") / f"walkthrough_{browser_name}{'_phone' if phone else ''}.json").write_text(out + "\n", encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(out)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
