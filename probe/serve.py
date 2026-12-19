"""Probe server: serves probe/www on one loopback address and port.

Headers are chosen per request from the query string, so one file can be
served with or without them:
  ?coop=<value>   -> Cross-Origin-Opener-Policy: <value>
  ?fa=none        -> Content-Security-Policy: frame-ancestors 'none'
Usage: python serve.py <host> <port>
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

WWW = Path(__file__).resolve().parent / "www"


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        q = parse_qs(urlsplit(self.path).query)
        if "coop" in q:
            self.send_header("Cross-Origin-Opener-Policy", q["coop"][0])
        if q.get("fa") == ["none"]:
            self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    host, port = sys.argv[1], int(sys.argv[2])
    ThreadingHTTPServer((host, port), partial(Handler, directory=str(WWW))).serve_forever()
