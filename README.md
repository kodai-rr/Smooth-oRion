# Smooth Orion

Smooth Orion 2.0 is a studio you run on your own computer. There is no phone app and no Mac app.

## What is in 2.0

- **Dashboard.** Local peers, saved chats, followed topics, updates, recent conversations, and highlights from Global Chat.
- **Inbox.** Direct messages and groups saved on this device.
- **Global Chat.** A public room with topics, discussions you follow, and a privacy filter. Messages there can be copied by anyone in the room.
- **Stations.** Free public television and radio. Live subtitles stay with the stream, including a translated line when you pick a language other than English.
- **Sola Skimer.** The live solar system and public signals from Earth.
- **Account.** Your name, a model key, X, and Spotify. Keys stay encrypted on this machine.
- **Updates.** Check the desktop app for a newer Windows release.

Chat still works if the model, X, Spotify, captions, or the map cannot be reached.

## Why version 1 was taken down

The public 1.x repository was removed because the Android signing key and its passwords had been committed. This repository is the 2.0 app, and that key is not in it. Do not use it to sign anything again.

Version 1 also looked up peers through the app server, let one bad peer drop a whole room, accepted a sealed message again after a restart, left the address key where the page could read it, and opened local signaling on the network. Version 2 keeps discovery on this computer unless you choose a public relay, drops only the bad peer, remembers recent seals across a restart, and listens on `127.0.0.1` only. A group still joins with one shared passphrase.

## Run it

On Mac, Linux, and Windows, start it in a terminal and open the page on this computer.

```bash
cp .env.example .env.local
npm install
npm run dev -- --hostname 127.0.0.1 --port 3001
```

Open http://127.0.0.1:3001. Use the same host in the X developer portal. `127.0.0.1` and `localhost` are different callback addresses.

`.env.local` and the database in `data/` stay on this machine. They are not in this repository. `.env.example` lists the names with empty values.

## Windows desktop app

Windows is the only packaged app. The terminal steps above also work on Windows.

```bash
node scripts/package-apps.mjs windows
```

The installer is written under `dist-installers/`. Secrets stay in the app's own data folder.

## Licence

Smooth Orion's own code is Apache License 2.0, copyright 2026 Zyntrex Studios Ltd. See `LICENSE` and `NOTICE`.

Free use is non-commercial, including personal use. The licence includes a patent grant. It does not grant trademark rights, and it does not cover third-party libraries or model weights.

Whisper and ONNX Runtime are MIT. NLLB-200 is CC-BY-NC-4.0 and is downloaded only when a subtitle language other than English or Original is chosen. libvips is LGPL-3.0-or-later. The list is `THIRD_PARTY_NOTICES.md`, and under Settings → About → Open source licences.

Source: https://github.com/kodai-rr/Smooth-oRion
