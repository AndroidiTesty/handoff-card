"""Local origins for the Handoff Card demo (steps 4-6).

  H  card host        http://127.0.0.1:8701   host/ (+ /lib/ -> src/)
  S  repair shop      http://127.0.0.2:8702   demo/servis/   (embed binding)
  P  repair advice    http://127.0.0.3:8703   demo/poradna/  (peer binding, agent network)
  D  parts desk       http://127.0.0.4:8704   demo/dily/     (a further hop of P)
Different loopback addresses, so they are different *sites* and storage partitioning applies.
Headers: H sends CSP frame-ancestors 'none' and no COOP (HC-17, N5); S sends
COOP same-origin-allow-popups (compatible, N5); P and D send CORS for their agent files.
Usage: python serve.py            (all four, until Ctrl+C)
       python serve.py H          (one)
"""
import sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITES = {
    "H": ("127.0.0.1", 8701, ROOT / "host"),
    "S": ("127.0.0.2", 8702, ROOT / "demo" / "servis"),
    "P": ("127.0.0.3", 8703, ROOT / "demo" / "poradna"),
    "D": ("127.0.0.4", 8704, ROOT / "demo" / "dily"),
}
ORIGIN = {k: f"http://{h}:{p}" for k, (h, p, _) in SITES.items()}


class Handler(SimpleHTTPRequestHandler):
    site = "H"
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json"}

    def translate_path(self, path):
        if self.site == "H" and path.split("?")[0].startswith("/lib/"):
            rel = path.split("?")[0][len("/lib/"):]
            p = (ROOT / "src" / rel).resolve()
            if (ROOT / "src") in p.parents:
                return str(p)
        return super().translate_path(path)

    def end_headers(self):
        if self.site == "H":
            self.send_header("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
            self.send_header("X-Content-Type-Options", "nosniff")
            if self.path.startswith("/.well-known/") or self.path.startswith("/hc/0.1/handoff.js"):
                self.send_header("Access-Control-Allow-Origin", "*")
        elif self.site == "S":
            self.send_header("Cross-Origin-Opener-Policy", "same-origin-allow-popups")
            if self.path.startswith("/.well-known/"):
                self.send_header("Access-Control-Allow-Origin", "*")
        else:
            self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


def start(keys):
    servers = []
    for k in keys:
        host, port, root = SITES[k]
        h = type(f"Handler{k}", (Handler,), {"site": k})
        srv = ThreadingHTTPServer((host, port), partial(h, directory=str(root)))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        servers.append(srv)
    return servers


if __name__ == "__main__":
    keys = [a for a in sys.argv[1:] if a in SITES] or list(SITES)
    start(keys)
    for k in keys:
        print(k, ORIGIN[k], flush=True)
    threading.Event().wait()
