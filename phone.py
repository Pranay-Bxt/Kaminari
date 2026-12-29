"""Kaminari on the iPhone itself: runs in a-Shell and talks to the IR blaster over Wi-Fi, no laptop needed.

python3 kaminari.py               opens the app
python3 kaminari.py Neon Tokyo    sends one look or button (for stickers)

copy_to_phone.py fills in BUNDLE and hands the result to the phone as kaminari.py. Only the standard
library is used, because a-Shell cannot install compiled packages.
"""
import hashlib, hmac, json, os, socket, socketserver, struct, sys, threading, time
from base64 import b64decode
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import unquote

BUNDLE = {}  # blaster, buttons, looks and the page's files; includes the blaster's key, so never share the copy
SAVED = Path(__file__).resolve().with_name("kaminari-state.json")
PORT, GAP = 4300, 0.7  # GAP: seconds between presses, the lights miss signals sent back to back
SWITCHES = {"Strip on": True, "Strip off": False}
one_at_a_time = threading.Lock()


# ---------- AES-GCM, which Python itself does not have ----------

def _sbox():
    box, p, q = [0x63] * 256, 1, 1
    while True:
        p ^= (p << 1) ^ (0x11B if p & 0x80 else 0)
        for shift in (1, 2, 4):
            q ^= q << shift
        q &= 0xFF
        if q & 0x80:
            q ^= 0x09
        box[p] = 0x63 ^ q ^ (q << 1 | q >> 7) & 0xFF ^ (q << 2 | q >> 6) & 0xFF ^ (q << 3 | q >> 5) & 0xFF ^ (q << 4 | q >> 4) & 0xFF
        if p == 1:
            return box


SBOX = _sbox()
TWICE = [(b << 1) ^ (0x11B if b & 0x80 else 0) for b in range(256)]


def round_keys(key):
    words, rcon = [list(key[i:i + 4]) for i in range(0, 16, 4)], 1
    for i in range(4, 44):
        w = words[-1]
        if i % 4 == 0:
            w = [SBOX[b] for b in w[1:] + w[:1]]
            w[0] ^= rcon
            rcon = TWICE[rcon]
        words.append([a ^ b for a, b in zip(words[i - 4], w)])
    return [sum(words[i:i + 4], []) for i in range(0, 44, 4)]


def aes_block(keys, block):
    s = [a ^ b for a, b in zip(block, keys[0])]
    for n in range(1, 11):
        s = [SBOX[s[(i + 4 * (i % 4)) % 16]] for i in range(16)]
        if n < 10:
            mixed = []
            for c in range(0, 16, 4):
                a = s[c:c + 4]
                every = a[0] ^ a[1] ^ a[2] ^ a[3]
                mixed += [a[i] ^ every ^ TWICE[a[i] ^ a[(i + 1) % 4]] for i in range(4)]
            s = mixed
        s = [a ^ b for a, b in zip(s, keys[n])]
    return bytes(s)


def gcm(key, iv, data, header=b"", decrypt=False):
    """Returns (the other side of data, tag)."""
    keys = round_keys(key)
    out = b"".join(bytes(a ^ b for a, b in zip(data[i:i + 16], aes_block(keys, iv + struct.pack(">I", i // 16 + 2))))
                   for i in range(0, len(data), 16))
    h, tag = int.from_bytes(aes_block(keys, bytes(16)), "big"), 0
    pad = lambda b: b + bytes(-len(b) % 16)
    whole = pad(header) + pad(data if decrypt else out) + struct.pack(">QQ", len(header) * 8, len(data) * 8)
    for i in range(0, len(whole), 16):
        x, v, tag = tag ^ int.from_bytes(whole[i:i + 16], "big"), h, 0
        for bit in range(127, -1, -1):
            if x >> bit & 1:
                tag ^= v
            v = v >> 1 ^ (0xE1 << 120 if v & 1 else 0)
    first = int.from_bytes(aes_block(keys, iv + b"\0\0\0\1"), "big")
    return out, (tag ^ first).to_bytes(16, "big")


# ---------- The blaster (Tuya's local protocol 3.5) ----------

START, REPLY, FINISH, HEARTBEAT, CONTROL = 3, 4, 5, 9, 13


class Blaster:
    def __init__(self, ip, key, timeout=5):
        self.key, self.number = key, 0
        self.socket = socket.create_connection((ip, 6668), timeout)
        try:
            mine = os.urandom(16)
            self.send(START, mine)
            answer = self.read(REPLY)[-48:]
            theirs = answer[:16]
            if not hmac.compare_digest(answer[16:], hmac.new(key, mine, hashlib.sha256).digest()):
                raise OSError("That device is not your IR blaster.")
            self.send(FINISH, hmac.new(key, theirs, hashlib.sha256).digest())
            self.key = gcm(key, mine[:12], bytes(a ^ b for a, b in zip(mine, theirs)))[0]
        except BaseException:
            self.close()
            raise

    def pack(self, command, payload):
        self.number += 1
        iv = os.urandom(12)
        header = struct.pack(">HIII", 0, self.number, command, len(payload) + 28)
        body, tag = gcm(self.key, iv, payload, header)
        return b"\0\0\x66\x99" + header + iv + body + tag + b"\0\0\x99\x66"

    def send(self, command, payload):
        self.socket.sendall(self.pack(command, payload))

    def exactly(self, size):
        data = b""
        while len(data) < size:
            more = self.socket.recv(size - len(data))
            if not more:
                raise OSError("The IR blaster closed the connection.")
            data += more
        return data

    def read(self, wanted):
        while True:
            start = self.exactly(18)
            _, command, size = struct.unpack(">III", start[6:])
            if start[:4] != b"\0\0\x66\x99" or not 28 <= size < 5000:
                raise OSError("The IR blaster sent something unexpected.")
            body = self.exactly(size + 4)[:-4]
            plain, tag = gcm(self.key, body[:12], body[12:-16], start[4:], decrypt=True)
            if not hmac.compare_digest(tag, body[-16:]):
                raise OSError("The IR blaster did not accept its key. Copy Kaminari from the laptop again.")
            if command == wanted:
                return plain

    def control(self, command):
        value = json.dumps(command, separators=(",", ":"))
        message = {"protocol": 5, "t": int(time.time()), "data": {"dps": {"201": value}}}
        self.send(CONTROL, b"3.5" + bytes(12) + json.dumps(message, separators=(",", ":")).encode())

    def press(self, signal):
        self.control({"control": "send_ir", "type": 0, "head": "", "key1": "1" + signal})

    def close(self):
        self.socket.close()


def find_blaster(key):
    """The router may have given the blaster another address: try every one on this Wi-Fi."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("192.0.2.1", 9))  # sends nothing, only shows our own address
        network = s.getsockname()[0].rsplit(".", 1)[0]

    def try_one(n):
        try:
            Blaster(f"{network}.{n}", key, 1.5).close()
            return f"{network}.{n}"
        except OSError:
            return None

    with ThreadPoolExecutor(64) as pool:
        return next(filter(None, pool.map(try_one, range(1, 255))), None)


def load():
    saved = json.loads(SAVED.read_text()) if SAVED.exists() else {}
    return {"strip_on": BUNDLE["strip_on"], "ip": BUNDLE["blaster"]["ip"], "recent": [], **saved}


def save(now):
    part = SAVED.with_suffix(".part")
    part.write_text(json.dumps(now))
    part.replace(SAVED)


def connect(now):
    key = BUNDLE["blaster"]["key"].encode("latin1")
    try:
        return Blaster(now["ip"], key)
    except OSError:
        try:
            ip = find_blaster(key)
        except OSError:
            ip = None
        if not ip:
            raise OSError("The IR blaster did not answer. Is this iPhone on your home Wi-Fi, and a-Shell allowed under "
                          "Settings > Privacy > Local Network?") from None
        now["ip"] = ip
        return Blaster(ip, key)


def press(name):
    with one_at_a_time:
        now = load()
        blaster = connect(now)
        try:
            for step in BUNDLE["looks"].get(name) or [name]:
                wanted = SWITCHES.get(step)
                if wanted is not None and now["strip_on"] == wanted:
                    continue
                blaster.press(BUNDLE["buttons"][step])
                if wanted is not None:
                    now["strip_on"] = wanted
                    save(now)
                time.sleep(GAP)
        finally:
            blaster.close()
        now["recent"] = [*now["recent"], name][-100:]
        save(now)


# ---------- The page, for this phone only ----------

class Page(BaseHTTPRequestHandler):
    def reply(self, status, body, kind="text/plain"):
        body = body if isinstance(body, bytes) else body.encode()
        self.send_response(status)
        self.send_header("Content-Type", f"{kind}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = unquote(self.path.split("?")[0])
        if path in BUNDLE["page"]:
            kind, body = BUNDLE["page"][path]
            return self.reply(200, b64decode(body), kind)
        if path == "/state":
            now = load()
            return self.reply(200, json.dumps({"looks": BUNDLE["looks"], "buttons": list(BUNDLE["buttons"]), "phone": True,
                                               "strip_on": now["strip_on"], "recent": now["recent"]}), "application/json")
        return self.reply(404, "Not found.")

    def do_POST(self):  # only the page itself presses; other web pages cannot, see below
        name = unquote(self.path).removeprefix("/press/")
        if self.headers.get("Origin", "") not in ("", f"http://{self.headers.get('Host')}"):
            return self.reply(403, "Only Kaminari itself can do that.")
        if name not in BUNDLE["looks"] and name not in BUNDLE["buttons"]:
            return self.reply(404, "There is no look or button with that name.")
        try:
            press(name)
        except Exception as e:
            return self.reply(502, str(e))
        self.reply(200, f"Sent {name}.")

    def log_message(self, *args):
        pass


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = daemon_threads = True


def answers():
    try:
        socket.create_connection(("127.0.0.1", PORT), 1).close()
        return True
    except OSError:
        return False


def serve(opened=lambda: None):
    """iOS closes the connection while the app sleeps in the background, so start again whenever it stops answering."""
    while True:
        server = Server(("127.0.0.1", PORT), Page)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        opened()
        opened = lambda: None
        while answers():
            time.sleep(1)
        try:
            server.server_close()
        except OSError:
            pass


def main():
    name = " ".join(sys.argv[1:])
    if not name:
        address = f"http://127.0.0.1:{PORT}/"
        print(f"Kaminari is running at {address}")
        return serve(lambda: os.system(f"internalbrowser {address}") if sys.platform == "ios" else None)
    if name not in BUNDLE["looks"] and name not in BUNDLE["buttons"]:
        sys.exit(f"There is no look or button called {name}.")
    try:
        press(name)
    except OSError as e:
        sys.exit(str(e))
    print(f"Sent {name}.")


if __name__ == "__main__":
    main()
