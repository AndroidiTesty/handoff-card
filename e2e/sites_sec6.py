"""Plan step 7: the three demo sites against [AW] §6 (MVP interoperability checks), locally.

For each demo site (S Quickfix Repair, D Parts Desk, P Second Opinion Repair Advice):
  static   manifest, a network with at least two LLM agents, CORS on the network file,
           /.well-known/handoff-card.json with valid descriptors (SPEC §4.1, §7.2)
  browser  the site's own network runs in Edge with the REAL flags (docs/probe.md) on the
           site's published default router (scripted demo, no model, no key): the front agent
           calls an internal agent and a registered local site action; S books a technician
           after the runtime's confirmation card (target origin and exact arguments) and reads
           it back; S and D get card lines through the one-line component and write the answer
           back; P loads D's network from a second origin only after the visitor allows it and
           runs it in the browser; the holder can switch S to another card host (H2).
Not here: the BYOK path, "the second site never receives the key", private context at the
peer and the four visible errors are properties of the runtime; they were run for this
runtime (588a6b1) in step 2 (`../runtime_check/beh/po_588a6b1_result.json`) and are run again
on the deployed origins in step 10.

  python e2e/sites_sec6.py [--browser msedge|chromium] [--shots]
Prints JSON; exit 0 only if every check passes. Result also in docs/sites_sec6.json.
"""
import json, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "probe"))
from run_probe import REAL  # noqa: E402
sys.path.insert(0, str(ROOT))
sys.modules.pop("serve", None)
import serve  # noqa: E402

O = serve.ORIGIN
H, H2, S, P, D = O["H"], O["H2"], O["S"], O["P"], O["D"]
SHOTS = ROOT / "docs" / "shots" / ("public" if serve.PUBLIC else "")
checks = {}


def check(name, ok, detail=None):
    checks[name] = {"ok": bool(ok), **({"detail": detail} if detail is not None else {})}


def get(url):
    # a named client: Cloudflare Pages answers the default Python-urllib agent with 403
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "handoff-card-e2e/1.2"}), timeout=10) as r:
        return r.status, {k.lower(): v for k, v in r.headers.items()}, r.read()


def static(key, origin):
    st, _, b = get(origin + "/agent-manifest.json")
    man = json.loads(b)
    net = man["networks"][0]
    st2, h2, b2 = get(origin + "/" + net["hocon"].lstrip("./"))
    agents = [a for a in json.loads(b2)["tools"] if "toolbox" not in a and "class" not in a]
    check(f"{key}: manifest and a network of {len(agents)} LLM agents, CORS on the network file",
          st == 200 and st2 == 200 and len(agents) >= 2 and "access-control-allow-origin" in h2, [a["name"] for a in agents])
    _, _, wk = get(origin + "/.well-known/handoff-card.json")
    wk = json.loads(wk)
    reqs = wk.get("requests", [])
    good = all(r.get("hc") == "0.1" and r.get("purpose") and len(r["purpose"]) <= 200 and (r.get("wants") or r.get("optional")) for r in reqs)
    in_wk = any(r.get("purpose") == (net.get("handoff") or {}).get("purpose") for r in reqs)
    check(f"{key}: /.well-known/handoff-card.json says what it reads and that it writes answers; matches the manifest descriptor",
          reqs and good and all(r.get("returns") == "answer" for r in reqs) and in_wk, [r["purpose"] for r in reqs])
    return man


def events(page, kind=None):
    return page.evaluate("k => window.__nsweb.trace.events.filter(e => !k || e.kind === k).map(e => ({kind: e.kind, agent: e.agent, tool: e.tool, name: e.name, phase: e.phase, peerOrigin: e.peerOrigin, status: e.status, decision: e.decision}))", kind)


def agents_run(page):
    return sorted({e["agent"] for e in events(page, "agent") if e.get("agent")})


def shot(page, name):
    if "--shots" in sys.argv:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / name), full_page=True)


def ask(page, text):
    page.wait_for_selector("#ns-input", timeout=20000)
    page.wait_for_function("window.__site && window.__site.engine", timeout=20000)
    page.fill("#ns-input", text)
    page.click("#ns-send")


def last_bot(page):
    return page.locator(".ns-msg.bot").last.inner_text()


def main():
    browser_name = sys.argv[sys.argv.index("--browser") + 1] if "--browser" in sys.argv else "msedge"
    servers = serve.start(["H", "H2", "S", "P", "D"])
    try:
        mans = {k: static(k, O[k]) for k in ("S", "D", "P")}
        with sync_playwright() as pw:
            launch = {"headless": True, **REAL}
            if browser_name == "msedge":
                launch["channel"] = "msedge"
            b = pw.chromium.launch(**launch)
            ctx = b.new_context(viewport={"width": 1180, "height": 900})
            outgoing = []
            ctx.on("request", lambda r: outgoing.append({"url": r.url, "method": r.method}))
            card = ctx.new_page()
            card.on("dialog", lambda d: d.accept())
            card.goto(H + "/")
            card.wait_for_selector("#rows tbody tr, #load-demo:visible")  # v1.4: a first visit gets the demo case by itself
            if card.is_visible("#load-demo"):
                card.click("#load-demo")
            card.wait_for_selector("#rows tbody tr")

            # ---- S: front desk -> card lines -> scheduler -> book (confirm) -> read back -> append
            s = ctx.new_page()
            s.goto(S + "/")
            ask(s, "Book a technician for my phone.")
            s.wait_for_function("document.querySelector('.handoff-card [role=status]').textContent.includes('Press')", timeout=20000)
            with ctx.expect_page() as pi:
                s.click(".handoff-card button")
            br = pi.value
            br.wait_for_selector("#hc-share")
            for r in ("r1", "r2"):  # nothing is ticked in advance (SPEC 0.1.6)
                br.check(f"input[data-row={r}]")
            br.click("#hc-share")
            s.wait_for_selector("dialog[open] pre", timeout=20000)
            conf = s.inner_text("dialog[open] pre")
            check("S: the runtime's confirmation card names the action, target origin and exact arguments before the booking",
                  conf.startswith("book_technician") and S in conf and '"slot": "Monday 10:00"' in conf and "Acme Phone 7" in conf, conf[:300])
            shot(s, "s1_booking_confirm.png")
            s.click("dialog[open] button:has-text('Confirm actions')")
            br.wait_for_selector("#hc-add", timeout=20000)
            appended = br.inner_text("#hc-answer")
            br.click("#hc-add")
            s.wait_for_function("[...document.querySelectorAll('.ns-msg.bot')].some(m => m.textContent.includes('your card says'))", timeout=30000)
            bot = last_bot(s)
            check("S: scripted run (no model, no key) on the site's published default router", s.evaluate("window.__site.engine.mockLLM === true"))
            check("S: front agent called the internal agent scheduler", "scheduler" in agents_run(s), agents_run(s))
            done = [e["tool"] or e["name"] for e in events(s) if (e["kind"] or "").startswith("tool") or e["kind"] == "action"]
            check("S: booked, then read the booking back (read_booking summary is the answer)",
                  "Quickfix Repair booking QF-" in bot and "Screen and digitizer replacement for Acme Phone 7" in bot and "your card says: stored" in bot, bot[:300])
            check("S: answer offered to the card is the read-back booking, word for word", appended.startswith("Quickfix Repair booking QF-") and appended in bot, appended)
            shot(s, "s2_booked.png")

            # ---- S: only the steps tried are shared ("screen protector removed"): no fault, so no screen job
            s3 = ctx.new_page()
            s3.goto(S + "/")
            ask(s3, "Book a technician for my phone.")
            s3.wait_for_function("document.querySelector('.handoff-card [role=status]').textContent.includes('Press')", timeout=20000)
            with ctx.expect_page() as pi:
                s3.click(".handoff-card button")
            br3 = pi.value
            br3.wait_for_selector("#hc-share")
            br3.check("input[data-row=r3]")
            br3.click("#hc-share")
            s3.wait_for_selector("dialog[open] pre", timeout=20000)
            s3.click("dialog[open] button:has-text('Confirm actions')")
            br3.wait_for_selector("#hc-add", timeout=20000)
            only = br3.inner_text("#hc-answer")
            br3.click("#hc-skip")
            check("S: without the fault line the booking is a diagnosis for 'your phone', not a job guessed from what was tried",
                  "Diagnosis for your phone" in only and "Screen" not in only and "Acme" not in only, only)
            br3.close()
            s3.close()

            # ---- S: the holder chooses another card host (SPEC §7.2 "MUST let the holder enter another")
            s2 = ctx.new_page()
            s2.goto(S + "/")
            s2.wait_for_selector(".handoff-card .hc-change-host")
            s2.click(".handoff-card .hc-change-host")
            s2.fill(".handoff-card .hc-host-input", H2)
            s2.click(".handoff-card .hc-host-use")
            s2.wait_for_function(f"document.querySelector('.handoff-card').textContent.includes('{H2} (your choice)')", timeout=10000)
            with ctx.expect_page() as pi:
                s2.click(".handoff-card button")
            br2 = pi.value
            br2.wait_for_load_state()
            # (a static host may serve bridge.html as /bridge: Cloudflare Pages does)
            # H2 has no card: its window offers one (Z3); the holder says no, and the site gets "none"
            br2.wait_for_selector("#hc-load-demo", timeout=15000)
            br2.click("#hc-decline")
            s2.wait_for_selector("#result:not([hidden])", timeout=15000)
            check("S: holder switched to card host H2; the window opened on H2, which has no card, offered one; declined, nothing was shared",
                  br2.url.startswith(H2 + "/hc/0.1/bridge") and "Nothing was shared" in s2.inner_text("#got"), br2.url)
            br2.close()
            s2.reload()
            s2.wait_for_selector(".handoff-card .hc-change-host")
            kept = s2.inner_text(".handoff-card")
            s2.click(".handoff-card .hc-change-host")
            s2.click(".handoff-card .hc-host-reset")
            check("S: the choice is kept on reload and 'Suggested' goes back to the site's default",
                  f"{H2} (your choice)" in kept and f"{H} (suggested by this site)" in s2.inner_text(".handoff-card"), kept)
            s2.close()

            # ---- D: parts desk -> card (device only) -> catalog clerk -> read_catalog -> append
            d = ctx.new_page()
            d.goto(D + "/")
            ask(d, "Are parts for my phone in stock?")
            d.wait_for_function("document.querySelector('.handoff-card [role=status]').textContent.includes('Press')", timeout=20000)
            with ctx.expect_page() as pi:
                d.click(".handoff-card button")
            br = pi.value
            br.wait_for_selector("#hc-share")
            offered = br.eval_on_selector_all("input[data-row]", "els => els.map(e => e.dataset.row)")
            check("D: the card offers only the device line (D asks for one field)", offered == ["r1"], offered)
            br.check("input[data-row=r1]")
            br.click("#hc-share")
            br.wait_for_selector("#hc-add", timeout=20000)
            br.click("#hc-add")
            d.wait_for_function("[...document.querySelectorAll('.ns-msg.bot')].some(m => m.textContent.includes('your card says'))", timeout=30000)
            bot = last_bot(d)
            check("D: front agent called the internal agent catalog_clerk", "catalog_clerk" in agents_run(d), agents_run(d))
            check("D: answer from the site's catalogue (local action read_catalog), saved to the card",
                  "AP7-SCR-01" in bot and "3 in stock" in bot and "your card says: stored" in bot, bot[:300])
            shot(d, "d1_parts.png")

            # ---- D: nothing shared: it says so and asks for the device
            d2 = ctx.new_page()
            d2.goto(D + "/")
            ask(d2, "Are parts for my phone in stock?")
            d2.wait_for_function("document.querySelector('.handoff-card [role=status]').textContent.includes('Press')", timeout=20000)
            with ctx.expect_page() as pi:
                d2.click(".handoff-card button")
            br = pi.value
            br.wait_for_selector("#hc-share")
            br.click("#hc-decline")
            d2.wait_for_function("[...document.querySelectorAll('.ns-msg.bot')].some(m => /device|save/.test(m.textContent) && !/demo parts/.test(m.textContent))", timeout=30000)
            d2.wait_for_timeout(800)
            bot = last_bot(d2)
            check("D: after 'Don't share' it asks for the device and does not claim to have saved or looked up anything",
                  "You shared no card line" in bot and "offered to save" not in bot, bot[:300])
            d2.close()

            # ---- P: its own page; triage + local repair_costs; D loaded from a second origin after consent
            mark = len(outgoing)
            p = ctx.new_page()
            p.goto(P + "/")
            ask(p, "My phone's touch screen stopped responding after a restart and safe mode. Is a repair worth it?")
            p.wait_for_selector(".ns-consent-actions button[data-d=allow]", timeout=20000)
            before = [o for o in outgoing[mark:] if o["url"].startswith(D)]
            consent = p.inner_text(".ns-consent")
            p.click(".ns-consent-actions button[data-d=allow]")
            p.wait_for_function("[...document.querySelectorAll('.ns-msg.bot')].some(m => m.textContent.includes('Second Opinion'))", timeout=40000)
            bot = last_bot(p)
            check("P: front agent called the internal agent triage", "triage" in agents_run(p), agents_run(p))
            check("P: answer uses the local action repair_costs", "120 to 160 USD" in bot, bot[:300])
            check("P: nothing was fetched from D before the visitor allowed it", not before, before)
            peers = [e for e in events(p, "remote_call") if e.get("phase") == "start"]
            check("P: after consent, D's network was loaded from its own origin and run in this browser",
                  D.split("//")[1] in consent and any(e.get("peerOrigin") == D.split("//")[1] for e in peers), consent[:200])
            check("P -> D: only GET requests to D (public files and its action bridge), nothing posted",
                  all(o["method"] == "GET" for o in outgoing[mark:] if o["url"].startswith(D)))
            shot(p, "p1_advice.png")
            b.close()
    finally:
        for srv in servers:
            srv.shutdown()
    ok = all(c["ok"] for c in checks.values())
    out = json.dumps({"browser": browser_name, "all_ok": ok, "checks": checks}, indent=1, ensure_ascii=False)
    (ROOT / "docs" / "public").mkdir(exist_ok=True) if serve.PUBLIC else None
    (ROOT / "docs" / ("public" if serve.PUBLIC else "") / "sites_sec6.json").write_text(out + "\n", encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(out)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
