# Smooth Orion

Smooth Orion 2.0 is a studio you run on your own computer. You can talk with people on this machine, follow a song, watch a public station, and look at the sky. This version does not ship a phone app, and it does not ship a Mac app. The old Android release is not part of 2.0, and a version tag no longer builds an APK.

## Why version 1 was taken down

The public 1.x repository was removed, and this repository was started again with only a licence, because the Android signing key and its passwords had been committed. A phone that trusted that key would have trusted an update signed with it. That key is not in this history. Do not use it to sign anything again.

A few other problems in 1.x were serious enough that leaving the old app up was the wrong call.

- The app asked our server where other people were, before you had chosen to use a public relay.
- One misbehaving person could knock an entire room offline.
- A sealed message could be accepted again after the app was restarted.
- The address key sat where the page could read it.
- The local signaling socket was willing to listen on the network, not only on this computer.

Version 2.0 keeps peer discovery on this computer unless you choose a public relay. A bad peer is dropped on their own. The app remembers the last several thousand sealed messages across a restart, so a simple replay is refused. When you run it from the terminal, the address secret stays in the page's address module. The Windows desktop app keeps that secret in the desktop host. The signaling socket listens on `127.0.0.1` only.

A group room is still opened with one shared passphrase. That passphrase is how someone joins the room. It is not a separate key for each person.

## Run it from the terminal

On Mac, Linux, and Windows this is how you open Smooth Orion. Start it in a terminal, then use the page on this computer. There is no Mac app and no Linux app.

```bash
cp .env.example .env.local
npm install
npm run dev -- --hostname 127.0.0.1 --port 3001
```

Open http://127.0.0.1:3001. `127.0.0.1` and `localhost` are different callback addresses, so keep the one you put in the X developer portal.

Keys, the local database, and `.env.local` stay on this machine. They are not in this repository. `.env.example` lists the variable names with empty values.

## What you can do

- Pick a model in Account. The key is stored encrypted on this machine.
- Connect X, or follow the song that is playing in Spotify.
- Open a room when you choose Connect. It stays off until then.
- Use Sola Skimer for the live solar system and the Earth's public signals.

Chat still works if the model, X, Spotify, captions, or the map cannot be reached.

## Windows desktop app

Windows is the only system with a desktop app. You can still run the terminal steps above on Windows if you want the local page instead.

```bash
node scripts/package-apps.mjs windows
```

That writes the Windows installer under `dist-installers/`. Secrets stay in the app's own data folder. They are not copied into the installer.

## Licence

Smooth Orion's own code is Apache License 2.0, SPDX `Apache-2.0`, copyright 2026 Zyntrex Studios Ltd. The licence text is `LICENSE`. The copyright notice is `NOTICE`.

You may use Smooth Orion for free for non-commercial purposes. Non-commercial use includes personal use and any use that is not commercialized. Apache 2.0 is the licence for Smooth Orion's own code. It includes a patent grant. People who distribute the code must keep this licence, keep `NOTICE`, and mark files they changed. It does not grant trademark rights. It does not cover third-party libraries or model weights, and it is not a privacy policy.

Other licences stay on their own components. Whisper and ONNX Runtime are MIT. NLLB-200 is CC-BY-NC-4.0. Those weights are downloaded only when a subtitle language other than English or Original is chosen, and they are not in the installer. libvips is LGPL-3.0-or-later and is not relicensed. The inventory is `THIRD_PARTY_NOTICES.md`. The same list is under Settings, then About, then Open source licences. Run `npm run licenses` after dependency changes.

Source is at https://github.com/kodai-rr/Smooth-oRion.

## Working on it

Branch from `main`. Keep secrets, `data/`, `.env.local`, and signing keys out of commits.
