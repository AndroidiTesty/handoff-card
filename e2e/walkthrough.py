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

H, S, P, D = (serve.ORIGIN[k] for k in "HSPD")
SHOTS = ROOT / "docs" / "shots"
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
    servers = serve.start(list("HSPD"))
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
            card.click("#load-demo")
            card.wait_for_selector("#rows tbody tr")
            n_rows = card.locator("#rows tbody tr").count()
            locked = card.locator("#rows tbody tr.locked").count()
            check("card: demo case with 6 lines, contact and place locked by default", n_rows == 6 and locked == 2, {"rows": n_rows, "locked": locked})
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
            check("bridge window is a top-level page on H", bridge.url.startswith(H + "/hc/0.1/bridge.html?site="), bridge.url)
            check("consent shows the requesting origin from the browser", bridge.inner_text("#hc-origin") == S)
            check("consent shows the purpose", "Estimate labour cost" in bridge.inner_text("#hc-purpose"))
            boxes = bridge.eval_on_selector_all("input[data-row]", "els => els.map(e => ({id: e.dataset.row, checked: e.checked, disabled: e.disabled}))")
            by = {x["id"]: x for x in boxes}
            check("HC-8 wants preselected, optional not, locked contact greyed and not selectable",
                  by.get("r1", {}).get("checked") and by.get("r2", {}).get("checked") and not by.get("r3", {}).get("checked")
                  and by.get("r5", {}).get("disabled") and not by.get("r5", {}).get("checked"), boxes)
            bridge.check("input[data-row=r3]")  # holder adds "tried"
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
            check("HC-11 model's proposal of the locked contact line is dropped and shown as dropped", "r5 (locked)" in dialog_text, dialog_text)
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
            check("further hop P -> D refused: card lines never reach D", any(h["target"].startswith(D) and h["decision"] == "refused" for h in hops), hops)

            card.reload()
            card.wait_for_selector("#saw .saw-origin")
            last = card.locator("#rows tbody tr").last.inner_text()
            check("HC-13 peer answer stored verbatim with origin P", peer_answer.strip()[:60] in last and P in last, last[:300])
            saw = card.inner_text("#saw")
            check("HC-5 what P saw: the composed text, fingerprint matches", P in saw and req_text.splitlines()[0] in saw, None)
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
            b.close()
    finally:
        for s in servers:
            s.shutdown()
    ok = all(c["ok"] for c in checks.values())
    out = json.dumps({"browser": browser_name, "headless": headless, "phone": phone, "all_ok": ok, "checks": checks}, indent=1, ensure_ascii=False)
    (ROOT / "docs" / f"walkthrough_{browser_name}{'_phone' if phone else ''}.json").write_text(out + "\n", encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(out)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
