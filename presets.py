"""Ready-made buttons and looks, so you map one button instead of fifty.

presets.py          adds brightness and speed levels and the starter looks, for the buttons you have
presets.py strip    first adds every button of the white colour-wheel remote; nothing to map

Names you already have are never changed.
"""
import sys

import lights

# (kind, value) as explained above strip_code in lights.py
STRIP = {"on": (0, 6), "off": (0, 6), "fix on-off": (0, 6),
         "red": (1, 192), "orange": (1, 160), "yellow": (1, 145), "light green": (1, 125), "green": (1, 110),
         "light blue": (1, 64), "blue": (1, 42), "dark blue": (1, 24), "purple": (1, 6), "pink": (1, 232),
         "white": (0, 1), "cool": (2, 15), "neutral": (2, 68), "warm": (2, 120),
         "dim": (3, 5), "brightness 25": (3, 33), "brightness 50": (3, 61), "brightness 75": (3, 89), "bright": (3, 117),
         "mode+": (0, 2), "mode-": (0, 5), "speed+": (0, 3), "speed-": (0, 4)}


def levels(kind, down, up, count):
    """The light cannot report its level, so go to the nearest end first and step from there."""
    for n in range(1, count + 1):
        low, high = n - 1, count - n
        ends = (down, up, low) if low < high else (up, down, high)
        yield f"Stand {kind} {n}", [f"Stand {ends[0]}"] * (count - 1) + [f"Stand {ends[1]}"] * ends[2]


ON = ["Strip on", "Stand on"]  # the strip ignores colours while it is off
EFFECT = ["Stand orange", "Stand mode+", "Stand mode+"]  # effects can only be stepped to, from a colour
LOOKS = {"Neon Tokyo": [*ON, "Stand pink", "Strip purple"], "Ocean Eyes": [*ON, "Stand blue", "Strip blue"],
         "Spider-Verse": [*ON, "Stand red", "Strip dark blue"], "Blood Moon": [*ON, "Stand blue", "Strip red"],
         "Sakura Storm": [*ON, *EFFECT, "Strip pink"], "Northern Lights": [*ON, *EFFECT, "Strip pink", "Strip mode+"],
         "Dark Side": [*ON, "Stand red", "Strip red"], "All off": ["Stand off", "Strip off"],
         **dict(levels("brightness", "dimmer", "brighter", 6)), **dict(levels("speed", "speed-", "speed+", 4))}


def add(data, strip=False):
    for name, code in STRIP.items() if strip else ():
        data["buttons"].setdefault(f"Strip {name}", lights.strip_signal(lights.strip_code(*code)))
    for name, steps in LOOKS.items():
        if set(steps) <= set(data["buttons"]):
            data["looks"].setdefault(name, steps)


if __name__ == "__main__":
    data = lights.load()
    add(data, "strip" in sys.argv[1:])
    lights.save(data)
    print("Looks:", ", ".join(data["looks"]) or "none yet, map some buttons first")
