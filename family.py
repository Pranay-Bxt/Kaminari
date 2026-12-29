"""Builds the other buttons of a standard 24-button LED remote from one recorded button.

family.py "Red" Stand    makes Stand on, Stand pink, ... and renames Red to Stand red
"""
import sys

import lights

# A Philips LED stand's remote, row by row. The remote prints a note with - at 0xA8 and 1H at 0x68,
# but the light treats 0x68 as sound mode minus, so those two are named by what the light does.
KEYS = {"brighter": 0x00, "dimmer": 0x80, "off": 0x40, "on": 0xC0,
        "red": 0x20, "green": 0xA0, "blue": 0x60, "white": 0xE0,
        "orange": 0x10, "light green": 0x90, "light blue": 0x50, "night": 0xD0,
        "yellow": 0x30, "dark green": 0xB0, "dark blue": 0x70, "pink": 0xF0,
        "speed+": 0x08, "speed-": 0x88, "mode+": 0x48, "mode-": 0xC8,
        "sound mode+": 0x28, "sound mode-": 0x68, "timer 1H": 0xA8, "timer 2H": 0xE8}


def rebuild(recorded, code):
    """The recorded button with its 32 bits replaced, keeping the remote's own timing."""
    pulses = list(recorded)
    gaps = pulses[3:67:2]
    short, long = min(gaps), max(gaps)
    for bit in range(32):
        pulses[3 + 2 * bit] = long if code >> (31 - bit) & 1 else short
    return pulses


def code_of(pulses):
    return int(lights.Blaster.pulses_to_nec(pulses)[0]["hex"], 16)


def add(data, source, light):
    recorded = lights.Blaster.base64_to_pulses(data["buttons"][source])
    base, command = code_of(recorded) & 0xFFFF0000, code_of(recorded) >> 8 & 0xFF
    if command not in KEYS.values():
        raise SystemExit(f"{source} is not from a standard 24-button remote.")
    del data["buttons"][source]
    for name, key in KEYS.items():
        pulses = rebuild(recorded, base | key << 8 | key ^ 0xFF)
        data["buttons"][f"{light} {name}"] = lights.Blaster.pulses_to_base64(pulses)


if __name__ == "__main__":
    data = lights.load()
    add(data, *sys.argv[1:])
    lights.save(data)
    print(", ".join(data["buttons"]))
