"""Local helper for tools/approach_pictures.js: serves that script and saves the pictures it posts back.
Usage: python3 tools/approach_pictures.py OUTDIR   (listens on 127.0.0.1:8768 only)
Then, in the running app's console:
  await import('http://127.0.0.1:8768/approach_pictures.js'); await AP.run(AP.ids, 'http://127.0.0.1:8768/')"""
import http.server, os, re, sys
OUT = os.path.abspath(sys.argv[1]); os.makedirs(OUT, exist_ok=True); HERE = os.path.dirname(os.path.abspath(__file__))
class H(http.server.BaseHTTPRequestHandler):
    def head(self, code, typ='text/plain'):
        self.send_response(code); self.send_header('Access-Control-Allow-Origin', 'http://localhost:8767'); self.send_header('Content-Type', typ); self.send_header('Cache-Control', 'no-store'); self.end_headers()
    def do_GET(self):
        if self.path.split('?')[0] != '/approach_pictures.js': return self.head(404)
        self.head(200, 'text/javascript'); self.wfile.write(open(os.path.join(HERE, 'approach_pictures.js'), 'rb').read())
    def do_POST(self):
        n = int(self.headers.get('Content-Length', 0)); m = re.fullmatch(r'/([a-z0-9]+(?:-full)?)\.webp', self.path)
        if not m or n > 2_000_000: return self.head(400)
        open(os.path.join(OUT, m[1] + '.webp'), 'wb').write(self.rfile.read(n)); self.head(200)
    def log_message(self, *a): pass
http.server.HTTPServer(('127.0.0.1', 8768), H).serve_forever()
