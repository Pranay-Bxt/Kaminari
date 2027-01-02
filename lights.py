"""Press the buttons of infrared remotes through a Tuya IR blaster on the home Wi-Fi.

lights.py               opens the window: learn buttons, group them into looks, press them
lights.py pink purple   presses the look or button whose name has those words
lights.py list          prints the names
lights.py serve         only answers the phone (the open window does this too)
"""
import difflib
import json
import os
import queue
import re
import socket
import struct
import sys
import threading
import time
import tkinter as tk
import webbrowser
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tkinter import messagebox
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen

import segno
import tinytuya
from tinytuya.Contrib.IRRemoteControlDevice import IRRemoteControlDevice
from tuya_sharing import LoginControl, Manager

import livecard
import spotify
import voice

NAME = "Kaminari"
DATA = Path(__file__).with_name("data.json")
PHONE_LOG = DATA.with_name("phone-log.txt")
PORT = 4300
GAP = 0.7  # seconds between presses: the lights miss signals sent back to back
# Tuya's QR login only accepts registered clients; these are the public Home Assistant values.
CLIENT_ID = "HA_3y9q4ak7g4ephrvke"
SCHEMA = "haauthorize"
IR_CATEGORIES = ("wnykq", "hwktwkq")
LEARNED = {1: "202", 2: "2"}  # where a learned button arrives, for each command style
one_at_a_time = threading.Lock()
recent = deque(maxlen=100)  # names pressed since the app opened, for the page's two lamps


def load():
    if DATA.exists():
        return json.loads(DATA.read_text(encoding="utf-8"))
    return {"blaster": None, "buttons": {}, "looks": {}}


def save(data):
    # Written beside and swapped in, so a crash cannot leave half a file and lose the learned buttons.
    part = DATA.with_suffix(".part")
    part.write_text(json.dumps(data, indent=1), encoding="utf-8")
    part.replace(DATA)


def words(text):
    return [w for w in re.findall(r"\w+", text.lower()) if w != "and"]


def find(names, wanted):
    """Names matching the typed words: an exact name wins, else every name holding all the words."""
    want = words(wanted)
    exact = [n for n in names if words(n) == want]
    return exact or [n for n in names if want and set(want) <= set(words(n))]


def heard(data, spoken):
    """The look or button meant by a link. Siri writes "northern light" or "ocean ice", so looks may be a little off."""
    names = [*data["looks"], *data["buttons"]]
    if spoken in names:
        return spoken
    for found in ([n for n in names if words(n) == words(spoken)], find(data["looks"], spoken)):
        if len(found) == 1:
            return found[0]
    lower = {n.lower(): n for n in data["looks"]}
    return next((lower[n] for n in difflib.get_close_matches(spoken.lower().strip(), lower, 1, 0.7)), None)


class Blaster(IRRemoteControlDevice):
    """The library ignores failed sends; this raises them."""

    def set_value(self, *args, **kwargs):
        return self.checked(super().set_value(*args, **kwargs))

    def set_multiple_values(self, *args, **kwargs):
        return self.checked(super().set_multiple_values(*args, **kwargs))

    @staticmethod
    def checked(reply):
        if isinstance(reply, dict) and reply.get("Err"):
            raise OSError(f"The IR blaster did not answer: {reply['Error']}")
        return reply


def connect(saved):
    blaster = Blaster(saved["id"], saved["ip"], saved["key"], version=saved["version"],
                      control_type=saved["control_type"], connection_timeout=3)
    blaster.set_socketRetryLimit(1)
    blaster.set_socketPersistent(True)
    return blaster


def with_blaster(action):
    """Runs action(blaster). If it cannot be reached, looks for its new address on the Wi-Fi once."""
    with one_at_a_time:
        data = load()
        saved = data["blaster"]
        if not saved:
            raise OSError(f"The IR blaster is not set up yet. Open {NAME} on the laptop.")
        try:
            blaster = connect(saved)
            blaster.checked(blaster.heartbeat())
        except OSError:
            found = tinytuya.find_device(saved["id"])
            if not found["ip"]:
                raise OSError("The IR blaster is not on this Wi-Fi. Is it plugged in?") from None
            saved.update(ip=found["ip"], version=float(found["version"]))
            save(data)
            blaster = connect(saved)
        try:
            return action(blaster)
        finally:
            blaster.close()


def is_signal(code):
    """A real remote button is dozens of pulses. A missed one comes back as a few empty bytes."""
    try:
        return isinstance(code, str) and len(Blaster.base64_to_pulses(code)) >= 20
    except (ValueError, struct.error):
        return False


# The strip's remote sends 11 bits of about 1.4 ms each: 0 = short pulse, long gap; 1 = long pulse, short gap.
# Lowest bit first, they are an 8-bit value and a 3-bit kind: kind 0 is a button (6 = power), kind 1 is the spot
# on the colour wheel, clockwise from the top (6 = purple, 107 = green), kind 2 the white slider (15 = cool, 120 = warm)
# and kind 3 the brightness slider (5 = dim, 117 = bright). Sometimes 11 check bits follow.
SHORT, LONG, WORD, PAUSE = 380, 1020, 11, 26500


def strip_code(kind, value):
    return format(kind << 8 | value, "011b")[::-1]


def strip_bits(pulses):
    """The 11 bits of a strip button, or None if it is another remote's or part of it is missing."""
    frame = []
    for mark, gap in zip(pulses[::2], pulses[1::2]):
        frame.append((mark, gap))
        if gap < 1500:
            continue
        bits = ""
        for i, (m, g) in enumerate(frame, 1):
            if i % WORD == 0:
                bits += "1" if m > 700 else "0"  # the gap after 11 bits is not part of the last one
            elif m < 1300 and 250 < g < 1300 and (i == 1 or 1150 < m + g < 1700):
                bits += "0" if g > 700 else "1"  # by gap, because the very first pulse is often cut short
            else:
                break
        if len(bits) == len(frame) and len(bits) in (WORD, 2 * WORD):
            return bits[:WORD]
        frame = []
    return None


def strip_signal(bits):
    """Sent once: the strip acts on every copy, so repeats switch it on and off again."""
    pulses = [n for bit in bits for n in ((LONG, SHORT) if bit == "1" else (SHORT, LONG))]
    return Blaster.pulses_to_base64(pulses[:-1] + [PAUSE])


def clean(code):
    """A recording ready to send, or None if it is unusable. Strip signals are rebuilt, as recordings of them are ragged."""
    if not is_signal(code):
        return None
    pulses = Blaster.base64_to_pulses(code)
    bits = strip_bits(pulses)
    if bits:
        return strip_signal(bits)
    return code if pulses[0] > 3000 else None  # other remotes open with a long pulse; without one it is a cut strip signal


# The strip has one power signal that flips it, so the app remembers how it left the strip and only sends when needed.
# shortcut: goes wrong if the strip is switched by its own remote or misses a signal; "Strip fix on-off" flips it back.
SWITCHES = {"Strip on": True, "Strip off": False}


def press(name):
    data = load()
    steps = data["looks"].get(name) or [name]
    codes = [data["buttons"][step] for step in steps]
    for step, code in zip(steps, codes):
        if not is_signal(code):
            raise OSError(f"{step} was not recorded properly. Map it again.")

    def send(blaster):
        for step, code in zip(steps, codes):
            wanted = SWITCHES.get(step)
            if wanted is not None:
                now = load()
                if now.get("strip_on") == wanted:
                    continue
            blaster.send_button(code)
            if wanted is not None:
                save({**now, "strip_on": wanted})
            time.sleep(GAP)

    with_blaster(send)
    recent.append(name)
    livecard.show(name, steps)


def note(line):
    """Keeps the last 200 presses that came from outside the laptop, to see why a sticker or Google did nothing."""
    old = PHONE_LOG.read_text(encoding="utf-8").splitlines() if PHONE_LOG.exists() else []
    PHONE_LOG.write_text("\n".join([*old[-199:], f"{time.strftime('%d %b %H:%M:%S')} {line}"]) + "\n", encoding="utf-8")


def learn(timeout=60, renew=15):
    def restart(blaster):
        blaster.study_end()
        time.sleep(0.3)  # sent back to back, the blaster may stay out of learn mode
        blaster.study_start()

    def listen(blaster):
        blaster.set_socketTimeout(1)
        heard, unread = [], False
        restart(blaster)
        start = renewed = time.monotonic()
        try:
            while time.monotonic() < start + timeout:
                reply = blaster.receive()
                if reply:
                    heard.append(f"{time.monotonic() - start:.1f}s {json.dumps(reply, default=str)}")
                code = ((reply or {}).get("dps") or {}).get(LEARNED[blaster.control_type])
                if clean(code):
                    return clean(code)
                unread = unread or bool(code)
                # Learn mode ends by itself after a while, and after a press it could not read.
                if code or time.monotonic() - renewed > renew:
                    restart(blaster)
                    renewed = time.monotonic()
        finally:
            DATA.with_name("last-map.txt").write_text("\n".join(heard) or "nothing heard", encoding="utf-8")
            blaster.study_end()
        if unread:
            raise OSError("The blaster noticed the remote but could not read it. Try a little further away, and press once, briefly.")
        raise OSError("No button seen. Point the remote straight at the blaster and try again.")

    return with_blaster(listen)


def command_codes(device):
    """Every command name the account lists for this device."""
    strategy = getattr(device, "local_strategy", None) or {}
    return sorted({*(device.function or {}), *(getattr(device, "status_range", None) or {}), *(device.status or {}),
                   *(rule["status_code"] for rule in strategy.values())})


def control_type(codes):
    """Which of the two command styles a blaster speaks. Asking the blaster itself often gets no answer."""
    if "ir_send" in codes or not {"control", "study_code", "key_study"} & set(codes):
        return 1
    return 2


def add_blaster(device):
    found = tinytuya.find_device(device.id)
    if not found["ip"]:
        raise OSError(f"{device.name} is not on this Wi-Fi.")
    codes = command_codes(device)
    data = load()
    data["blaster"] = {"id": device.id, "key": device.local_key, "ip": found["ip"], "version": float(found["version"]),
                       "control_type": control_type(codes), "category": device.category, "codes": codes}
    save(data)


def account_devices(user_code, info):
    manager = Manager(CLIENT_ID, user_code, info["terminal_id"], info["endpoint"], info)
    homes = manager.home_repository.query_homes()
    devices = [d for h in homes for d in manager.device_repository.query_devices_by_home(h.id) if d.local_key and not d.sub]
    return [d for d in devices if d.category in IR_CATEGORIES] or devices


WEB = Path(__file__).with_name("web")
ASSETS = {"/": ("index.html", "text/html"), "/kit.css": ("kit.css", "text/css"), "/app.css": ("app.css", "text/css"),
          "/app.js": ("app.js", "text/javascript"),
          "/standby.js": ("standby.js", "text/javascript"), "/glass.js": ("glass.js", "text/javascript"),
          "/flip.js": ("flip.js", "text/javascript"), "/inter.woff2": ("inter.woff2", "font/woff2"), "/pictures.webp": ("pictures.webp", "image/webp"),
          **{f"/{name}.js": (f"{name}.js", "text/javascript") for name in (
              "album", "calm", "focus", "tiny-gl", "rays", "gradient-ascii", "flux-lines", "micro-slats", "light-tunnel", "ghost-fibers")},
          "/island.js": ("island.js", "text/javascript"), "/song.js": ("song.js", "text/javascript"), "/scanner.js": ("scanner.js", "text/javascript"), "/icon.png": ("icon.png", "image/png"),
          "/app.webmanifest": ("app.webmanifest", "application/manifest+json")}


def address():
    """Where phones find this laptop: its own address on the blaster's Wi-Fi, not a VPN's."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect((load()["blaster"]["ip"], 9))  # sends nothing, only picks the network
            return f"http://{s.getsockname()[0]}:{PORT}"
    except (OSError, TypeError):
        return f"http://{socket.gethostname()}.local:{PORT}"


def state():
    """What the phone page shows. Names only: never the blaster's key or the signals."""
    data = load()
    return {"looks": data["looks"], "buttons": list(data["buttons"]), "strip_on": data.get("strip_on"),
            "recent": list(recent), "address": address(),
            "version": max((WEB / file).stat().st_mtime for file, _ in ASSETS.values())}


class Phone(BaseHTTPRequestHandler):
    show = None  # an Event while there is a window: set it to bring that window back

    def reply(self, status, text, kind="text/plain"):
        if self.path.startswith("/press"):
            note(f"{self.client_address[0]} {self.path} {status} {self.headers.get('User-Agent', '')[:60]}")
        body = text if isinstance(text, bytes) else text.encode()
        self.send_response(status)
        self.send_header("Content-Type", f"{kind}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    # GET presses too: it is what Shortcuts does by default with a link.
    def do_GET(self):
        path = unquote(self.path.split("?")[0])
        if path in ASSETS:
            file, kind = ASSETS[path]
            return self.reply(200, (WEB / file).read_bytes(), kind)
        if path == "/state":
            return self.reply(200, json.dumps(state()), "application/json")
        if path == "/song":
            return self.reply(200, json.dumps(spotify.song()), "application/json")
        if path.startswith("/song/"):
            return self.press_song(path.removeprefix("/song/"))
        if path == "/callback":
            try:
                spotify.finish(urlsplit(self.path).query)
                return self.reply(200, "Spotify is connected. You can close this tab.")
            except (spotify.Refused, OSError) as e:
                return self.reply(400, str(e))
        if path == "/show" and self.show and self.client_address[0] == "127.0.0.1":
            self.show.set()
            return self.reply(200, "Shown.")
        name = path.startswith("/press/") and heard(load(), path.removeprefix("/press/"))
        if not name:
            return self.reply(404, "There is no look or button with that name.")
        try:
            press(name)
        except Exception as e:
            return self.reply(502, str(e))
        self.reply(200, f"Sent {name}.")

    do_POST = do_GET

    def press_song(self, name):
        # Only Kaminari's own page may press these: a browser always says which page a POST comes from.
        origin = self.headers.get("Origin")
        if self.command != "POST" or name not in spotify.BUTTONS or not origin or urlsplit(origin).netloc != self.headers.get("Host"):
            return self.reply(403, "Only the buttons on Kaminari's own page can do that.")
        try:
            spotify.button(name)
        except (spotify.Refused, OSError) as e:
            return self.reply(502, str(e) if isinstance(e, spotify.Refused) else "No connection to Spotify.")
        self.reply(200, "Done.")

    def log_message(self, *args):
        pass  # pythonw has no console to log to


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # on Windows, True lets two copies share the port and split the requests
    daemon_threads = True
    request_queue_size = 64  # the laptop, the tablet and a phone may all load the page at once


def open_page():
    """Opens the page in a window of its own, without a browser's bars."""
    url = f"http://127.0.0.1:{PORT}/"
    try:
        os.startfile("msedge", arguments=f"--app={url}")
    except OSError:
        webbrowser.open(url)


BG, CARD, TEXT, DIM = "#0e0e11", "#1c1c21", "#ededf0", "#a1a1aa"  # the page's colours


class Window(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title(NAME)
        self.iconbitmap(default=str(Path(__file__).with_name("kaminari.ico")))
        self.configure(bg=BG, padx=24, pady=20)
        self.minsize(460, 220)
        self.status = tk.Label(self, bg=BG, fg=DIM, font=("Segoe UI", 10), wraplength=430, justify="left")
        self.status.pack(side="bottom", fill="x", pady=(14, 0))
        self.body = tk.Frame(self, bg=BG)
        self.body.pack(fill="both", expand=True)
        self.login, self.token, self.busy, self.done = LoginControl(), None, False, queue.Queue()
        if Phone.show:  # the page is the app; this window only maps and sets up, so it stays hidden until asked for
            self.protocol("WM_DELETE_WINDOW", self.withdraw)
            if load()["blaster"]:
                self.withdraw()
        self.after(100, self.collect)
        self.show_home() if load()["blaster"] else self.show_login()

    def work(self, saying, job, then):
        """Runs job off the window's thread, then then(result) back on it. One job at a time."""
        if self.busy:
            return
        self.busy = True
        self.status.config(text=saying)

        def run():
            try:
                self.done.put((then, job()))
            except Exception as e:
                self.done.put((lambda text: self.status.config(text=text), str(e)))
        threading.Thread(target=run, daemon=True).start()

    def collect(self):
        while not self.done.empty():
            then, result = self.done.get()
            self.busy = False
            then(result)
        if Phone.show and Phone.show.is_set():
            Phone.show.clear()
            if self.state() == "withdrawn" and not self.busy and load()["blaster"]:
                self.show_home()  # looks may have changed since
            self.deiconify()
            self.attributes("-topmost", True)  # Windows does not let a background program come to the front by lift() alone
            self.focus_force()
            self.after(300, lambda: self.attributes("-topmost", False))
        self.after(100, self.collect)

    def say(self, text):
        self.status.config(text=text)

    def clear(self):
        for child in self.body.winfo_children():
            child.destroy()

    def label(self, text, parent=None, color=TEXT):
        tk.Label(parent or self.body, text=text, bg=BG, fg=color, font=("Segoe UI", 11), wraplength=430,
                 justify="left").pack(anchor="w", pady=(8, 6))

    def make_button(self, parent, text, command, bg=CARD):
        b = tk.Button(parent, text=text, command=command, bg=bg, fg=TEXT, activebackground="#2b2b32", activeforeground=TEXT,
                      relief="flat", font=("Segoe UI", 11), padx=12, pady=8, cursor="hand2",
                      highlightthickness=2, highlightbackground=BG, highlightcolor="#4d90ff")
        b.bind("<Return>", lambda _: b.invoke())
        return b

    def button(self, text, command, bg=CARD):
        self.make_button(self.body, text, command, bg).pack(fill="x", pady=4)

    def grid_of(self, names, command, remove=None):
        frame = tk.Frame(self.body, bg=BG)
        frame.pack(fill="x")
        for i, name in enumerate(names):
            cell = tk.Frame(frame, bg=BG)
            cell.grid(row=i // 7, column=i % 7, sticky="ew", padx=2, pady=2)
            self.make_button(cell, name, lambda n=name: command(n)).pack(side="left", fill="x", expand=True)
            if remove:
                self.make_button(cell, "x", lambda n=name: remove(n), BG).pack(side="left")
        for column in range(7):
            frame.columnconfigure(column, weight=1, uniform="names")

    def entry(self, on_enter):
        e = tk.Entry(self.body, font=("Segoe UI", 14), bg=CARD, fg=TEXT, insertbackground=TEXT, relief="flat")
        e.pack(fill="x", ipady=8, pady=(0, 6))
        e.bind("<Return>", lambda _: on_enter())
        e.focus()
        return e

    # Setting up the blaster

    def show_login(self):
        self.token = None
        self.clear()
        self.label("The IR blaster must be in the Smart Life app.\nThere: Me > gear icon > Account and Security. "
                   "Type the User Code shown at the bottom.")
        code = self.entry(lambda: self.ask_qr(code.get().strip()))
        self.button("Show QR code", lambda: self.ask_qr(code.get().strip()))

    def ask_qr(self, user_code):
        if not user_code:
            return self.say("Type the User Code first.")
        self.work("Asking Tuya...", lambda: self.login.qr_code(CLIENT_ID, SCHEMA, user_code),
                  lambda reply: self.show_qr(user_code, reply))

    def show_qr(self, user_code, reply):
        if not reply.get("success"):
            return self.say(f"Tuya refused that code: {reply.get('msg')}")
        self.token = reply["result"]["qrcode"]
        self.clear()
        self.label("In the Smart Life app: Home > + > Scan. Scan this and confirm.")
        qr = segno.make(f"tuyaSmart--qrLogin?token={self.token}", error="q")
        self.qr_image = tk.PhotoImage(data=qr.png_data_uri(scale=6).split(",", 1)[1])
        tk.Label(self.body, image=self.qr_image, bg="white").pack(pady=6)
        self.button("Start again", self.show_login)
        self.say("Waiting for your scan...")
        self.after(2000, self.poll, self.token, user_code)

    def poll(self, token, user_code):
        if token != self.token:
            return

        def job():
            ok, info = self.login.login_result(token, CLIENT_ID, user_code)
            return account_devices(user_code, info) if ok else None

        def then(devices):
            if token != self.token:
                return
            if devices is None:
                self.after(2000, self.poll, token, user_code)
            elif len(devices) == 1:
                self.use(devices[0])
            else:
                self.show_devices(devices)
        self.work("Waiting for your scan...", job, then)

    def show_devices(self, devices):
        self.clear()
        self.label("Which one is the IR blaster?" if devices else "That account has no devices. Add the IR blaster to Smart Life first.")
        for device in devices:
            self.button(device.name, lambda d=device: self.use(d))
        self.button("Start again", self.show_login, BG)
        self.say("")

    def use(self, device):
        self.work(f"Connecting to {device.name}...", lambda: add_blaster(device), lambda _: self.show_home())

    # Everyday use

    def show_home(self):
        self.clear()
        data = load()
        for title, names in (("Looks", data["looks"]), ("Buttons", data["buttons"])):
            if names:
                self.label(title, color=DIM)
                self.grid_of(names, self.press, self.remove)
        if not data["buttons"]:
            self.label("Your blaster is connected. Now map your remote: click below and copy one button at a time.")
        self.button("Map a button from my remote", self.show_learn)
        if data["buttons"]:
            self.button("Combine buttons into one look", self.show_look)
        row = tk.Frame(self.body, bg=BG)
        row.pack(fill="x", pady=4)
        self.make_button(row, "Set up the blaster again", self.show_login, BG).pack(side="left", fill="x", expand=True)
        if Phone.show:
            self.make_button(row, "Quit (stops the iPhone app and stickers)", self.destroy, BG).pack(side="left", fill="x", expand=True)
        row = tk.Frame(self.body, bg=BG)
        row.pack(fill="x", pady=4)
        self.make_button(row, "Google Assistant", self.show_google).pack(side="left", fill="x", expand=True)
        self.make_button(row, "Spotify", self.show_spotify).pack(side="left", fill="x", expand=True)
        self.make_button(row, "Dynamic Island", self.show_livecard).pack(side="left", fill="x", expand=True)
        self.say(f"On the iPhone: {address()}")

    def press(self, name):
        self.work(f"Sending {name}...", lambda: press(name), lambda _: self.say(f"Sent {name}."))

    def remove(self, name):
        data = load()
        used = [look for look, steps in data["looks"].items() if name in steps and name not in data["looks"]]
        if used:
            return self.say(f"{name} is used in {', '.join(used)}. Remove that look first.")
        if messagebox.askyesno(NAME, f"Remove {name}?"):
            (data["looks"] if name in data["looks"] else data["buttons"]).pop(name)
            save(data)
            self.show_home()

    def named(self, name, own, other):
        """The typed name, or None with a message when it cannot be used."""
        data = load()
        if not name:
            return self.say("Type a name first.")
        if name in data[other]:
            return self.say(f"{name} is already the name of a {'look' if other == 'looks' else 'button'}.")
        if name in data[own] and not messagebox.askyesno(NAME, f"Replace {name}?"):
            return None
        return name

    def show_learn(self):
        self.clear()
        self.label("1. Type a name for the button, for example: Stand blue (LED stand) or Strip pink (LED strip)\n2. Click Map\n"
                   "3. Hold your remote close to the blaster and press that button once")

        def start():
            name = self.named(field.get().strip(), "buttons", "looks")
            if name:
                self.work(f"NOW press {name} on your remote, close to the blaster. You have a minute...", learn, lambda code: finish(name, code))

        def finish(name, code):
            data = load()
            data["buttons"][name] = code
            save(data)
            self.show_learn()
            self.say(f"Mapped {name}. Type the next one, or click Back to try it.")
        field = self.entry(start)
        self.button("Map", start)
        self.button("Back", self.show_home, BG)
        self.say("")

    def show_look(self):
        self.clear()
        steps = []
        self.label("Name the look, for example: Pink Purple. Then click its buttons in the order to press them.")

        def add(name):
            steps.append(name)
            self.say(" > ".join(steps))

        def undo():
            del steps[-1:]
            self.say(" > ".join(steps))

        def keep():
            name = self.named(field.get().strip(), "looks", "buttons")
            if name and not steps:
                return self.say("Click at least one button.")
            if name:
                data = load()
                data["looks"][name] = steps
                save(data)
                self.show_home()
        field = self.entry(keep)
        self.grid_of(load()["buttons"], add)
        self.button("Save look", keep)
        self.button("Undo last", undo, BG)
        self.button("Back", self.show_home, BG)
        self.say("")

    def show_google(self):
        self.clear()
        data = load()
        if data.get("google"):
            numbers = voice.number_looks(data)
            save(data)
            self.label("In Google Home, make one routine per look: your phrase, then set the brightness of this light to its number.")
            self.label("\n".join(f"{look}: {n}%" for look, n in numbers.items()) + "\n\nTurning the light off sends All off.")
            self.button("Disconnect Google", self.drop_google)
        else:
            fields = {}

            def keep():
                codes = {name: field.get().strip() for name, field in fields.items()}
                bad = voice.wrong(codes)
                if bad:
                    return self.say(f"That {titles[bad]} does not look right. Copy it again from Sinric Pro.")
                now = load()
                now["google"] = codes
                save(now)
                voice.use(codes)
                self.show_google()
            titles = {"key": "App Key", "secret": "App Secret", "device": "Device ID"}
            self.label("Copy these three from your Sinric Pro account. They stay on this laptop.")
            for name, title in titles.items():
                self.label(title, color=DIM)
                fields[name] = self.entry(keep)
            fields["key"].focus()
            self.button("Connect", keep)
        self.button("Back", self.show_home, BG)
        self.say(voice.status)
        self.watch_google(self.body.winfo_children()[0])

    def watch_google(self, screen):
        """Keeps the connection's status on show until another screen replaces this one."""
        if screen.winfo_exists():
            if load().get("google"):
                self.say(f"Google: {voice.status}")
            self.after(1000, lambda: self.watch_google(screen))

    def drop_google(self):
        if messagebox.askyesno(NAME, "Disconnect Google? Your looks stay, but the speaker stops working until you connect again."):
            data = load()
            data.pop("google", None)
            save(data)
            voice.use(None)
            self.show_google()

    # Spotify

    def show_spotify(self):
        self.clear()
        if spotify.connected():
            self.label("Spotify is connected. Standby shows the song and its buttons.")
            self.button("Disconnect Spotify", self.drop_spotify)
        else:
            def sign_in():
                client = field.get().strip()
                if not re.fullmatch(r"[0-9a-zA-Z]{32}", client):
                    return self.say("That Client ID does not look right. It has 32 letters and numbers.")
                webbrowser.open(spotify.begin(client))

            def copy():
                self.clipboard_clear()
                self.clipboard_append(spotify.RETURN)
                self.say("Copied. Paste it as the Redirect URI on Spotify's page.")
            self.label("1. Make an app on Spotify's developer page. It is free and needs Premium.")
            self.button("Open Spotify's developer page", lambda: webbrowser.open("https://developer.spotify.com/dashboard"))
            self.label(f"2. Give it this Redirect URI:  {spotify.RETURN}")
            self.button("Copy the Redirect URI", copy)
            self.label("3. Paste the app's Client ID here. The Client secret is not needed.")
            field = self.entry(sign_in)
            field.insert(0, spotify.kept().get("client", ""))
            self.button("Sign in with Spotify", sign_in)
        self.button("Back", self.show_home, BG)
        self.say(spotify.status)
        self.watch_spotify(self.body.winfo_children()[0], spotify.connected(), spotify.status)

    def watch_spotify(self, screen, was, told):
        """Notices when the sign-in in the browser is done, until another screen replaces this one."""
        if screen.winfo_exists():
            if spotify.connected() != was:
                return self.show_spotify()
            if spotify.status != told:
                self.say(spotify.status)
            self.after(700, lambda: self.watch_spotify(screen, was, spotify.status))

    def drop_spotify(self):
        if messagebox.askyesno(NAME, "Disconnect Spotify? Standby stops showing the song until you sign in again."):
            spotify.forget()
            self.show_spotify()


    # The card in the iPhone's Dynamic Island

    def show_livecard(self):
        self.clear()
        if livecard.key():
            self.label("Connected. Press a look: it stays in your iPhone's Dynamic Island and on the Lock Screen until you press All off, or for about 8 hours.")
            self.button("Disconnect the card", self.drop_livecard)
        else:
            def keep():
                secret = field.get().strip()
                if not re.fullmatch(r"hlk_\S{8,200}", secret):
                    return self.say("That key does not look right. It starts with hlk_.")
                livecard.use(secret)
                self.show_livecard()
            self.label("1. Install PushWard from the App Store on your iPhone, sign in and allow Live Activities.")
            self.label("2. Copy the integration key from its settings and paste it here. It stays on this laptop.")
            field = self.entry(keep)
            field.config(show="\u2022")
            self.button("Connect", keep)
            self.label("PushWard's servers then see the name and colours of each look you press, and when.", color=DIM)
        self.button("Back", self.show_home, BG)
        self.say("")
        self.watch_livecard(self.body.winfo_children()[0])

    def watch_livecard(self, screen):
        """Keeps the last result on show until another screen replaces this one."""
        if screen.winfo_exists():
            if livecard.status:
                self.say(livecard.status)
            self.after(700, lambda: self.watch_livecard(screen))

    def drop_livecard(self):
        if messagebox.askyesno(NAME, "Disconnect the card? Looks stop showing in the Dynamic Island until you paste the key again."):
            livecard.use(None)
            self.show_livecard()


def command(text):
    data = load()
    names = [*data["looks"], *data["buttons"]]
    listed = ", ".join(names) or "none"
    if text == "list":
        print(listed)
        return None
    found = find(names, text)
    if len(found) != 1:
        return f"{'Several names match' if found else 'Nothing matches'} '{text}'. Names: {listed}"
    press(found[0])
    print(f"Sent {found[0]}.")
    return None


def main(args):
    if args and args != ["serve"]:
        return command(" ".join(args))
    try:
        server = Server(("0.0.0.0", PORT), Phone)
    except OSError:
        if args:
            return f"Port {PORT} is in use. {NAME} is probably already running."
        server = None
        try:  # the app is already running: only open its page
            urlopen(f"http://127.0.0.1:{PORT}/state", timeout=5).close()
            return open_page()
        except OSError:
            pass  # something else uses the port
    if server:
        threading.Thread(target=voice.listen, args=(load, press, note), daemon=True).start()
    if args:
        server.serve_forever()
    if server:
        Phone.show = threading.Event()
        threading.Thread(target=server.serve_forever, daemon=True).start()
        if load()["blaster"]:
            open_page()
    Window().mainloop()


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Exception as e:
        sys.exit(f"Failed: {e}")
