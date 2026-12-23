"""Local origins for the Handoff Card demo (steps 4-7).

  H  card host        http://127.0.0.1:8701   host/ (+ /lib/ -> src/)
  S  repair shop      http://127.0.0.2:8702   demo/servis/   (embed binding + agent network)
  P  repair advice    http://127.0.0.3:8703   demo/poradna/  (peer binding, agent network)
  D  parts desk       http://127.0.0.4:8704   demo/dily/     (embed binding + agent network; also a further hop of P)
  H2 second card host http://127.0.0.5:8705   host/ again    (the holder may choose another card host, SPEC §7.2)
  X  broken site      http://127.0.0.6:8706   demo/rozbity/  (made non-conforming on purpose: negative test of hc_test.py)
  N  no card          http://127.0.0.7:8707   demo/bez_karty/ (a site that has not adopted Handoff Card)
  G  guesthouse       http://127.0.0.10:8710  adopters/tidewhistle_guesthouse/ (the organiser's example site, which we did
                                              not write, plus one <script> line and /.well-known/handoff-card.json)
Different loopback addresses, so they are different *sites* and storage partitioning applies.
Headers: H and H2 send CSP frame-ancestors 'none' and no COOP (HC-17, N5); S sends
COOP same-origin-allow-popups (compatible, N5); every site sends CORS for its public JSON files.
S, P and D get the A150 runtime at /runtime/ and its stylesheet at /assistant.css from host/
(a deployed copy carries its own).
Usage: python serve.py            (all, until Ctrl+C)
       python serve.py H          (one)
       python serve.py --dist     (the folders built by build.py, nothing mapped)
"""
import json, os, sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITES = {
    "H": ("127.0.0.1", 8701, ROOT / "host"),
    "S": ("127.0.0.2", 8702, ROOT / "demo" / "servis"),
    "P": ("127.0.0.3", 8703, ROOT / "demo" / "poradna"),
    "D": ("127.0.0.4", 8704, ROOT / "demo" / "dily"),
    "H2": ("127.0.0.5", 8705, ROOT / "host"),
    "X": ("127.0.0.6", 8706, ROOT / "demo" / "rozbity"),
    "N": ("127.0.0.7", 8707, ROOT / "demo" / "bez_karty"),
    "G": ("127.0.0.10", 8710, ROOT / "adopters" / "tidewhistle_guesthouse"),
}
HOSTS = ("H", "H2")
DEMO = ("S", "P", "D")
ORIGIN_LOCAL = {k: f"http://{h}:{p}" for k, (h, p, _) in SITES.items()}
ORIGIN = {k: f"http://{h}:{p}" for k, (h, p, _) in SITES.items()}
# HC_PUBLIC=1: the e2e scripts run against the deployed origins of deploy/public_origins.json (H2 = a second
# deployment of the card host); serve.start() then starts nothing.
PUBLIC = bool(os.environ.get("HC_PUBLIC"))
if PUBLIC:
    ORIGIN.update(json.loads((ROOT / "deploy" / "public_origins.json").read_text(encoding="utf-8")))


class Handler(SimpleHTTPRequestHandler):
    site = "H"
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
                      ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8"}

    def translate_path(self, path):
        if DIST_MODE:  # a built folder carries everything itself (build.py)
            return super().translate_path(path)
        clean = path.split("?")[0]
        if self.site in HOSTS and clean.startswith("/lib/"):
            rel = clean[len("/lib/"):]
            p = (ROOT / "src" / rel).resolve()
            if (ROOT / "src") in p.parents:
                return str(p)
        if self.site in DEMO and (clean.startswith("/runtime/") or clean.startswith("/bridge/runtime/") or clean == "/assistant.css"):
            p = (ROOT / "host" / clean.replace("/bridge/runtime/", "/runtime/", 1).lstrip("/")).resolve()
            if (ROOT / "host") in p.parents:
                return str(p)
        return super().translate_path(path)

    def end_headers(self):
        if self.site in HOSTS:
            self.send_header("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; script-src 'self' blob:")
            self.send_header("X-Content-Type-Options", "nosniff")
            if self.path.startswith("/.well-known/") or self.path.startswith("/hc/0.1/handoff.js"):
                self.send_header("Access-Control-Allow-Origin", "*")
        elif self.site == "S":
            self.send_header("Cross-Origin-Opener-Policy", "same-origin-allow-popups")
            if self.path.startswith("/.well-known/") or self.path.split("?")[0].endswith(".json"):
                self.send_header("Access-Control-Allow-Origin", "*")
        else:
            self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


class Server(ThreadingHTTPServer):
    request_queue_size = 128  # the default 5 refuses connections when a browser loads many modules at once


def start(keys):
    servers = []
    if PUBLIC:
        return servers
    for k in keys:
        host, port, root = SITES[k]
        h = type(f"Handler{k}", (Handler,), {"site": k})
        srv = Server((host, port), partial(h, directory=str(root)))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        servers.append(srv)
    return servers


DIST_MODE = False
DIST_FOLDERS = {"H": "host", "S": "quickfix", "P": "second-opinion", "D": "parts-desk", "G": "guesthouse"}


def use_dist():
    """Serve the folders made by build.py (dist/) instead of the source tree."""
    global DIST_MODE
    DIST_MODE = True
    for k, name in DIST_FOLDERS.items():
        h, p, _ = SITES[k]
        SITES[k] = (h, p, ROOT / "dist" / name)
    for k in [k for k in SITES if k not in DIST_FOLDERS]:
        del SITES[k]


if __name__ == "__main__":
    if "--dist" in sys.argv:
        use_dist()
    keys = [a for a in sys.argv[1:] if a in SITES] or list(SITES)
    start(keys)
    for k in keys:
        print(k, ORIGIN[k], flush=True)
    threading.Event().wait()
