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
from urllib.parse import unquote
from urllib.request import urlopen

import segno
import tinytuya
from tinytuya.Contrib.IRRemoteControlDevice import IRRemoteControlDevice
from tuya_sharing import LoginControl, Manager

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
