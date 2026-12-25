"""The hand-off through the case assistant on the card page itself (/), as a first visitor does it:
no reload between the answer and the card, mouse or keyboard, desktop or phone.

  path   the offered question -> the consent window starts with nothing ticked -> the holder ticks
         two lines -> "Add to my card" -> the same page shows the new line and what the site saw,
         with no error; the advice desk contacts nobody else; a reload shows the same
  hop A  the advice desk is replaced by one that passes the card lines on (test only, the network
         file is changed on its way to the browser): refused, shown, the other site not contacted
  hop B  one that asks the other site a question without card lines: the visitor is asked in the
         chat and can answer there (the hand-off window does not cover it)

  python e2e/assistant_path.py [--browser msedge|chromium] [--phone] [--keyboard] [--shots DIR] [--no-write]
Prints JSON; exit 0 only if every check passes. Result in docs/assistant_path*.json.
"""
import json, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "probe"))
from run_probe import REAL  # noqa: E402
sys.path.insert(0, str(ROOT))
sys.modules.pop("serve", None)
import serve  # noqa: E402

H, P, D = (serve.ORIGIN[k] for k in "HPD")
ASK = "Ask the repair advice desk whether my phone is worth repairing."
CLEAN = "Do you sell phone screens?"
KEYBOARD, PHONE = "--keyboard" in sys.argv, "--phone" in sys.argv
SHOTS = Path(sys.argv[sys.argv.index("--shots") + 1]) if "--shots" in sys.argv else None
checks = {}


def check(name, ok, detail=None):
    checks[name] = {"ok": bool(ok), **({"detail": detail} if detail is not None else {})}


def shot(page, name, full=False):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / f"{name}{'_phone' if PHONE else ''}{'_kb' if KEYBOARD else ''}.png"), full_page=full)


def press(page, selector, key="Enter"):
    """Click with the mouse, or reach the element with Tab and press a key, as a keyboard user would."""
    page.wait_for_selector(selector, timeout=30000)
    if not KEYBOARD:
        page.click(selector)
        return
    for _ in range(80):
        if page.evaluate("s => document.activeElement === document.querySelector(s)", selector):
            page.keyboard.press(key)
            return
        page.keyboard.press("Tab")
    raise AssertionError(f"{selector} cannot be reached with Tab")


def tick(page, row):
    sel = f"input[data-row={row}]"
    if not page.is_checked(sel):
        press(page, sel, "Space")


def soon(page, js, arg=None, ms=6000):
    """Poll with evaluate(): the card host's CSP has no 'unsafe-eval', which wait_for_function may need."""
    end = time.monotonic() + ms / 1000
    while not page.evaluate(js, arg):
        if time.monotonic() > end:
            return False
        page.wait_for_timeout(100)
    return True


def start(b, opts, steps=None):
    """A fresh visitor on the card page; `steps` replaces the advice desk's second scripted step."""
    ctx = b.new_context(**opts)
    to_d = []
    ctx.on("request", lambda r: to_d.append(r.url) if r.url.startswith(D) else None)
    if steps is not None:
        def swap(route):
            net = route.fetch().json()
            front = net["tools"][0]["x-scripted"]
            front["steps"] = [front["steps"][0], *steps]
            route.fulfill(json=net, headers={"Access-Control-Allow-Origin": "*"})
        ctx.route("**/repair_advice.network.json", swap)
    page = ctx.new_page()
    page.goto(H + "/")
    page.wait_for_selector("#rows tbody tr")
    assert soon(page, "() => window.__hcAssistant !== undefined", ms=20000), "the assistant did not start"
    page.focus("#ns-input")
    page.keyboard.type(ASK)
    press(page, "#ns-send")
    press(page, "#hc-contact-allow")
    page.wait_for_selector("#hc-share", timeout=20000)
    return ctx, page, to_d


def hops(page):
    return page.evaluate("() => window.__nsweb.trace.events.filter(e => e.kind === 'handoff_further_hop').map(e => ({target: e.target, decision: e.decision}))")


def path(b, opts):
    ctx, page, to_d = start(b, opts)
    boxes = page.eval_on_selector_all("input[data-row]", "els => els.map(e => ({id: e.dataset.row, checked: e.checked}))")
    check("consent window starts with nothing ticked", boxes and not any(x["checked"] for x in boxes), boxes)
    shot(page, "1_consent")
    if not any(x["checked"] for x in boxes):  # pressed too early: nothing goes, the window says why and stays
        press(page, "#hc-share")
        said = page.inner_text("#hc-pick-hint")
        check("'Share' with nothing ticked sends nothing and says what to do", "Nothing is ticked yet" in said and page.is_enabled("#hc-share"), said)
        shot(page, "1b_nothing_ticked")
    before = page.locator("#rows tbody tr").count()
    tick(page, "r2"); tick(page, "r3")
    shot(page, "2_ticked")
    press(page, "#hc-share")
    page.wait_for_selector("#hc-add", timeout=30000)
    answer = page.inner_text("#hc-answer")
    shot(page, "3_answer")
    press(page, "#hc-add")
    row = soon(page, "n => document.querySelectorAll('#rows tbody tr').length === n + 1", before)
    last = page.locator("#rows tbody tr").last.inner_text()
    check("same page, no reload: the answer is a new line on the card", row and answer[:60] in last and P in last, last[:200])
    saw_ok = soon(page, "p => { const t = document.querySelector('#saw').textContent; return t.includes(p) && !t.includes('No site has asked'); }", P, 3000)
    saw = page.inner_text("#saw")
    check("same page, no reload: 'What each site saw' names the site and the two lines",
          saw_ok and "you shared 2 lines" in saw and "fault: " in saw and "tried: " in saw, saw[:400])
    soon(page, "() => [...document.querySelectorAll('.ns-msg.bot')].some(m => m.textContent.includes('Second Opinion'))", ms=20000)
    page.wait_for_timeout(800)
    err = page.inner_text("#errors").strip()
    check("no error is shown when the holder did nothing wrong", err == "", err)
    check("the advice desk tried no further hop and the parts desk was not contacted", not hops(page) and not to_d, {"hops": hops(page), "to_d": to_d[:3]})
    shot(page, "4_after", full=True)
    page.evaluate("document.querySelector('#saw').scrollIntoView({block: 'center'})")
    shot(page, "5_saw")
    page.reload()
    page.wait_for_selector("#saw .saw-origin")
    check("a reload shows the same", page.locator("#rows tbody tr").last.inner_text() == last and page.inner_text("#saw") == saw)
    ctx.close()


def hop_with_lines(b, opts):
    ctx, page, to_d = start(b, opts, [{"call": "parts_desk", "args": {"request": "{request}"}}])
    tick(page, "r2"); tick(page, "r3")
    press(page, "#hc-share")
    press(page, "#hc-add")
    page.wait_for_timeout(800)
    err = page.inner_text("#errors")
    check("a partner that passes card lines on is refused and the holder sees it",
          "further_hop" in err and "refused" in err and any(h["decision"] == "refused" and h["target"].startswith(D) for h in hops(page)), {"shown": err, "hops": hops(page)})
    check("the other site was never contacted", not to_d, to_d[:3])
    shot(page, "6_refused")
    ctx.close()


def hop_without_lines(b, opts):
    ctx, page, to_d = start(b, opts, [{"call": "parts_desk", "args": {"request": CLEAN}}])
    tick(page, "r2")
    press(page, "#hc-share")
    page.wait_for_selector(".ns-consent", state="attached", timeout=30000)
    shot(page, "7_hop_asked")
    try:
        page.click(".ns-consent-actions button[data-d=decline]", timeout=4000)
        reached = True
    except PWTimeout:
        reached = False
    asked = page.evaluate("() => document.querySelector('.ns-consent').textContent")
    check("a partner's own question to another site is asked in the chat, word for word, and can be answered there",
          reached and CLEAN in asked and D.split("//")[1] in asked, asked[:200])
    done = False
    if reached:
        press(page, "#hc-add")
        done = soon(page, "() => document.querySelectorAll('#rows tbody tr').length === 8")
    check("after a 'no' the answer still comes back to the card and nothing reached the other site", done and not to_d and not page.inner_text("#errors").strip(), to_d[:3])
    ctx.close()


def main():
    browser_name = sys.argv[sys.argv.index("--browser") + 1] if "--browser" in sys.argv else "msedge"
    servers = serve.start(list("HPD"))
    try:
        with sync_playwright() as pw:
            launch = {"headless": True, **REAL}
            if browser_name == "msedge":
                launch["channel"] = "msedge"
            b = pw.chromium.launch(**launch)
            try:
                opts = pw.devices["Pixel 7"] if PHONE else {"viewport": {"width": 1366, "height": 900}}
                if PHONE:
                    opts = {**opts, "viewport": {"width": 390, "height": 844}}
                for part in (path, hop_with_lines, hop_without_lines):
                    try:
                        part(b, opts)
                    except Exception as e:  # noqa: BLE001
                        check(f"{part.__name__}: ran to the end", False, str(e)[:300])
            finally:
                b.close()
    finally:
        for s in servers:
            s.shutdown()
    ok = all(c["ok"] for c in checks.values())
    out = json.dumps({"browser": browser_name, "phone": PHONE, "keyboard": KEYBOARD, "all_ok": ok, "checks": checks}, indent=1, ensure_ascii=False)
    if "--no-write" not in sys.argv:
        name = f"assistant_path{'_phone' if PHONE else ''}{'_keyboard' if KEYBOARD else ''}.json"
        (ROOT / "docs" / ("public" if serve.PUBLIC else "") / name).write_text(out + "\n", encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(out)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
