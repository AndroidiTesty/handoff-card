"""Run hc_test.py against our own origins and check the expected outcomes (plan step 8).

  H  card host (+ runtime)       must conform           exit 0
  S  Quickfix Repair             must conform           exit 0
  D  Parts Desk                  must conform           exit 0
  P  Second Opinion (peer)       must conform           exit 0
  G  the organiser's guesthouse  must conform           exit 0   (a site we did not write, one line and one public file (10 lines) added)
  N  site without a card         "not adopted"          exit 2
  X  broken site (on purpose)    must fail              exit 1, core: no

Starts the local origins itself (serve.py). Results: docs/conformance/<key>.json and .txt.
  python conformance/selftest.py [--browser msedge|chromium]
"""
import json, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import serve  # noqa: E402

EXPECT = [("H", 0), ("S", 0), ("D", 0), ("P", 0), ("G", 0), ("N", 2), ("X", 1)]
OUT = ROOT / "docs" / "conformance"


def main():
    browser = sys.argv[sys.argv.index("--browser") + 1] if "--browser" in sys.argv else "msedge"
    OUT.mkdir(parents=True, exist_ok=True)
    servers = serve.start(list(serve.SITES))
    rows, ok_all = [], True
    try:
        for key, want in EXPECT:
            url = serve.ORIGIN[key]
            r = subprocess.run([sys.executable, str(ROOT / "conformance" / "hc_test.py"), url, "--browser", browser, "--quiet",
                                "--json", str(OUT / f"{key}.json")], capture_output=True, text=True, encoding="utf-8", timeout=900)
            (OUT / f"{key}.txt").write_text(r.stdout, encoding="utf-8")
            res = json.loads((OUT / f"{key}.json").read_text(encoding="utf-8"))
            if res.get("adopted"):
                app = [x for x in res["results"] if not x["reason"].startswith("role not tested")]
                cnt = {s: sum(1 for x in app if x["status"] == s) for s in ("PASS", "FAIL", "N/A")}
                summary = f"roles {'+'.join(res['roles'])} · core {'yes' if res['core'] else 'no'} · 0.1 {'yes' if res['conforms'] else 'no'} · {cnt['PASS']} pass, {cnt['FAIL']} fail, {cnt['N/A']} n/a of {len(app)}"
            else:
                summary = "not adopted: " + res["reason"]
            good = r.returncode == want
            ok_all &= good
            rows.append({"site": key, "url": url, "exit": r.returncode, "expected": want, "ok": good, "summary": summary})
            print(f"{'OK  ' if good else 'BAD '} {key} {url} exit {r.returncode} (expected {want}) · {summary}", flush=True)
    finally:
        for s in servers:
            s.shutdown()
    (OUT / "selftest.json").write_text(json.dumps({"browser": browser, "all_ok": ok_all, "runs": rows}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return 0 if ok_all else 1


if __name__ == "__main__":
    sys.exit(main())
