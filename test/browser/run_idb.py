"""Runs test/browser/idb_store.html in Chromium, Edge and WebKit (real IndexedDB). python test/browser/run_idb.py"""
import json, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[2]
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8711", "--bind", "127.0.0.1", "-d", str(ROOT)],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen("http://127.0.0.1:8711/src/index.js", timeout=1); break
        except Exception: time.sleep(0.2)
    res, ok = {}, True
    with sync_playwright() as pw:
        for name, bt, kw in (("chromium", pw.chromium, {}), ("msedge", pw.chromium, {"channel": "msedge"}), ("webkit", pw.webkit, {})):
            b = bt.launch(**kw); p = b.new_page()
            p.goto("http://127.0.0.1:8711/test/browser/idb_store.html")
            p.wait_for_function("window.__result && window.__result.ok !== undefined", timeout=10000)
            res[f"{name} {b.version}"] = r = p.evaluate("window.__result"); ok &= r["ok"]; b.close()
    print(json.dumps(res, indent=1)); sys.exit(0 if ok else 1)
finally:
    srv.terminate()
