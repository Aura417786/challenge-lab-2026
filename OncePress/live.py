"""A read-only companion for a fresh local pair.

Choose the two runs on the command line. Open the printed loopback link.
The browser can follow a single in-memory stream. It cannot change an order,
execute code, request a file by path or start another run.
"""

import argparse
import json
import re
import secrets
import sys
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Lock, Thread

from isolation import CASES, CONDITIONS
from show import PAIRS, run

MIMES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".woff2": "font/woff2",
}
SHELL = ("watch.html", "watch.js", "watch.css")


def assets(base):
    if not all((base / name).is_file() for name in SHELL):
        raise FileNotFoundError("Build the viewer first with npm run build")
    names = list(SHELL)
    for p in base.glob("ibm-plex-*.woff2"):
        if re.fullmatch(r"ibm-plex-[a-zA-Z0-9-]+\.woff2", p.name):
            names.append(p.name)
    result = {}
    for name in names:
        p = base / name
        if p.is_symlink() or p.stat().st_size > 2_000_000:
            raise ValueError("Unexpected browser asset")
        result["/" + name] = (MIMES[p.suffix], p.read_bytes())
    return result


class Stream:
    def __init__(self):
        self.ready = Event()
        self.items = []
        self.lock = Lock()
        self.token = secrets.token_hex(24)

    def push(self, event):
        with self.lock:
            self.items.append(event)

    def packet(self):
        with self.lock:
            return json.dumps(self.items, allow_nan=False).encode("ascii")


@contextmanager
def serve(files, stream):
    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(3)

        def log_message(self, *args):
            pass

        def do_GET(self):
            code = 404
            mime, data = "text/plain", b"Not found"
            host = self.headers.get("Host")
            origin = self.headers.get("Origin")
            if host == authority and origin in (None, "http://" + authority):
                if self.path in files:
                    code = 200
                    mime, data = files[self.path]
                elif self.path == "/progress" and secrets.compare_digest(
                    self.headers.get("X-Once-View", "").encode("latin-1"),
                    stream.token.encode("ascii"),
                ):
                    code = 200
                    stream.ready.set()
                    mime, data = "application/json", stream.packet()
            try:
                self.send_response(code)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("Referrer-Policy", "no-referrer")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header(
                    "Content-Security-Policy",
                    "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; img-src data: 'self'; form-action 'none'; object-src 'none'",
                )
                self.end_headers()
                self.wfile.write(data)
            except (ConnectionError, TimeoutError):
                pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as http:
        authority = f"127.0.0.1:{http.server_port}"
        thread = Thread(
            target=http.serve_forever, kwargs={"poll_interval": 0.1}, daemon=True
        )
        thread.start()
        try:
            yield f"http://{authority}/watch.html#watch-{stream.token}"
        finally:
            http.shutdown()
            thread.join()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--order", type=int, default=1, choices=range(1, len(CASES) + 1))
    ap.add_argument("--condition", choices=CONDITIONS, default="after-busy")
    ap.add_argument("--pair", choices=PAIRS, default="read")
    ap.add_argument(
        "--out", type=Path, help="Optional fresh capture for the static viewer"
    )
    ap.add_argument(
        "--hold",
        type=int,
        default=120,
        help="Keep the completed view available for 5–600 seconds",
    )
    a = ap.parse_args()
    if a.out and (a.out.exists() or not a.out.parent.is_dir()):
        ap.error("Use a fresh output path in an existing directory")
    if not 5 <= a.hold <= 600:
        ap.error("Use a hold period between 5 and 600 seconds")
    stream = Stream()
    with serve(assets(Path(__file__).resolve().parent / "dist"), stream) as url:
        print("Open this link locally within 120 seconds. Keep it private.", flush=True)
        print(url, flush=True)
        if not stream.ready.wait(120):
            sys.exit("No viewer connected. No agent run started.")
        try:
            book = run(a.order, a.condition, a.pair, stream.push)
            if a.out:
                with a.out.open("x", encoding="utf-8", newline="\n") as f:
                    json.dump(book, f, indent=2, allow_nan=False)
                    f.write("\n")
        except Exception:
            stream.push({"type": "failed"})
            Event().wait(1.5)
            raise
        print("Local pair complete.", book["complete"]["traces"], "traces.", flush=True)
        print(
            "Serving the result for",
            a.hold,
            "seconds. Ctrl+C closes the viewer.",
            flush=True,
        )
        Event().wait(a.hold)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Viewer closed.")
