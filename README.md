# Kaminari

One tap changes your infrared LED lights: from an iPhone, an NFC sticker, Siri, Google Assistant or a Windows laptop.

![Kaminari on a laptop](docs/laptop.png)

## Is this your problem?

- Your LED lights are not smart. They only have a remote.
- You bought a cheap Tuya Wi-Fi IR blaster (sold as HomeMate, Smart Life and many other names).
- You added the remote with the **DIY** option, and now it does not show up in scenes or automations. So every colour change means opening the app and tapping.

Kaminari skips scenes. It copies the buttons of your real remote, keeps them on your laptop, and sends them through the blaster over your home Wi-Fi. Several buttons together make a **look**, and every look and button gets its own link.

## What you need

- A Tuya IR blaster that can be added to the **Smart Life** app
- A Windows laptop on the same Wi-Fi, with [Python](https://www.python.org/downloads/) 3.12
- The real remotes of your lights
- An iPhone, for the stickers, Siri and the version without a laptop

It was built and tested with a HomeMate Smart IR blaster (Tuya protocol 3.5), a Philips LED stand with a 24-button remote and an LED strip with a white colour-wheel remote. Other infrared remotes can be mapped too, but have not been tested. A remote that uses radio cannot work: point it at your phone's selfie camera and press a button. Infrared shows a small flash.

## Install

In PowerShell:

    git clone https://github.com/Pranay-Bxt/Kaminari.git
    cd Kaminari
    python -m venv .venv
    .venv\Scripts\python -m pip install -r requirements.txt
    .venv\Scripts\python test_lights.py
    .venv\Scripts\pythonw lights.py

The test needs no blaster and changes no lights. The last line starts the app; make a desktop shortcut to it if you like.

## Connect the blaster

1. Add the blaster to **Smart Life**. HomeMate's own app is refused at sign-in ("please use the designated app"). If the blaster is in another app, moving it **removes the buttons you mapped there**, so keep your remotes.
2. In Smart Life, open **Me > gear icon > Account and Security** and copy the **User Code**.
3. Type it into Kaminari, click **Show QR code**, and scan it from inside Smart Life.

This is needed once. It uses the public Tuya sign-in of Home Assistant, so Smart Life shows that name.

## Map your lights

Click **Map a button from my remote**, type a name, click **Map**, and press that button on the remote, 5 to 10 cm from the blaster.

Start each name with `Stand` or `Strip`, followed by what it does, such as `Stand pink`, `Strip off` or `Stand mode+`. The app then sorts it into the right group with the right colour. Any other name works too and is listed under other buttons.

**You may not have to map everything.** If your remotes are like mine, close the app and run:

| Your remote | Do this |
|---|---|
| 24 buttons, colours in rows | Map only the red button as `Red`, then run `.venv\Scripts\python family.py Red Stand` |
| White, with a colour wheel | Map nothing, run `.venv\Scripts\python presets.py strip` |
| Both, or you mapped your own | Run `.venv\Scripts\python presets.py` for levels and starter looks |

Then click **Combine buttons into one look** to make your own.

## On the iPhone

![Looks, Stand and Strip on an iPhone](docs/iphone.png)

Open the address shown at the bottom of the mapping window in Safari, then **Share > Add to Home Screen**.

- **NFC sticker:** press and hold any button and copy its link. In Shortcuts: **Automation > + > NFC**, scan the sticker, choose to run without asking, add **Get Contents of URL** and paste the link.
- **Siri:** make a shortcut named Kaminari with **Ask for Input** (text, "Which look?"), then **URL Encode**, then **Get Contents of URL** with `http://<your laptop's address>:4300/press/` followed by the encoded text. Say "Hey Siri, Kaminari", then a look. Small mistakes in the name are fine.

The laptop has to be awake with the app running. Closing the window does not stop it; **Quit** in the mapping window does.

### The Dynamic Island

In the app on an iPhone's **Home Screen**, a look's message is a big card at the very top: your room in its new light, a turning ring while it is being sent, then both lights come on. It looks like one shape with the island, shrinks to a small pill after a moment and is gone, like the phone's own message for silent mode. It only shows while the app is open.

If the card opens lower, under the header, the icon is from before this change: delete it and use **Share > Add to Home Screen** again. iOS only reads that setting when the icon is added. Apps that reach behind the status bar get blurred there, so the page now starts below it.

**To keep the look there all the time,** in the real island and on the Lock Screen, Kaminari can send it to [PushWard](https://pushward.app), a free iPhone app that shows what other programs send it (iOS 26 or later):

1. Install PushWard, sign in and allow Live Activities.
2. Copy the integration key from its settings. Treat it like a password.
3. In Kaminari, click the sliders icon, then **Dynamic Island**, and paste the key.

Every look you press then shows up there, also when a sticker, Siri or Google pressed it. **All off** takes it away; otherwise iOS removes it after about 8 hours. The free plan has room for 250 changes a month. PushWard's servers see the name and colours of the look and when you pressed it. They never see your blaster or its key. Without a PushWard key, Kaminari sends nothing.

### Without the laptop

`phone.py` runs in the free app **a-Shell mini** and talks to the blaster by itself. It needs a blaster with protocol 3.5.

1. Double-click `Copy to iPhone.cmd` and scan the code with the iPhone.
2. In Shortcuts, use **Open URLs** with `ashell:python3 kaminari.py`, and add it to the Home Screen.
3. For a sticker, use a-Shell's **Execute Command** with `python3 kaminari.py Neon Tokyo`.

Copy it again after you add looks. The phone and the laptop each remember whether the strip is on, so **Swap them** in the Strip view puts it right if they disagree.

## Standby

![A small clock and a song on glass, over slow rays of light](docs/standby.jpg)

For a tablet or phone that stays on your desk. Press **Standby** in the Looks view: a moving background fills the screen, with a small clock in one corner and the song in the other.

- **The picture button** in the top left corner changes the background. There are six: Rays, Letters, Flux lines, Slats, Light tunnel and Ghost fibers. Each device remembers its own.
- **Colours from the album,** in the same panel, paints the background in the colours of the song's cover. A red cover makes it red, and a black and white one makes it grey.
- **The timer button** beside it opens a big timer in the middle of the screen. While it runs, the edges rush past like in a race and the middle stays sharp. It chimes when it ends. Back at the clock you see how long is left; tap that to return.
- **Touch the screen** to bring back the buttons. They fade after a few seconds.
- **To close it,** press the cross, Escape or the back gesture.

![The six backgrounds](docs/standby-backgrounds.jpg)

![The timer, with the edges of the screen rushing past](docs/standby-timer.jpg)

The screen only stays on at an **https address** (Tailscale can give you one) or on the device itself. Browsers do not allow it on plain `http://` addresses. Keep the tablet plugged in. The backgrounds draw 30 pictures a second to stay cool, and the clock moves a little every minute, to be kind to the screen.

To add a background of your own, make a file in `web/` that exports one function: it gets a place on the page, draws there, and gives back how to stop. Then add its name to `PICTURES` in `web/standby.js`, to `ASSETS` in `lights.py`, and a button to `#pictures` in `web/index.html`.

### Spotify in standby

Standby can show the song that is playing, on any of your devices, with back, play and next. It needs Spotify Premium and a free app of your own on Spotify's developer page:

1. Click the sliders icon in Kaminari, then **Spotify**. Everything below is on that screen.
2. Open Spotify's developer page and choose **Create app**. Any name and description will do. Paste the **Redirect URI** that Kaminari shows, and tick **Web API**.
3. Copy the app's **Client ID** into Kaminari and click **Sign in with Spotify**.
4. Allow it on Spotify's page, in a browser on the laptop itself.

Kaminari never sees your Spotify password. The permission stays on the laptop in `data-spotify.json`, and you can take it back at any time on your Spotify account page. Anyone on your Wi-Fi who opens the page can see the song and use its three buttons.

The moving pictures do not follow the music on purpose: Spotify's rules do not allow that.

## Google Assistant

Google cannot see remotes that were added with DIY, and it will not open a link on your own Wi-Fi. The way around it is [Sinric Pro](https://sinric.pro/), a service that shows home-made devices to Google Home. It is free for three devices, and this needs one.

    You > Google > Sinric Pro > Kaminari on your laptop > the blaster > your lights

The laptop calls out to Sinric Pro, so no port is opened. Google sees one light. Turning it off sends your look **All off**, and setting it to 2% sends **look number 2**: the percentage is only a way to pass a number.

1. In Sinric Pro, open **Devices > Add Device**. Name it `Kaminari` and choose the type **Smart Light Bulb**, not Switch.
2. In Kaminari, click the sliders icon, then **Google Assistant**. Paste the App Key, App Secret and Device ID, and wait for "Google: Connected". The window then shows the number of each look.
3. In the Google Home app, choose **Add > Works with Google Home > Sinric Pro** and sign in.
4. Say "Hey Google, set Kaminari to 2 percent".

It works with Google Assistant speakers and with Gemini on Android, and away from home too. It was tested with a Mi Smart Speaker and a Samsung tablet. The laptop has to be awake with the app running.

### Say a name instead of a number

In the Google Home app, add an automation: **When I say to my assistant** `Spider mode`, and as its action your own command `set Kaminari to 3 percent`.

If you have many looks, the script editor on [home.google.com](https://home.google.com/automations) is quicker (it asks you to join the Public Preview). Change the name, the phrase and the number:

```yaml
metadata:
  name: Spider mode
  description: Red stand and dark blue strip
automations:
  - starters:
      - type: assistant.event.OkGoogle
        eventData: query
        is: "Spider mode"
    actions:
      - type: device.command.BrightnessAbsolute
        devices:
          - Kaminari - Living room
        brightness: 3
```

The device is its name in Google Home, a dash, and its room, spelled exactly the same. Avoid song titles as phrases: "Ocean Eyes" plays the song.

## When something does not work

| What happens | Try this |
|---|---|
| "No button seen", or it maps only now and then | Turn off LED lights that shine on the blaster. Press briefly and wait 3 seconds between presses. |
| The strip ignores a colour | It ignores everything while it is off. Start looks with `Strip on`. |
| The strip's on and off are the wrong way round | Its remote has one power signal that flips it. Click `Strip fix on-off` once. |
| A light flickers on and off | It acts on every repeat of a signal. The strip's signals are therefore sent once. |
| An effect look lands on another effect | Remotes can only step to the next effect, not pick one. |
| Stickers stopped working | The router gave the laptop a new address. Reserve its address in the router. |
| Google stays on "Waiting for Sinric Pro to accept the codes" | One of the three codes is wrong or in the wrong box. |
| Google answers but the lights do nothing | Look in `phone-log.txt`. It lists everything Google asked for. If nothing arrived, the phrase or the automation is the problem. |

`.venv\Scripts\python listen.py 60` prints everything the blaster hears for a minute.

## How the signals work

- **The 24-button remote** sends standard NEC codes. `family.py` lists all 24.
- **The colour-wheel remote** sends 11 bits, lowest first: an 8-bit value and a 3-bit kind. The kinds are buttons, the wheel (256 spots, clockwise from the top), the white slider and the brightness slider. So any colour on the wheel can be built without mapping it: `strip_signal(strip_code(1, spot))` in `lights.py`.

## Keep it private

- `data.json` holds your blaster's key and your Sinric Pro codes. So does the copy of `kaminari.py` on your phone. Git ignores both; do not share them.
- Sinric Pro sees when Google uses the lights, and can send looks. It never gets the blaster's key.
- There is no password. Anyone on your Wi-Fi can press the buttons, so **never open a port on your router** for this. To use it away from home, use a private network such as Tailscale.

## Files

| File | What it does |
|---|---|
| `lights.py` | The app: the blaster, mapping, looks and the links |
| `web/` | The page you see on the laptop and the phone |
| `web/standby.js`, `web/flip.js`, `web/glass.js` | Standby, its flipping time and its glass boxes |
| `web/rays.js`, `web/gradient-ascii.js`, `web/flux-lines.js`, `web/micro-slats.js`, `web/light-tunnel.js`, `web/ghost-fibers.js` | The six backgrounds of standby |
| `web/focus.js` | The racing blur around the timer |
| `web/album.js`, `test_album.mjs` | The colours of a cover, and their test (`node test_album.mjs`) |
| `web/calm.js`, `web/tiny-gl.js` | What the backgrounds share |
| `web/island.js` | The Dynamic Island message |
| `livecard.py`, `docs/looks/` | The lasting card in the real Dynamic Island, and its pictures |
| `family.py`, `presets.py` | Ready-made buttons and looks |
| `phone.py`, `copy_to_phone.py` | The iPhone version without a laptop |
| `voice.py` | Google Assistant, through Sinric Pro |
| `spotify.py`, `web/song.js` | The song in standby |
| `listen.py`, `test_lights.py` | Finding problems, and the tests |

## Licence

[MIT](LICENSE): use it, change it and share it, as long as the copyright notice stays. The exceptions are the backgrounds from React Bits: `web/scanner.js` ([licence](web/scanner.LICENSE.md)) and the five in standby ([licence](web/react-bits.LICENSE.md)). They may be used as part of this app, but not sold on their own. The typeface Inter has [its own open licence](web/inter.LICENSE.txt).

## Credits

- [TinyTuya](https://github.com/jasonacox/tinytuya) talks to the blaster.
- The background is [Scanner by React Bits](https://reactbits.dev/c/backgrounds/scanner), under its own licence in `web/scanner.LICENSE.md`.
- Standby's rays and flipping time follow [Animated Rays](https://www.vengenceui.com/components/animated-rays) and [Flip Text](https://www.vengenceui.com/components/flip-text) by Vengeance UI (MIT, `web/vengeance-ui.LICENSE.md`). Its other backgrounds are [Gradient ASCII](https://reactbits.dev/c/backgrounds/gradient-ascii), [Flux Lines](https://reactbits.dev/c/backgrounds/flux-lines), [Micro Slats](https://reactbits.dev/c/backgrounds/micro-slats), [Light Tunnel](https://reactbits.dev/c/backgrounds/light-tunnel) and [Ghost Fibers](https://reactbits.dev/c/backgrounds/ghost-fibers) by React Bits. The typeface is [Inter](https://rsms.me/inter/).
- Not connected to Philips, HomeMate, Tuya, Google or Sinric Pro.
