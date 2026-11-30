"""Serve the unchanged prototype; restrict the history strip to the selected traversal.
This capture-only presentation filter removes future columns; no values are changed.
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2] / 'app'
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)
    def do_GET(self):
        if self.path.split('?')[0] == '/src/main.js':
            src = (ROOT / 'src/main.js').read_text()
            old = 'history: stationHistory(index, selected),'
            assert src.count(old) == 1
            src = src.replace(old, 'history: stationHistory(index, selected).slice(0, travIdx + 1),')
            body = src.encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()
if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1', 8766), Handler).serve_forever()
