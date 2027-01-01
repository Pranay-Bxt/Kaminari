"""Shows what Spotify is playing and presses its buttons, through Spotify's own web service.

You sign in on Spotify's page, so Kaminari never sees your password. The laptop keeps the permission in
data-spotify.json; the tablet and the phone only ever get the song's name, its cover and its buttons.
"""
import base64
import hashlib
import json
import secrets
import threading
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode
from urllib.request import Request, urlopen

KEPT = Path(__file__).with_name("data-spotify.json")
ACCOUNTS = "https://accounts.spotify.com"
PLAYER = "https://api.spotify.com/v1/me/player"
RETURN = "http://127.0.0.1:4300/callback"  # Spotify accepts plain http only for this address, not for "localhost"
SCOPES = "user-read-playback-state user-modify-playback-state"
BUTTONS = {"play": ("PUT", "/play"), "pause": ("PUT", "/pause"), "next": ("POST", "/next"), "back": ("POST", "/previous")}

lock = threading.RLock()
asked = None  # the sign-in that is going on
access = {"token": None, "until": 0}
seen = {"at": 0, "song": None}
quiet_until = 0  # Spotify asked for a break
status = ""


class Refused(Exception):
    """Spotify said no, in words for the person."""


def kept():
    return json.loads(KEPT.read_text(encoding="utf-8")) if KEPT.exists() else {}


def keep(data):
    part = KEPT.with_suffix(".part")
    part.write_text(json.dumps(data), encoding="utf-8")
    part.replace(KEPT)


def connected():
    return bool(kept().get("refresh"))


def forget():
    """Signs out here but remembers the Client ID, so signing in again is one click."""
    global status
    with lock:
        keep({"client": kept().get("client", "")})
        access.update(token=None, until=0)
        seen.update(at=0, song=None)
        status = ""


def ask(url, method="GET", token=None, form=None):
    """(status, answer, headers), also when Spotify refuses."""
    data = urlencode(form).encode() if form else None if method == "GET" else b""
    request = Request(url, data, {"Authorization": f"Bearer {token}"} if token else {}, method=method)
    try:
        with urlopen(request, timeout=8) as r:
            code, body, headers = r.status, r.read(), r.headers
    except HTTPError as e:
        code, body, headers = e.code, e.read(), e.headers
    try:
        return code, json.loads(body), headers
    except ValueError:
        return code, {}, headers  # the buttons answer with nothing, or with something that is not JSON


# ---------- Signing in ----------

def begin(client):
    """The address of Spotify's page where you allow this."""
    global asked, status
    asked = {"client": client, "state": secrets.token_urlsafe(16), "proof": secrets.token_urlsafe(64)}
    challenge = base64.urlsafe_b64encode(hashlib.sha256(asked["proof"].encode()).digest()).rstrip(b"=").decode()
    status = "Waiting for you to allow it on Spotify's page..."
    return f"{ACCOUNTS}/authorize?" + urlencode({
        "client_id": client, "response_type": "code", "redirect_uri": RETURN, "scope": SCOPES,
        "state": asked["state"], "code_challenge_method": "S256", "code_challenge": challenge})


def finish(query):
    """Spotify sent the browser back to the laptop: swaps the code in the address for the permission."""
    global asked, status
    got, now = {k: v[0] for k, v in parse_qs(query).items()}, asked
    if not now or not secrets.compare_digest(got.get("state", "").encode(), now["state"].encode()):
        raise Refused("This sign-in was not started from Kaminari, or it is too old. Start it again there.")
    asked = None
    if "code" not in got:
        status = "You did not allow it on Spotify's page."
        raise Refused(status)
    code, answer, _ = ask(f"{ACCOUNTS}/api/token", "POST", form={
        "grant_type": "authorization_code", "code": got["code"], "redirect_uri": RETURN,
        "client_id": now["client"], "code_verifier": now["proof"]})
    if code != 200:
        status = f"Spotify did not accept the sign-in: {answer.get('error_description') or code}"
        raise Refused(status)
    with lock:
        keep({"client": now["client"], "refresh": answer["refresh_token"]})
        access.update(token=answer["access_token"], until=time.time() + answer["expires_in"])
        seen.update(at=0, song=None)
        status = "Connected."


def token():
    """A pass for the next request. One lasts an hour, then the kept permission gets a new one."""
    if time.time() < access["until"] - 60:
        return access["token"]
    now = kept()
    if not now.get("refresh"):
        raise Refused("Spotify is not connected.")
    code, answer, _ = ask(f"{ACCOUNTS}/api/token", "POST", form={
        "grant_type": "refresh_token", "refresh_token": now["refresh"], "client_id": now["client"]})
    if code == 400 and answer.get("error") == "invalid_grant":
        forget()
        raise Refused("Spotify wants you to sign in again, in the mapping window.")
    if answer.get("error") == "invalid_client":
        raise Refused("Spotify does not know this Client ID any more.")
    if code != 200:
        raise Refused("Spotify does not answer right now.")
    if answer.get("refresh_token"):  # often a new one, and then the old one stops working
        keep({**now, "refresh": answer["refresh_token"]})
    access.update(token=answer["access_token"], until=time.time() + answer["expires_in"])
    return access["token"]


# ---------- The song ----------

def call(path="", method="GET"):
    global quiet_until
    if time.time() < quiet_until:
        raise Refused("Spotify asked for a short break. It comes back by itself.")
    code, answer, headers = ask(PLAYER + path, method, token())
    if code == 401:  # the pass stopped early: get a new one and try once more
        access["until"] = 0
        code, answer, headers = ask(PLAYER + path, method, token())
    if code == 429:
        quiet_until = time.time() + int(headers.get("Retry-After") or 30)
        raise Refused("Spotify asked for a short break. It comes back by itself.")
    return code, answer


def told(answer):
    """What the page needs to know about the song."""
    item = answer.get("item")
    if not item:
        return {"title": None}
    album = item.get("album") or item.get("show") or {}
    covers = item.get("images") or album.get("images") or []
    big_enough = [c for c in covers if (c.get("width") or 0) >= 300]
    return {
        "title": item["name"],
        "artist": ", ".join(a["name"] for a in item.get("artists", [])) or album.get("name", ""),
        "cover": (big_enough or covers or [{}])[-1 if big_enough else 0].get("url"),
        "link": item.get("external_urls", {}).get("spotify"),
        "playing": bool(answer.get("is_playing")),
        "at": answer.get("progress_ms") or 0,
        "long": item.get("duration_ms") or 0,
    }


def song():
    """The song now. Several screens may ask; Spotify is asked at most every two seconds."""
    if not connected():
        return {"connected": False}
    with lock:
        age = time.time() - seen["at"]
        if age > 2:
            try:
                code, answer = call("?additional_types=track,episode")
                if code not in (200, 204):
                    raise Refused("Spotify does not answer right now.")
                seen.update(at=time.time(), song=told(answer))
                age = 0
            except (Refused, OSError) as e:
                return {"connected": connected(), **(seen["song"] or {"title": None}), "playing": False, "trouble": str(e) if isinstance(e, Refused) else "No connection to Spotify."}
        now = dict(seen["song"])
        if now.get("playing"):
            now["at"] = min(now["long"], now["at"] + round(age * 1000))
        return {"connected": True, **now}


def button(name):
    """Presses play, pause, next or back on whatever is playing."""
    method, path = BUTTONS[name]
    with lock:
        code, answer = call(path, method)
        seen["at"] = 0
    if code == 404:
        raise Refused("Start a song in Spotify on any device first.")
    if code == 403:
        raise Refused("Spotify does not allow that right now.")
    if code >= 400:
        raise Refused("Spotify does not answer right now.")
