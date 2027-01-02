"""Run with: .venv\\Scripts\\python test_lights.py (needs no blaster)"""
import json
import tempfile
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import livecard
import lights

lights.DATA = Path(tempfile.mkdtemp()) / "data.json"
lights.PHONE_LOG = lights.DATA.with_name("phone-log.txt")
livecard.KEPT = lights.DATA.with_name("data-livecard.json")  # never the real key: these tests press looks
lights.GAP = 0

names = ["Pink & Purple", "Pink", "Lights Off"]
assert lights.find(names, "pink and purple") == ["Pink & Purple"]
assert lights.find(names, "PURPLE") == ["Pink & Purple"]
assert lights.find(names, "pink") == ["Pink"]
assert lights.find(names, "green") == [] == lights.find(names, "")


A, B, REAL = (lights.Blaster.pulses_to_base64([n] * 40) for n in (500, 600, 5000))
EMPTY = "AAAAAAAAAAAC"  # what the real blaster sent for a press it missed
assert lights.is_signal(REAL) and not any(map(lights.is_signal, (EMPTY, "", None, "not base64", 5)))


class FakeBlaster:
    where, sent, replies, modes = "10.0.0.9", [], [], []
    checked = staticmethod(lights.Blaster.checked)

    def __init__(self, saved):
        self.ip, self.control_type = saved["ip"], saved["control_type"]

    def heartbeat(self):
        return None if self.ip == self.where else {"Err": "905", "Error": "Device Unreachable"}

    def send_button(self, code):
        self.sent.append(code)

    def study_start(self):
        self.modes.append("on")

    def study_end(self):
        self.modes.append("off")

    def set_socketTimeout(self, seconds):
        pass

    def receive(self):
        return self.replies.pop(0) if self.replies else None

    def close(self):
        pass


def fails(action, part):
    try:
        action()
    except OSError as e:
        assert part in str(e), e
    else:
        raise AssertionError(f"expected a failure about: {part}")


fails(lambda: lights.press("x") if "x" in lights.load()["buttons"] else lights.with_blaster(None), "not set up")
lights.save({"blaster": {"id": "i", "key": "k", "ip": "10.0.0.1", "version": 3.5, "control_type": 1},
             "buttons": {"Lamp pink": A, "Strip purple": B, "Bad": EMPTY}, "looks": {"Pink & Purple": ["Lamp pink", "Strip purple"]}})

for codes, kind in ((["ir_send", "ir_study_code"], 1), (["control", "key_study"], 2), (["ir_send", "control"], 1), ([], 1)):
    assert lights.control_type(codes) == kind, codes
device = SimpleNamespace(id="new", name="Smart IR", local_key="secret", category="wnykq", function={}, status_range={},
                         status={}, local_strategy={201: {"status_code": "ir_send"}})
learned = lights.load()["buttons"]
with patch.object(lights.tinytuya, "find_device", return_value={"ip": "10.0.0.5", "version": "3.5"}):
    lights.add_blaster(device)
kept = lights.load()
assert kept["buttons"] == learned and kept["blaster"]["key"] == "secret" and kept["blaster"]["control_type"] == 1
kept["blaster"]["ip"] = "10.0.0.1"
lights.save(kept)

with patch.object(lights, "connect", FakeBlaster), \
        patch.object(lights.tinytuya, "find_device", return_value={"ip": "10.0.0.9", "version": "3.5"}) as search:
    lights.press("Pink & Purple")
    assert FakeBlaster.sent == [A, B], "a look presses its buttons in order"
    assert lights.load()["blaster"]["ip"] == "10.0.0.9", "a moved blaster is found and remembered"
    lights.press("Lamp pink")
    assert FakeBlaster.sent == [A, B, A] and search.call_count == 1

    data = lights.load()
    data["buttons"].update({"Strip on": REAL, "Strip off": REAL})
    data["looks"]["All off"] = ["Lamp pink", "Strip off"]
    lights.save(data)
    for name, sent in (("Strip on", [REAL]), ("Strip on", []), ("All off", [A, REAL]), ("All off", [A]), ("Strip on", [REAL])):
        FakeBlaster.sent.clear()
        lights.press(name)
        assert FakeBlaster.sent == sent, f"{name}: the strip's power is only sent when it has to change"

    FakeBlaster.replies = [None, {"Err": "904"}, {"dps": {"201": "x"}}, {"dps": {"202": EMPTY}}, {"dps": {"202": REAL}}]
    assert lights.learn() == REAL
    assert FakeBlaster.modes == ["off", "on", "off", "on", "off"], "an unread press switches learning on again; it ends off"
    FakeBlaster.replies = [{"dps": {"202": EMPTY}}]
    fails(lambda: lights.learn(0.05), "could not read it")
    FakeBlaster.replies = []
    fails(lambda: lights.learn(0.05), "No button seen")
    fails(lambda: lights.press("Bad"), "Map it again")

    server = lights.Server(("127.0.0.1", 0), lights.Phone)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"

    def ask(path, method="GET"):
        try:
            with urllib.request.urlopen(urllib.request.Request(base + path, method=method)) as r:
                return r.status, r.read().decode(errors="replace")
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    status, text = ask("/")
    assert status == 200 and "app.js" in text
    assert all(ask(path)[0] == 200 for path in ("/?from=home", "/kit.css", "/app.css", "/app.js", "/scanner.js", "/pictures.webp", "/album.js", "/calm.js", "/focus.js", "/tiny-gl.js", "/rays.js", "/gradient-ascii.js", "/flux-lines.js", "/micro-slats.js", "/light-tunnel.js", "/ghost-fibers.js", "/glass.js", "/flip.js", "/inter.woff2", "/standby.js", "/island.js", "/song.js", "/app.webmanifest"))
    shown = json.loads(ask("/state")[1])
    assert shown.pop("version") == max(f.stat().st_mtime for f in lights.WEB.iterdir() if f.name in {name for name, _ in lights.ASSETS.values()}), "an open page reloads when this changes"
    assert shown["looks"]["Pink & Purple"] == ["Lamp pink", "Strip purple"] and shown["recent"][-1] == "Strip on"
    assert shown.keys() == {"looks", "buttons", "strip_on", "recent", "address"} and A not in json.dumps(shown), "no key, no signals"
    FakeBlaster.sent.clear()
    assert ask("/press/Pink%20%26%20Purple") == (200, "Sent Pink & Purple.")
    assert ask("/press/Lamp%20pink", "POST")[0] == 200
    assert FakeBlaster.sent == [A, B, A]
    assert ask("/press/pink%20and%20purple") == (200, "Sent Pink & Purple.")  # the way Siri writes it
    assert ask("/press/")[0] == 404 and ask("/press/nope")[0] == 404 and ask("/data.json")[0] == 404
    FakeBlaster.where, search.return_value = "gone", {"ip": None, "version": None}
    assert ask("/press/Lamp%20pink") == (502, "The IR blaster is not on this Wi-Fi. Is it plugged in?")
    assert ask("/show")[0] == 404, "there is no window to show"
    lights.Phone.show = threading.Event()
    assert ask("/show")[0] == 200 and lights.Phone.show.is_set()
    lights.Phone.show = None
    try:
        lights.Server(("127.0.0.1", server.server_port), lights.Phone)
        raise AssertionError("a second copy must not share the port")
    except OSError:
        pass
print("ok")

import family

data = {"buttons": {"Red": lights.Blaster.pulses_to_base64(lights.Blaster.nec_to_pulses(0x00F720DF))}}
family.add(data, "Red", "Stand")
codes = {n: family.code_of(lights.Blaster.base64_to_pulses(c)) for n, c in data["buttons"].items()}
assert codes["Stand red"] == 0x00F720DF and codes["Stand off"] == 0x00F740BF and codes["Stand pink"] == 0x00F7F00F
assert "Red" not in codes and len(set(codes.values())) == 24
for code in (0x00FFA05F, 0x00FFD827, 0x00FF9A65):
    assert family.code_of(family.rebuild(lights.Blaster.nec_to_pulses(0x00F720DF), code)) == code
print("family ok")

cut, whole = ("tQiWAQMElgGWAQMEUQEDBFEBAwSWAQMElgEDBFEBAwRRAQMEUQHQ+w==",  # two real presses of the strip's power button
              "/QD6A/oDxgH6A8YBagH6A2oB+gNqAfoDagH6A2oB+gNqAfoDagH6A/0A0Ps=")
assert lights.clean(cut) is None, "a recording missing its start is not saved"
assert lights.clean(whole) == lights.strip_signal("01100000000")
assert len(lights.Blaster.base64_to_pulses(lights.clean(whole))) == 22, "one copy only, or the power button flickers"
assert (lights.strip_code(0, 6), lights.strip_code(1, 6), lights.strip_code(1, 110)) == ("01100000000", "01100000100", "01110110100")
for bits in ("01100000000", "01100000100", "11010110100", "00010110100"):  # the last two are real taps on green
    assert lights.strip_bits(lights.Blaster.base64_to_pulses(lights.strip_signal(bits))) == bits
nec = lights.Blaster.pulses_to_base64(lights.Blaster.nec_to_pulses(0x00F720DF))
assert lights.clean(nec) == nec, "the stand's signals are kept as recorded"
assert lights.clean("9wAFY3YAn5N2AND7") is None
purple = ("CQmfAfADnwFUAfADVAHwA1QB8ANUAfADnwHwA/ADnwFUAfADnwHxy1QB8APwA58B8AOfAVQB8ANUAfADVAHwA1QB8ANUAfAD8AOfAVQB8ANUAWkC8AOfAVQB8ANUAfAD8AOfAfADnwHwA58B8APVAfADnwHwA58BVAHwA1QBpmdUAfAD8AOfAfAD1QFUAfADnwHwA1QB8AOfAfADnwHwA/AD1QFUAfADVAHQ+w==")  # a real tap on the colour wheel
assert lights.strip_bits(lights.Blaster.base64_to_pulses(purple)) == "01100000100", "the check bits are dropped"
print("strip ok")

import presets

data["looks"] = {}
presets.add(data)
assert len(data["looks"]) == 10 and "Neon Tokyo" not in data["looks"], "no looks for a light you do not have"
data["buttons"]["Strip red"] = "mine"
presets.add(data, strip=True)
assert data["buttons"]["Strip red"] == "mine" and lights.clean(data["buttons"]["Strip purple"]) == data["buttons"]["Strip purple"]
assert {step for steps in data["looks"].values() for step in steps} <= set(data["buttons"])
assert data["looks"]["Stand brightness 2"] == ["Stand dimmer"] * 5 + ["Stand brighter"]
assert data["looks"]["Stand brightness 5"] == ["Stand brighter"] * 5 + ["Stand dimmer"]
print("presets ok")


def test_phone():
    """phone.py has its own encryption and its own copy of the message format: check both against the real libraries."""
    import os
    import phone
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from tinytuya.core import message_helper
    for size in (0, 1, 15, 16, 17, 48, 300):
        key, iv, header, text = os.urandom(16), os.urandom(12), os.urandom(14), os.urandom(size)
        whole = AESGCM(key).encrypt(iv, text, header)
        assert phone.gcm(key, iv, text, header) == (whole[:-16], whole[-16:])
        assert phone.gcm(key, iv, whole[:-16], header, decrypt=True) == (text, whole[-16:])

    sent = []
    pretend = object.__new__(phone.Blaster)
    pretend.key, pretend.number, pretend.close = b"0123456789abcdef", 0, lambda: None
    pretend.send = lambda command, payload: sent.append(message_helper.unpack_message(pretend.pack(command, payload), hmac_key=pretend.key, no_retcode=True))
    phone.connect, phone.GAP, phone.SAVED = lambda now: pretend, 0, Path(tempfile.mkdtemp()) / "state.json"
    phone.BUNDLE.update(blaster={"ip": "", "key": ""}, strip_on=False, page={},
                        buttons={"Strip on": "aaaa", "Strip off": "cccc", "Stand red": "bbbb"}, looks={"Look": ["Strip on", "Stand red"]})
    phone.press("Look")
    phone.press("Look")  # the strip is on already, and its one power signal would turn it off
    phone.press("Strip off")
    assert all(m.crc_good and m.cmd == 13 and m.payload.startswith(b"3.5" + bytes(12)) for m in sent)
    values = [json.loads(json.loads(m.payload[15:])["data"]["dps"]["201"]) for m in sent]
    assert values == [{"control": "send_ir", "type": 0, "head": "", "key1": "1" + s} for s in ("aaaa", "bbbb", "bbbb", "cccc")]
    assert phone.load()["recent"] == ["Look", "Look", "Strip off"] and phone.load()["strip_on"] is False
    print("phone ok")


test_phone()


def test_voice():
    """A pretend Sinric Pro server talks to the real voice.listen()."""
    import time
    from websockets.sync.server import serve
    import voice
    codes = {"key": "0" * 8 + "-0000" * 3 + "-" + "0" * 12, "secret": "s" * 40, "device": "a" * 24}
    assert voice.wrong(codes) is None and voice.wrong({**codes, "device": "nope"}) == "device"
    data = {"google": dict(codes), "buttons": {"Strip on": "", "Stand on": ""},
            "looks": {"Neon Tokyo": [], "Stand brightness 1": [], "Ocean Eyes": [], "All off": []}}
    assert voice.number_looks(data) == {"Neon Tokyo": 1, "Ocean Eyes": 2, "All off": 3}
    del data["looks"]["Neon Tokyo"]
    data["looks"]["Sunset"] = []
    assert voice.number_looks(data) == {"Ocean Eyes": 2, "All off": 3, "Sunset": 4}, "numbers stay with their look"
    pressed, notes, replies, headers = [], [], [], []

    def request(action, value, secret=codes["secret"], device=codes["device"]):
        # Spaces and order differ from ours on purpose: the signature is over the text as sent.
        payload = json.dumps({"type": "request", "value": value, "action": action, "deviceId": device, "replyToken": "t", "clientId": "c"})
        return f'{{"header":{{}},"payload":{payload},"signature":{{"HMAC":"{voice.sign(secret, payload)}"}}}}'

    def pretend(socket):
        headers.append(socket.request.headers)
        assert voice.status != "Connected.", "opening the line does not mean the codes were accepted"
        socket.send('{"timestamp":1}')
        for bad in (request("setBrightness", {"brightness": 2}, "x" * 40), request("setBrightness", {"brightness": 2}, device="b" * 24)):
            socket.send(bad)
        for good in (("setBrightness", {"brightness": 2}), ("setPowerState", {"state": "Off"}), ("setPowerState", {"state": "On"}),
                     ("setBrightness", {"brightness": 1}), ("setBrightness", {"brightness": 4}), ("setColor", {"color": {}})):
            socket.send(request(*good))
            replies.append(socket.recv(timeout=5))
        assert voice.status == "Connected."
        # then the connection drops, as it does when the laptop sleeps

    def press(name):
        pressed.append(name)
        if name == "Sunset":
            raise OSError("no blaster")

    def wait(seconds, ready):
        end = time.monotonic() + seconds
        while not ready() and time.monotonic() < end:
            time.sleep(0.02)
        assert ready(), (headers, pressed, voice.status)

    saved = {}
    with serve(pretend, "127.0.0.1", 0) as server:
        voice.SERVER = f"ws://127.0.0.1:{server.socket.getsockname()[1]}/"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        threading.Thread(target=voice.listen, args=(lambda: saved, press, notes.append), daemon=True).start()
        time.sleep(0.2)
        assert not headers, "nothing connects before the codes are saved"
        saved.update(data)
        voice.use(codes)
        wait(5, lambda: len(replies) == 6)
        assert (headers[0]["appkey"], headers[0]["deviceids"]) == (codes["key"], codes["device"])
        wait(5, lambda: len(notes) == 7)
        assert pressed == ["Ocean Eyes", "All off", "Strip on", "Stand on", "Sunset"], "unsigned and foreign requests press nothing"
        assert notes[0] == "Google Ocean Eyes sent" and notes[-2] == "Google Sunset failed: no blaster"
        assert notes[4] == "Google setBrightness {'brightness': 1} matches nothing"
        for raw in replies:
            reply = json.loads(raw)
            sent = raw[raw.index('"payload":') + 10:raw.rindex(',"signature"')]
            assert reply["signature"]["HMAC"] == voice.sign(codes["secret"], sent) and reply["payload"]["replyToken"] == "t"
        assert [json.loads(raw)["payload"]["success"] for raw in replies] == [True, True, True, False, True, False]
        wait(12, lambda: len(headers) > 1)  # it comes back by itself
    print("voice ok")


test_voice()


def test_livecard():
    """A pretend PushWard gets the real cards. The pretend key never leaves this laptop."""
    got = []

    class Pretend(BaseHTTPRequestHandler):
        def do_PATCH(self):
            got.append((self.path, self.headers["Authorization"], json.loads(self.rfile.read(int(self.headers["Content-Length"])))))
            self.send_response(401 if "bad" in self.headers["Authorization"] else 200)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def log_message(self, *_):
            pass
    server = lights.Server(("127.0.0.1", 0), Pretend)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    livecard.CARD = f"http://127.0.0.1:{server.server_port}/kaminari"

    def press(name, steps):
        livecard.show(name, steps)
        for t in threading.enumerate():
            if t.name.endswith("(send)"):
                t.join()
    moon = ["Stand on", "Strip on", "Stand blue", "Strip red"]
    press("Blood Moon", moon)
    assert not got  # no key, nothing sent
    livecard.use("hlk_pretend_key")
    press("Blood Moon", moon)
    path, secret, card = got.pop()
    assert path.endswith("?upsert=true") and secret == "Bearer hlk_pretend_key" and card["state"] == "ongoing"
    assert card["content"]["media_title"] == "Blood Moon" and card["content"]["subtitle"] == "Blue and red"
    assert card["content"]["image_url"].endswith("/blood-moon.jpg") and livecard.status == "Blood Moon is on your iPhone."
    press("Mine", ["Stand green", "Strip yellow"])
    assert got.pop()[2]["content"]["image_url"] is None
    press("Sakura Storm", ["Stand on", "Strip on", "Stand mode+", "Strip pink"])
    assert got.pop()[2]["content"]["subtitle"] == "Effect and pink"
    for name, steps in (("Stand blue", ["Stand blue"]), ("Stand brightness 2", ["Stand dimmer", "Stand brighter"]), ("Strip off", ["Strip off"])):
        press(name, steps)  # one light only: the card stays as it is
    assert not got
    press("All off", ["Stand off", "Strip off"])
    assert got.pop()[2] == {"state": "ended", "dismissal_ttl": 0}
    livecard.use("hlk_bad_key")
    press("Blood Moon", moon)
    assert "does not know this key" in livecard.status
    livecard.use(None)
    assert not livecard.KEPT.exists()
    for name, (picture, _) in livecard.ROOMS.items():
        assert not (Path(lights.__file__).parent / "docs").exists() or (Path(lights.__file__).parent / "docs/looks" / f"{picture}.jpg").exists(), name
    server.shutdown()


def test_spotify():
    """A pretend Spotify talks to the real sign-in, the real buttons and the page's own addresses."""
    import tempfile
    import urllib.error
    import urllib.parse
    from base64 import urlsafe_b64encode
    from hashlib import sha256
    from http.server import BaseHTTPRequestHandler
    import spotify

    told = {"refresh": "r1", "pass": "p1", "player": 200, "challenge": None, "asked": 0, "pressed": []}
    track = {"name": "Nights", "artists": [{"name": "A"}, {"name": "B"}], "duration_ms": 200000,
             "album": {"images": [{"url": "big", "width": 640}, {"url": "mid", "width": 300}, {"url": "tiny", "width": 64}]},
             "external_urls": {"spotify": "https://open.spotify.com/track/x"}}

    class Pretend(BaseHTTPRequestHandler):
        def send(self, code, body=None, headers=()):
            raw = json.dumps(body).encode() if body is not None else b""
            self.send_response(code)
            for k, v in (*headers, ("Content-Length", str(len(raw)))):
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
            if self.path == "/api/token":
                form = dict(urllib.parse.parse_qsl(body))
                if form["grant_type"] == "authorization_code":
                    proof = urlsafe_b64encode(sha256(form["code_verifier"].encode()).digest()).rstrip(b"=").decode()
                    good = form["code"] == "c1" and proof == told["challenge"] and form["redirect_uri"] == spotify.RETURN
                else:
                    good = form["refresh_token"] == told["refresh"]
                    told["refresh"], told["pass"] = "r2", "p2"  # the old one stops working
                return self.send(200, {"access_token": told["pass"], "expires_in": 3600, "refresh_token": told["refresh"]}) if good else self.send(400, {"error": "invalid_grant"})
            if self.headers["Authorization"] != f"Bearer {told['pass']}":
                return self.send(401)
            if self.command == "GET":
                told["asked"] += 1
                code = told["player"]
                return self.send(code, {"is_playing": True, "progress_ms": 1000, "item": track} if code == 200 else None, [("Retry-After", "40")] if code == 429 else [])
            told["pressed"].append((self.command, self.path))
            self.send(told["player"] if told["player"] >= 400 else 204)
        do_POST = do_PUT = do_GET

        def log_message(self, *args):
            pass

    pretend = lights.Server(("127.0.0.1", 0), Pretend)
    threading.Thread(target=pretend.serve_forever, daemon=True).start()
    spotify.ACCOUNTS = spotify.PLAYER = f"http://127.0.0.1:{pretend.server_address[1]}"
    page = lights.Server(("127.0.0.1", 0), lights.Phone)
    threading.Thread(target=page.serve_forever, daemon=True).start()
    here = f"http://127.0.0.1:{page.server_address[1]}"

    def get(path, method="GET", origin=None):
        request = urllib.request.Request(here + path, b"" if method == "POST" else None, {"Origin": origin} if origin else {}, method=method)
        try:
            with urllib.request.urlopen(request, timeout=5) as r:
                return r.status, r.read().decode(errors="replace")
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()
    song = lambda: json.loads(get("/song")[1])

    with tempfile.TemporaryDirectory() as folder:
        spotify.KEPT = Path(folder, "data-spotify.json")
        assert song() == {"connected": False} and get("/callback?code=c1&state=x")[0] == 400
        sent = urllib.parse.parse_qs(urllib.parse.urlsplit(spotify.begin("c" * 32)).query)
        told["challenge"] = sent["code_challenge"][0]
        assert get("/callback?code=c1&state=wrong")[0] == 400 and not spotify.connected(), "a sign-in somebody else started"
        status, text = get(f"/callback?code=c1&state={sent['state'][0]}")
        assert status == 200 and spotify.connected(), text
        assert get(f"/callback?code=c1&state={sent['state'][0]}")[0] == 400, "the same address works only once"

        now = song()
        assert (now["title"], now["artist"], now["cover"], now["playing"]) == ("Nights", "A, B", "mid", True), now
        assert song()["at"] >= now["at"] and told["asked"] == 1, "two screens, one question to Spotify"
        assert "r1" not in get("/song")[1] + get("/state")[1], "the permission never leaves the laptop"

        for method, origin in (("GET", here), ("POST", None), ("POST", "https://elsewhere.example")):
            assert get("/song/next", method, origin)[0] == 403
        assert not told["pressed"], "other web pages press nothing"
        told["pass"] = "gone"  # the pass stops early: a new one is fetched, and the newer permission is kept
        assert get("/song/next", "POST", here)[0] == 200 and told["pressed"] == [("POST", "/next")]
        assert spotify.kept()["refresh"] == "r2"
        assert get("/song/play", "POST", here)[0] == 200 and told["pressed"][-1] == ("PUT", "/play")

        told["player"] = 204
        assert song() == {"connected": True, "title": None}
        told["player"] = 404
        assert "any device" in get("/song/play", "POST", here)[1]
        told["player"], asked = 429, told["asked"]
        spotify.seen["at"] = 0
        assert "break" in song()["trouble"] and "break" in song()["trouble"] and told["asked"] == asked + 1, "it leaves Spotify alone for a while"
        spotify.quiet_until, told["refresh"] = 0, "revoked"
        spotify.access["until"] = spotify.seen["at"] = 0
        assert song()["connected"] is False and spotify.kept() == {"client": "c" * 32}, "signed out, but the Client ID stays"
    print("spotify ok")


test_spotify()
test_livecard()
print("livecard ok")
