"""Tiny local helper: receives the PNG from icon-studio.html and writes tools/icon-render.png.

Run:  python tools/save_server.py      (listens on 127.0.0.1:8124 only)
"""
import base64
import http.server
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'icon-render.png')


class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get('Content-Length', 0))).decode('ascii', 'ignore')
        if body.startswith('data:image/png;base64,'):
            with open(OUT, 'wb') as f:
                f.write(base64.b64decode(body.split(',', 1)[1]))
            print('saved', OUT, flush=True)
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(b'ok')

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    http.server.HTTPServer(('127.0.0.1', 8124), Handler).serve_forever()
