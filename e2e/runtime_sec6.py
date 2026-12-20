"""[AW] §6 runtime checks and the BYOK path, on the runtime this repo ships (host/runtime, with
the Handoff Card patch: engine.js, runner.js, llm.js, ui.js; see host/runtime/HANDOFF_PATCH.md).

Part 1, one page per case (e2e/sec6/index.html?case=..., mock model, no key), the peer is the
parts desk demo site D on its own origin:
  consent    decline: nothing reaches D; allow: the visitor is asked before the first request to D
  private    private context does not go to the peer unless the caller's allow rule names the field
  limits     an invalid network, a composition cycle, an over-budget request and a denied origin stop
             with a visible error, and no peer run is reported as ok
  cycle UI   the cycle is also said in the runtime's chat, not only in its log (e2e/sec6/cycle-ui.html)
Part 2, BYOK on the real demo page of P (Second Opinion Repair Advice), through the runtime's own
settings store and chat: the visitor's key is saved in this browser, the site's published BYOK router
(api.otari.ai) is answered by a fake provider inside the test (Playwright route, nothing leaves the
machine), P calls its internal agent and, after the visitor allows it, D's network, which runs in
this browser on the same router. Counted at the network level: requests that carry the key (URL,
any header including cookies, body) to our origins must be 0; to the provider, every model call.

  python e2e/runtime_sec6.py [--browser msedge|chromium] [--shots]
Prints JSON; exit 0 only if every check passes. Result in docs/runtime_sec6.json.
"""
import json, secrets, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "probe"))
from run_probe import REAL  # noqa: E402
sys.path.insert(0, str(ROOT))
sys.modules.pop("serve", None)
import serve  # noqa: E402

O = serve.ORIGIN
P, D = O["P"], O["D"]
PROBE_DIR = ROOT / "e2e" / "sec6"
R = "http://127.0.0.8:8708"          # the probe pages (test only)
PROVIDER = "https://api.otari.ai/api/v1"  # P's published byok_router; answered by the fake below
SHOTS = ROOT / "docs" / "shots" / ("public" if serve.PUBLIC else "")
checks = {}


def check(name, ok, detail=None):
    checks[name] = {"ok": bool(ok), **({"detail": detail} if detail is not None else {})}


class ProbeHandler(serve.Handler):
    site = "R"

    def translate_path(self, path):
        clean = path.split("?")[0]
        if clean.startswith("/runtime/") or clean == "/assistant.css":
            p = (ROOT / "host" / clean.lstrip("/")).resolve()
            if (ROOT / "host") in p.parents:
                return str(p)
        return super(serve.Handler, self).translate_path(path)


def start_probe_origin():
    global PROBE_DIR
    if serve.PUBLIC:  # the fixtures name the local parts desk: copy them with the deployed origin
        import shutil, tempfile
        PROBE_DIR = Path(tempfile.mkdtemp(prefix="hc_probe_")) / "sec6"
        shutil.copytree(ROOT / "e2e" / "sec6", PROBE_DIR)
        for f in PROBE_DIR.rglob("*"):
            if f.is_file() and f.suffix in (".json", ".html"):
                t = f.read_text(encoding="utf-8")
                f.write_text(t.replace(serve.ORIGIN_LOCAL["D"], D).replace("127.0.0.4:8704", D.split("//")[1]), encoding="utf-8", newline="")
    srv = ThreadingHTTPServer(("127.0.0.8", 8708), partial(ProbeHandler, directory=str(PROBE_DIR)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def shot(page, name):
    if "--shots" in sys.argv:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / name), full_page=True)


# ---------------------------------------------------------------- fake provider (OpenAI-compatible SSE)
def fake_args(params):
    out = {}
    for k, v in (params or {}).get("properties", {}).items():
        t = v.get("type")
        out[k] = v["enum"][0] if v.get("enum") else 1 if t in ("number", "integer") else False if t == "boolean" else [] if t == "array" else {} if t == "object" else "probe request: is a repair worth it?"
    return out


def fake_reply(body):
    msgs = body.get("messages", [])
    last_user = max((i for i, m in enumerate(msgs) if m.get("role") == "user"), default=-1)
    after = msgs[last_user + 1:]
    tools = [t["function"] for t in body.get("tools") or [] if not t["function"]["name"].startswith(("handoff_", "book_"))]
    if tools and not any(m.get("role") == "tool" for m in after):
        calls = [{"index": i, "id": f"call_{i}_{secrets.token_hex(3)}", "type": "function",
                  "function": {"name": t["name"], "arguments": json.dumps(fake_args(t.get("parameters")))}} for i, t in enumerate(tools)]
        chunks = [{"model": "probe-model", "choices": [{"index": 0, "delta": {"tool_calls": calls}}]},
                  {"model": "probe-model", "choices": [{"index": 0, "delta": {}, "finish_reason": "tool_calls"}]}]
    else:
        chunks = [{"model": "probe-model", "choices": [{"index": 0, "delta": {"content": "BYOK probe answer (fake provider inside the test)."}}]},
                  {"model": "probe-model", "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]}]
    return "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"


def main():
    browser_name = sys.argv[sys.argv.index("--browser") + 1] if "--browser" in sys.argv else "msedge"
    servers = serve.start(["P", "D"]) + [start_probe_origin()]
    detail = {}
    try:
        with sync_playwright() as pw:
            launch = {"headless": True, **REAL}
            if browser_name == "msedge":
                launch["channel"] = "msedge"
            b = pw.chromium.launch(**launch)

            # ------------------------------------------------------------ part 1: one page per case
            rows = {}
            for case in ("consent_decline", "consent_allow", "private_default", "private_allowed", "invalid", "cycle", "budget", "denied"):
                ctx = b.new_context()
                to_peer = []
                ctx.on("request", lambda r, to_peer=to_peer: to_peer.append(r.url) if r.url.startswith(D) else None)
                page = ctx.new_page()
                errs = []
                page.on("pageerror", lambda e, errs=errs: errs.append(str(e)))
                page.goto(f"{R}/?case={case}")
                page.wait_for_function("document.querySelector('#out').textContent.startsWith('RESULT')", timeout=120_000)
                row = json.loads(page.inner_text("#out")[len("RESULT "):])
                row["requests_to_peer"] = len(to_peer)
                row["page_errors"] = errs
                rows[case] = row
                ctx.close()
            detail["cases"] = rows

            dec, alw = rows["consent_decline"], rows["consent_allow"]
            check("consent: declined, the visitor was asked and nothing reached the peer origin",
                  dec["consents"] and dec["requests_to_peer"] == 0 and not dec["peer_fetched_ok"], {k: dec[k] for k in ("consents", "requests_to_peer", "shown")})
            check("consent: allowed, the visitor was asked before the first request to the peer, then the peer ran here",
                  alw["consents"] and alw["consents"][0]["peerRequestsBefore"] == 0 and alw["requests_to_peer"] > 0 and alw["peer_fetched_ok"],
                  {k: alw[k] for k in ("consents", "requests_to_peer")})
            pd, pa = rows["private_default"], rows["private_allowed"]
            check("private context: without an allow rule the peer gets no field and never sees the value",
                  pd["peer_calls"] > 0 and all(k == [] for k in pd["keys_handed_to_peer"]) and not pd["secret_value_in_peer_trace"], pd["keys_handed_to_peer"])
            check("private context: an allow rule naming case_ref hands exactly that field, the other value stays",
                  pa["peer_calls"] > 0 and all(k == ["case_ref"] for k in pa["keys_handed_to_peer"]) and not pa["secret_value_in_peer_trace"], pa["keys_handed_to_peer"])
            for case, label in (("invalid", "an invalid network"), ("cycle", "a composition cycle"), ("budget", "a request over the third-party call limit"), ("denied", "a peer origin not in allowed_peers")):
                r = rows[case]
                check(f"limits: {label} is stopped with a visible error and no peer run is reported ok",
                      r["matches_expected"] and not r["peer_fetched_ok"] and not r["page_errors"], {"shown": r["shown"][:240], "trace_errors": r["trace_errors"]})
            check("limits: the denied origin was never contacted", rows["denied"]["requests_to_peer"] == 0)

            # ------------------------------------------------------------ cycle in the chat
            ctx = b.new_context(viewport={"width": 1180, "height": 900})
            page = ctx.new_page()
            page.goto(f"{R}/cycle-ui.html")
            page.wait_for_selector("#ns-input", timeout=20000)
            page.wait_for_function("window.__site && window.__site.engine", timeout=20000)
            page.fill("#ns-input", "Probe request")
            page.click("#ns-send")
            try:
                page.wait_for_selector(".ns-msg.ns-skip", timeout=30000)
                skip = page.inner_text(".ns-msg.ns-skip")
            except Exception:  # noqa: BLE001
                skip = ""
            check("cycle: the visitor sees in the chat that the looping call was skipped (not only in the runtime log)",
                  "already part of this request" in skip and page.locator(".ns-msg.ns-skip").is_visible(), skip)
            shot(page, "r1_cycle_visible.png")
            ctx.close()

            # ------------------------------------------------------------ part 2: BYOK on P's page
            key = "sk-hcprobe-" + secrets.token_hex(16)
            ctx = b.new_context(viewport={"width": 1180, "height": 900})
            ours, provider = [], []

            def route(rt):
                req = rt.request
                h = req.all_headers()
                blob = req.url + "\n" + json.dumps(h) + "\n" + (req.post_data or "")
                if req.url.startswith("https://api.otari.ai/"):
                    provider.append({"url": req.url, "method": req.method, "auth_has_key": h.get("authorization") == f"Bearer {key}"})
                    if req.method == "OPTIONS":
                        return rt.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS"})
                    if req.url.rstrip("/").endswith("/models"):
                        return rt.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"}, body=json.dumps({"data": [{"id": "probe-model"}]}))
                    return rt.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*", "Content-Type": "text/event-stream"}, body=fake_reply(json.loads(req.post_data or "{}")))
                ours.append({"url": req.url, "method": req.method, "has_key": key in blob})
                return rt.continue_()

            ctx.route("**/*", route)
            p = ctx.new_page()
            perrs = []
            p.on("pageerror", lambda e: perrs.append(str(e)))
            p.goto(P + "/")
            p.wait_for_function("window.__site && window.__site.engine", timeout=20000)
            p.evaluate("""async ([key, router]) => { const m = await import('/runtime/byok.js');
                m.upsertByokProfile({ name: 'probe', key, router, model: 'probe-model' }); }""", [key, PROVIDER])
            p.reload()
            p.wait_for_function("window.__site && window.__site.engine", timeout=20000)
            live = p.evaluate("({ mock: window.__site.engine.mockLLM, mode: document.getElementById('mode').textContent })")
            mark = len(provider)
            p.fill("#ns-input", "My phone's touch screen stopped responding. Is a repair worth it?")
            p.click("#ns-send")
            asked = None
            try:
                p.wait_for_selector(".ns-consent-actions button[data-d=allow]", timeout=30000)
                asked = p.inner_text(".ns-consent")
                p.click(".ns-consent-actions button[data-d=allow]")
            except Exception:  # noqa: BLE001
                pass
            try:
                p.wait_for_function("[...document.querySelectorAll('.ns-msg.bot')].some(m => m.textContent.includes('BYOK probe answer'))", timeout=60000)
                answered = True
            except Exception:  # noqa: BLE001
                answered = False
            shot(p, "r2_byok_p.png")
            ev = p.evaluate("""() => { const t = window.__nsweb.trace.events;
                return { peer: t.some(e => e.kind === 'remote_fetch' && e.phase === 'end' && e.status === 'ok' && e.peerOrigin === PEERHOST),
                         peerModelCalls: t.filter(e => e.kind === 'model_call' && e.phase === 'end' && e.origin === PEERHOST).length,
                         modelCalls: t.filter(e => e.kind === 'model_call' && e.phase === 'end').length,
                         routers: [...new Set(t.filter(e => e.kind === 'model_call').map(e => e.routerHost))] }; }""".replace("PEERHOST", json.dumps(D.split("//")[1])))
            trace_has_key = p.evaluate("k => JSON.stringify(window.__nsweb.trace.export()).includes(k)", key)
            cookies_with_key = [c["domain"] for c in ctx.cookies() if key in c["value"]]
            ctx.close()
            b.close()

            chat_calls = [x for x in provider[mark:] if x["method"] == "POST"]
            check("BYOK: with the visitor's key the page runs a live model (not the scripted demo)", live["mock"] is False and "your key" in live["mode"], live)
            check("BYOK: P's network ran on the visitor's provider and answered", answered and ev["modelCalls"] > 0 and ev["routers"] == ["api.otari.ai"], ev)
            check("BYOK: the visitor allowed D, and D's network ran in this browser on the same router (its agents made model calls)",
                  bool(asked) and D.split("//")[1] in asked and ev["peer"] and ev["peerModelCalls"] > 0, {"asked": (asked or "")[:160], "peer_model_calls": ev["peerModelCalls"]})
            check("BYOK: every model call went to the provider with the key as Authorization",
                  chat_calls and all(x["auth_has_key"] for x in chat_calls), {"provider_requests": len(provider), "model_calls": len(chat_calls)})
            check("BYOK: requests carrying the key to our servers (P, D, any header, cookie, URL or body): 0",
                  not [x for x in ours if x["has_key"]], {"requests_to_our_origins": len(ours), "with_key": len([x for x in ours if x["has_key"]]),
                                                          "to_D": len([x for x in ours if x["url"].startswith(D)])})
            check("BYOK: no cookie holds the key and the runtime trace (exportable) does not contain it", not cookies_with_key and not trace_has_key,
                  {"cookies_with_key": cookies_with_key, "trace_has_key": trace_has_key})
            check("BYOK: no page errors", not perrs, perrs[:5])
    finally:
        for srv in servers:
            srv.shutdown()
    ok = all(c["ok"] for c in checks.values())
    out = json.dumps({"browser": browser_name, "all_ok": ok, "passed": sum(c["ok"] for c in checks.values()), "total": len(checks),
                      "checks": checks, "detail": detail}, indent=1, ensure_ascii=False)
    (ROOT / "docs" / "public").mkdir(exist_ok=True) if serve.PUBLIC else None
    (ROOT / "docs" / ("public" if serve.PUBLIC else "") / "runtime_sec6.json").write_text(out + "\n", encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps({"all_ok": ok, "checks": {k: v["ok"] for k, v in checks.items()}}, indent=1, ensure_ascii=False))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
