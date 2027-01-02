"""Keeps the current look in the iPhone's Dynamic Island and on its Lock Screen, through the PushWard app.

Only a real iPhone app may put something lasting there. PushWard is one that shows what you send it, so Kaminari sends it
the look's name and colours, and nothing else. Without a key in data-livecard.json nothing is ever sent.
"""
import json
import re
import threading
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

KEPT = Path(__file__).with_name("data-livecard.json")
CARD = "https://api.pushward.app/activities/kaminari"
# The iPhone fetches a card's picture itself and only from the public internet, so these sit in the public project.
PICTURES = "https://raw.githubusercontent.com/Pranay-Bxt/Kaminari/main/docs/looks/"
# (stand, strip): picture, and a tiny blurred version of it that travels with the card (a ThumbHash)
ROOMS = {("pink", "purple"): ("neon-tokyo", "12UKNwibdoZPdodHiJiYB4iVhwhXv1gF"),
         ("blue", "blue"): ("ocean-eyes", "V8UJJwSJdoZfhodYiJiYF4iWSAZpZJAG"),
         ("red", "dark blue"): ("spider-verse", "VUYKRwiIhoZfhodYiJiYF4iVtwpGz1UE"),
         ("blue", "red"): ("blood-moon", "FmgKLxCahoZfhodXiJiYB4iVF/TJZI8L"),
         ("effect", "pink"): ("sakura-storm", "GXgKFxCIdodvdodoiJiYJ4iGqNgJd58I"),
         ("effect", "effect"): ("northern-lights", "1xgKLwx5hoZfdodYiJiYJ4iWt/Npb8sG"),
         ("red", "red"): ("dark-side", "VbkKHwqJhoZfhodYiJiYF4iVx/mVnG8J")}
NOT_A_COLOUR = re.compile(r"on|off|fix on-off|bright.*|dim.*|speed.*")

status = ""
newest = None  # the steps of the last look, so an older one that is still waiting gives up
one_at_a_time = threading.Lock()


def key():
    return json.loads(KEPT.read_text(encoding="utf-8"))["key"] if KEPT.exists() else None


def use(new):
    global status
    status = ""
    if new:
        KEPT.write_text(json.dumps({"key": new}), encoding="utf-8")
    else:
        KEPT.unlink(missing_ok=True)


def colours(steps):
    """What a look leaves both lights on, or None for anything that is not a look for both."""
    found = {}
    for step in steps:
        lamp, _, what = step.partition(" ")
        if what and not NOT_A_COLOUR.fullmatch(what):
            found[lamp] = "effect" if "mode" in what else what
    return (found["Stand"], found["Strip"]) if {"Stand", "Strip"} <= set(found) else None


def card(name, steps):
    """The change to send for a look, or None if the card should stay as it is."""
    if all(step.endswith(" off") for step in steps) and len(steps) > 1:
        return {"state": "ended", "dismissal_ttl": 0}
    pair = colours(steps)
    if not pair:
        return None
    picture, blurred = ROOMS.get(pair, (None, None))
    stand, strip = pair
    words = f"Both lights {'on an effect' if stand == 'effect' else stand}" if stand == strip else f"{stand.capitalize()} and {strip}"
    return {"name": "Kaminari", "state": "ongoing", "content": {
        "template": "media", "media_title": name, "subtitle": words, "playback_state": "paused",
        "icon": "lightbulb.fill", "accent_color": "#FFD426", "compact_trailing_icon": "lightbulb.fill",
        "image_url": picture and f"{PICTURES}{picture}.jpg", "image_thumbhash": blurred}}


def send(name, steps):
    global status
    with one_at_a_time:
        change, secret = card(name, steps), key()
        if steps is not newest or not change or not secret:
            return
        ends = change["state"] == "ended"
        try:
            urlopen(Request(CARD + ("" if ends else "?upsert=true"), json.dumps(change).encode(), method="PATCH", headers={
                "Authorization": f"Bearer {secret}", "Content-Type": "application/merge-patch+json", "User-Agent": "Kaminari"}), timeout=10).close()
            status = "The card is gone, the lights are off." if ends else f"{name} is on your iPhone."
        except HTTPError as e:
            if not (ends and e.code == 404):  # nothing to take away yet
                status = {401: "PushWard does not know this key. Copy it again.", 403: "This key may not make cards. Use the app's main key.",
                          429: "PushWard's free limit is used up for now."}.get(e.code, f"PushWard refused the card (error {e.code}).")
        except OSError:
            status = "No connection to PushWard."


def show(name, steps):
    """Called after every press. Never makes the lights wait."""
    global newest
    if KEPT.exists():
        newest = steps
        threading.Thread(target=send, args=(name, steps)).start()
