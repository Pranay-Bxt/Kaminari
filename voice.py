"""Lets Google Assistant run the looks. The laptop calls out to Sinric Pro, so nothing on it is open to the internet.

Google sees one light: off sends "All off", and brightness 7% sends the look with number 7.
A routine in Google Home gives each number a phrase.
"""
import base64
import hashlib
import hmac
import json
import re
import time

FORMATS = {"key": r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", "secret": r"\S{32,}", "device": r"[0-9a-f]{24}"}


def wrong(codes):
    """The first code that cannot be right, or None."""
    return next((name for name, form in FORMATS.items() if not re.fullmatch(form, codes[name], re.I)), None)


def number_looks(data):
    """Gives each look a lasting number, so deleting one never changes what the other phrases do."""
    numbers = data["google"].setdefault("numbers", {})
    for look in data["looks"]:
        if look not in numbers and not look.startswith(("Stand ", "Strip ")):
            numbers[look] = max(numbers.values(), default=0) + 1
    return {look: n for look, n in numbers.items() if look in data["looks"]}


def meaning(data, action, value):
    """What to press for Google's request; empty if it means nothing here."""
    wanted = []
    if action == "setPowerState":
        wanted = ["Strip on", "Stand on"] if str(value.get("state")).lower() == "on" else ["All off"]
    elif action == "setBrightness":
        wanted = [look for look, n in data["google"].get("numbers", {}).items() if n == value.get("brightness")]
    return [name for name in wanted if name in data["looks"] or name in data["buttons"]]


def sign(secret, payload):
    return base64.b64encode(hmac.new(secret.encode(), payload.encode(), hashlib.sha256).digest()).decode()


def answer(raw, data):
    """(what to press, the reply), or None for a message that is not a request signed with our secret."""
    message, codes = json.loads(raw), data["google"]
    if "payload" not in message or "signature" not in message:
        return None  # the server's clock, sent on connecting
    # The signature covers the payload exactly as it was sent, so it is cut out rather than written again.
    sent = raw[raw.index('"payload":') + 10:raw.rindex(',"signature"')]
    if not hmac.compare_digest(sign(codes["secret"], sent), str(message["signature"].get("HMAC"))):
        return None
    ask = json.loads(sent)
    if ask.get("type") != "request" or ask.get("deviceId") != codes["device"]:
        return None
    names = meaning(data, ask["action"], ask.get("value") or {})
    reply = json.dumps({"action": ask["action"], "clientId": ask.get("clientId", ""), "createdAt": int(time.time()),
                        "deviceId": codes["device"], "message": "OK" if names else "No look has that number.",
                        "replyToken": ask.get("replyToken", ""), "scope": "device", "success": bool(names),
                        "type": "response", "value": ask.get("value") or {}}, separators=(",", ":"))
    head = '{"header":{"payloadVersion":2,"signatureVersion":1},"payload":'
    return names, f'{head}{reply},"signature":{{"HMAC":"{sign(codes["secret"], reply)}"}}}}'
