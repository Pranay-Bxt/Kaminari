"""Hands Kaminari to the iPhone over the home Wi-Fi: python copy_to_phone.py, then scan the code. Closes after 15 minutes."""
import json, secrets, time
from base64 import b64encode
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import quote

import segno

import lights

PORT = 4301


def build():
    data = lights.load()
    if data["blaster"]["version"] != 3.5 or data["blaster"]["control_type"] != 1:
        raise SystemExit("phone.py only speaks to blasters with protocol 3.5 and command style 1.")
    bundle = {"blaster": {k: data["blaster"][k] for k in ("ip", "key")}, "strip_on": bool(data.get("strip_on")),
              "buttons": data["buttons"], "looks": data["looks"],
              "page": {path: [kind, b64encode((lights.WEB / file).read_bytes()).decode()] for path, (file, kind) in lights.ASSETS.items()}}
    source = lights.WEB.with_name("phone.py").read_text(encoding="utf-8")
    assert source.count("\nBUNDLE = {}") == 1
    return source.replace("\nBUNDLE = {}", f"\nBUNDLE = json.loads({json.dumps(json.dumps(bundle))})").encode()


class Once(BaseHTTPRequestHandler):
    path_wanted = "/" + "".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(8))

    def do_GET(self):
        if not secrets.compare_digest(self.path.encode(), self.path_wanted.encode()):
            return self.send_error(404)
        body = build()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        print("\n  Copied. Now start Kaminari on your iPhone.", flush=True)

    def log_message(self, *args):
        pass


def main():
    build()
    link = f"http://{lights.address().split('/')[2].split(':')[0]}:{PORT}{Once.path_wanted}"
    with HTTPServer(("", PORT), Once) as server:
        print("\n  Scan this with the iPhone's camera and open it in a-Shell:\n")
        segno.make("ashell:" + quote(f"curl -o kaminari.py {link}", safe=":/"), error="l").terminal(compact=True)
        print(f"\n  Or type this in a-Shell:\n\n  curl -o $SHORTCUTS/kaminari.py {link}\n\n  Keep this window open until it says Copied.", flush=True)
        server.timeout, end = 1, time.monotonic() + 15 * 60
        while time.monotonic() < end:
            server.handle_request()


if __name__ == "__main__":
    main()
