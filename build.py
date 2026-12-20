#!/usr/bin/env python3
"""Build deployable folders: one static folder per origin, nothing mapped at serve time.

    python build.py                       -> dist/<site>/ with the local demo origins
    python build.py --origins H=https://card.example,S=https://quickfix.example,P=...,D=...,G=...
    python build.py --public              -> the public origins of the reference deployment (deploy/public_origins.json)

  dist/host/            card host: host/ + src/ as host/lib/ (+ _headers for hosts that read it)
  dist/quickfix/        Quickfix Repair (demo/servis)      + the runtime it loads (host/runtime, host/assistant.css)
  dist/second-opinion/  Second Opinion (demo/poradna)      + runtime
  dist/parts-desk/      Parts Desk (demo/dily)             + runtime
  dist/guesthouse/      the organiser's guesthouse example + our one line and one public file (10 lines) (adopters/tidewhistle_guesthouse)

Every local origin (http://127.0.0.x:87xx) in the text files is replaced by the public origin you
give, so links, card host suggestions and network URLs point to the deployed sites. Upload each
folder to any static host. The card host needs a host that sends the headers in dist/host/_headers
(SPEC HC-17: frame-ancestors 'none'); the demo sites need CORS on /.well-known/ and *.json.
Check a build locally with `python serve.py --dist` and `python conformance/hc_test.py <url>`.
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import serve  # noqa: E402

DIST = ROOT / "dist"
FOLDERS = {"H": "host", "S": "quickfix", "P": "second-opinion", "D": "parts-desk", "G": "guesthouse"}
# Headers a static host must send for each demo origin (what serve.py sends locally). Cloudflare Pages and
# Netlify read the `_headers` file; on Apache put the same lines in .htaccess. S sends COOP
# same-origin-allow-popups (N5); all demo sites allow cross-origin reads of their public files (one rule per path: Pages
# joins the values of overlapping rules, `*, *` is not a valid CORS value).
DEMO_HEADERS = {
    "S": "/*\n  Cross-Origin-Opener-Policy: same-origin-allow-popups\n  Access-Control-Allow-Origin: *\n",
    "P": "/*\n  Access-Control-Allow-Origin: *\n",
    "D": "/*\n  Access-Control-Allow-Origin: *\n",
    "G": "/*\n  Access-Control-Allow-Origin: *\n",
}
TEXT = {".html", ".js", ".mjs", ".json", ".css", ".md", ".txt", ".hocon", ""}


def build(origins):
    if DIST.exists():
        shutil.rmtree(DIST)
    for key, name in FOLDERS.items():
        src = serve.SITES[key][2]
        out = DIST / name
        shutil.copytree(src, out, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "tests"))
        if key == "H":
            shutil.copytree(ROOT / "src", out / "lib")
        if key in serve.DEMO:  # what serve.py maps from host/ at serve time
            for to in ("runtime", "bridge/runtime"):
                if not (out / to).exists():
                    shutil.copytree(ROOT / "host" / "runtime", out / to)
            shutil.copy2(ROOT / "host" / "assistant.css", out / "assistant.css")
        if key in DEMO_HEADERS and not (out / "_headers").exists():
            (out / "_headers").write_text(DEMO_HEADERS[key], encoding="utf-8", newline="\n")
    swap = {serve.ORIGIN[k]: v.rstrip("/") for k, v in origins.items()}
    changed = 0
    if swap:
        for f in DIST.rglob("*"):
            if f.is_file() and f.suffix in TEXT and f.name not in ("LICENSE", "NOTICE"):
                t = f.read_bytes()
                n = t
                for a, b in swap.items():
                    n = n.replace(a.encode(), b.encode())
                if n != t:
                    f.write_bytes(n)
                    changed += 1
    return changed


def main(argv):
    origins = {}
    if "--public" in argv:
        import json
        origins = {k: v for k, v in json.loads((ROOT / "deploy" / "public_origins.json").read_text(encoding="utf-8")).items() if k in FOLDERS}
    if "--origins" in argv:
        for pair in argv[argv.index("--origins") + 1].split(","):
            k, _, v = pair.partition("=")
            if k not in FOLDERS or not v.startswith(("http://", "https://")):
                sys.exit(f"bad --origins entry {pair!r}: use H|S|P|D|G=https://...")
            origins[k] = v
    changed = build(origins)
    for k, name in FOLDERS.items():
        files = sum(1 for f in (DIST / name).rglob("*") if f.is_file())
        print(f"dist/{name:15} {files:4} files  origin {origins.get(k, serve.ORIGIN[k])}")
    if origins:
        print(f"{changed} files had local origins replaced")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
