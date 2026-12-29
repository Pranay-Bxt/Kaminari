# Kaminari

One tap changes your infrared LED lights: from an iPhone, an NFC sticker, Siri or a Windows laptop.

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
