"""Local HTTP entry point for Scriptor."""
from html import escape
import threading
from urllib.parse import urlsplit
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/favicon.ico": ("assets/scriptor.ico", "image/x-icon"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/i18n.js": ("i18n.js", "text/javascript; charset=utf-8"),
    "/locale-packs.js": ("locale-packs.json", "text/javascript; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/printing.js": ("printing.js", "text/javascript; charset=utf-8"),
    "/notebook.js": ("notebook.js", "text/javascript; charset=utf-8"),
    "/profiles.js": ("profiles.js", "text/javascript; charset=utf-8"),
    "/vendor/bidi-js/bidi.min.js": ("vendor/bidi-js/bidi.min.js", "text/javascript; charset=utf-8"),
    "/photo-worker.js": ("photo-worker.js", "text/javascript; charset=utf-8"),
    "/photo.js": ("photo.js", "text/javascript; charset=utf-8"),
    "/hyphenation/hyph-ru.tex": ("hyphenation/hyph-ru.tex", "text/plain; charset=utf-8"),
}

CONTENT_POLICY = (
    "default-src 'none'; script-src 'self'; worker-src 'self'; "
    "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
    "connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'"
)


class Handler(BaseHTTPRequestHandler):
    ui_languages = ()

    def send_data(self, status, content_type, data):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", CONTENT_POLICY)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlsplit(self.path).path
        asset = ASSETS.get(path)
        if asset is None:
            self.send_error(404)
            return
        name, content_type = asset
        data = (ROOT / name).read_bytes()
        if path == "/locale-packs.js":
            data = b"const expandedLocales = " + data + b";"
        if path == "/" and self.ui_languages:
            languages = escape(" ".join(self.ui_languages), quote=True).encode("ascii")
            marker = b'name="scriptor-system-languages" content="'
            data = data.replace(marker, marker + languages, 1)
        self.send_data(200, content_type, data)

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Scriptor")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(url, flush=True)
        if not args.no_browser:
            threading.Timer(0.3, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
