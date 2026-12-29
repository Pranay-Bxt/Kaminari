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
