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
