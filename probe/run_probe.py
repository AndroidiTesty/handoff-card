"""Embed-binding probe (plan step 1). Starts two loopback origins and drives
browsers through the window + postMessage bridge.

H (card host)       http://127.0.0.1:8701
S (requesting site) http://127.0.0.2:8702   (different *site*, not only port,
                                             so third-party storage partitioning applies)
Usage: python run_probe.py [--headful-check] > results.json
"""
import json, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
H, S = "http://127.0.0.1:8701", "http://127.0.0.2:8702"


def start_servers():
    procs = [subprocess.Popen([sys.executable, str(HERE / "serve.py"), h, p])
             for h, p in (("127.0.0.1", "8701"), ("127.0.0.2", "8702"))]
    import urllib.request
    for base in (H, S):
        for _ in range(50):
            try:
                urllib.request.urlopen(base + "/idb.js", timeout=1).read(); break
            except Exception:
                time.sleep(0.2)
        else:
            raise SystemExit("server did not start: " + base)
    return procs


def wait_probe(page, expr, timeout=4000):
    try:
        page.wait_for_function(expr, timeout=timeout)
        return True
    except Exception:
        return False


def get_popup(ctx, action, timeout=3000):
    """Run action, return the new window once it shows a card host page, or None."""
    try:
        with ctx.expect_page(timeout=timeout) as pi:
            action()
        pop = pi.value
        pop.wait_for_url("**/bridge.html*", timeout=timeout)
        pop.wait_for_load_state()
        pop.wait_for_function("window.__probe !== undefined", timeout=timeout)
        return pop
    except Exception:
        return None


def seed(ctx):
    p = ctx.new_page(); p.goto(H + "/seed.html")
    wait_probe(p, "window.__seeded === 4"); p.close()


def host_rows(ctx):
    p = ctx.new_page(); p.goto(H + "/read.html")
    wait_probe(p, "Array.isArray(window.__rows)")
    rows = p.evaluate("window.__rows"); p.close()
    return rows


def roundtrip(ctx, query="", gesture=True):
    """Site opens the bridge window; returns what each side observed."""
    seed(ctx)
    site = ctx.new_page()
    site.goto(f"{S}/site.html?h={H}{query}{'' if gesture else '&nogesture=1'}")
    popup = get_popup(ctx, (lambda: site.click("#go")) if gesture else (lambda: None))
    done = wait_probe(site, "window.__probe.done === true", 4000)
    sp = site.evaluate("({openReturned: __probe.openReturned, rows: __probe.rows || null, done: !!__probe.done, events: __probe.events, winClosedOrNull: __probe.win ? __probe.win.closed : null})")
    bp = popup.evaluate("window.__probe || null") if popup else None
    rows = host_rows(ctx)
    appended = [r for r in rows if r.get("field") == "answer"]
    leaked = [r for r in (sp["rows"] or []) if "CANARY" in r["text"]]
    res = {
        "popup_opened": popup is not None,
        "open_returned": sp["openReturned"],
        "bridge_saw_opener": bp and bp.get("opener"),
        "rows_received_by_site": [r["field"] for r in sp["rows"]] if sp["rows"] else None,
        "canary_leak": bool(leaked),
        "append_stored_on_H": bool(appended),
        "append_issuer_origin": appended[0]["issuer"]["origin"] if appended else None,
        "site_events_origins": sorted({e["from"] for e in sp["events"]}),
        "pass": bool(done and appended and appended[0]["issuer"]["origin"] == S and not leaked
                     and sp["rows"] and {r["field"] for r in sp["rows"]} == {"device", "fault"}),
    }
    if popup: popup.close()
    site.close()
    return res


def frame_partition(ctx):
    seed(ctx)
    top = len(host_rows(ctx))
    p = ctx.new_page(); p.goto(f"{S}/frame.html?h={H}&page=read.html")
    wait_probe(p, "window.__probe.frameRead", 4000)
    fr = p.evaluate("window.__probe.frameRead || null"); p.close()
    return {"rows_top_level_H": top, "rows_in_H_frame_on_S": fr and fr["count"],
            "partitioned": bool(fr) and fr["count"] != top}


def frame_ancestors(ctx):
    out = {}
    for fa in ("", "none"):
        p = ctx.new_page(); msgs = []
        p.on("console", lambda m: msgs.append(m.text))
        p.goto(f"{S}/frame.html?h={H}&page=bridge.html&fa={fa}")
        time.sleep(1.0)
        child = [f for f in p.frames if f != p.main_frame]
        ok = False
        if child:
            try:
                ok = child[0].evaluate("document.body && document.body.textContent.includes('bridge')")
            except Exception:
                ok = False
        out["framed_rendered_" + (fa or "no_header")] = ok
        out["console_" + (fa or "no_header")] = [m for m in msgs if "frame" in m.lower()][:1]
        p.close()
    return out


def opaque_origin(ctx):
    seed(ctx)
    site = ctx.new_page()
    site.goto((HERE / "www" / "site.html").as_uri() + f"?h={H}")
    popup = get_popup(ctx, lambda: site.click("#go"))
    site.evaluate(f"__probe.win.postMessage({{type:'request', request:'x'.repeat(32), wants:['device']}}, '{H}')")
    time.sleep(0.8)
    bp = popup.evaluate("window.__probe")
    sp = site.evaluate("({origin: location.origin, rows: __probe.rows || null})")
    popup.close(); site.close()
    return {"site_origin": sp["origin"], "bridge_got_from": [e["from"] for e in bp["log"]],
            "bridge_refused_opaque": bool(bp.get("refusedOpaque")), "rows_to_site": sp["rows"]}


# Playwright launches Chromium with --disable-popup-blocking and with
# ThirdPartyStoragePartitioning disabled (driver coreBundle.js, chromiumSwitches).
# "real" mode removes both so the probe sees what a user's browser does.
PW_DISABLED = ["AvoidUnnecessaryBeforeUnloadCheckSync", "DestroyProfileOnBrowserClose", "DialMediaRouteProvider",
               "GlobalMediaControls", "HttpsUpgrades", "LensOverlay", "MediaRouter", "PaintHolding",
               "ThirdPartyStoragePartitioning", "BlockOriginHeaderModificationOnRedirect", "Translate",
               "AutoDeElevate", "OptimizationHints", "msForceBrowserSignIn", "msEdgeUpdateLaunchServicesPreferredVersion"]
REAL = {"ignore_default_args": ["--disable-features=" + ",".join(PW_DISABLED), "--disable-popup-blocking"],
        "args": ["--disable-features=" + ",".join(f for f in PW_DISABLED if f != "ThirdPartyStoragePartitioning")]}


def run_matrix(pw, headless=True):
    targets = [
        ("chromium (pw default)", pw.chromium, {}, None),
        ("chromium real", pw.chromium, REAL, None),
        ("chromium real", pw.chromium, REAL, "Pixel 7"),
        ("msedge real", pw.chromium, {"channel": "msedge", **REAL}, None),
        ("msedge real", pw.chromium, {"channel": "msedge", **REAL}, "Pixel 7"),
        ("webkit", pw.webkit, {}, None),
        ("webkit", pw.webkit, {}, "iPhone 15"),
    ]
    out = []
    for name, bt, launch, device in targets:
        try:
            b = bt.launch(headless=headless, **launch)
        except Exception as e:
            out.append({"browser": name, "device": device, "error": str(e).splitlines()[0]}); continue
        r = {"browser": name, "version": b.version, "device": device or "desktop 1280x720", "headless": headless}

        def fresh():
            return b.new_context(**(pw.devices[device] if device else {}))
        for key, fn in [
            ("gesture_roundtrip", lambda c: roundtrip(c)),
            ("no_gesture_open", lambda c: roundtrip(c, gesture=False)),
            ("bridge_coop_same_origin", lambda c: roundtrip(c, "&bcoop=same-origin")),
            ("bridge_coop_same_origin_allow_popups", lambda c: roundtrip(c, "&bcoop=same-origin-allow-popups")),
            ("frame_partition", frame_partition),
            ("frame_ancestors", frame_ancestors),
            ("opaque_origin", opaque_origin),
        ]:
            c = fresh()
            try:
                r[key] = fn(c)
            except Exception as e:
                r[key] = {"error": str(e).splitlines()[0]}
            c.close()
        # site with COOP: needs the site page itself served with the header
        for coop in ("same-origin", "same-origin-allow-popups"):
            c = fresh()
            try:
                seed(c)
                site = c.new_page(); site.goto(f"{S}/site.html?h={H}&coop={coop}")
                pop = get_popup(c, lambda: site.click("#go"))
                done = wait_probe(site, "window.__probe.done === true", 4000)
                op = pop.evaluate("window.__probe.opener") if pop else None
                r["site_coop_" + coop.replace("-", "_")] = {"popup_opened": pop is not None, "bridge_saw_opener": op, "pass": done}
            except Exception as e:
                r["site_coop_" + coop.replace("-", "_")] = {"error": str(e).splitlines()[0]}
            c.close()
        b.close()
        out.append(r)
    return out


if __name__ == "__main__":
    procs = start_servers()
    try:
        with sync_playwright() as pw:
            res = {"H": H, "S": S, "headless": run_matrix(pw, True)}
            if "--headful-check" in sys.argv:
                # popup blocking differs headful vs headless: rerun the no-gesture case headful
                hf = []
                for name, launch in (("chromium real", REAL), ("msedge real", {"channel": "msedge", **REAL})):
                    b = pw.chromium.launch(headless=False, **launch)
                    try:  # #4437: viditelný prohlížeč zavřít čistě i po chybě, jinak zůstanou duchové v Alt+Tab
                        c = b.new_context()
                        hf.append({"browser": name, "version": b.version,
                                   "no_gesture_open": roundtrip(c, gesture=False),
                                   "gesture_roundtrip": roundtrip(c)})
                        c.close()
                    finally:
                        b.close()
                res["headful"] = hf
        print(json.dumps(res, indent=1, ensure_ascii=False))
    finally:
        for p in procs:
            p.terminate()
