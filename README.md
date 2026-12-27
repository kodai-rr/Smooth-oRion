# Smooth Orion

Smooth Orion 3.0 is a studio you run on your own computer. The packaged release is the Windows app.

## What is in 3.0

- **Dashboard.** A setup checklist, local peers, saved chats, followed topics, recent streams, world headlines, updates, recent conversations, and highlights from Global Chat. Network quality is ranked from the peer link this device can measure. The activity log records outbound network calls, integrations, errors, and key session or update events. It hides secret fields, skips clicks and typing, autosaves when the window closes, and can be downloaded. An optional Matrix mode keeps the same log in a terminal-style view.
- **Studio.** Ask the linked model, draft a post, and publish to X when that account is connected.
- **Inbox.** Direct messages and groups saved on this device. Messages are sealed between peers. A chat can translate incoming text. A dropped peer is named with the reason, and that notice can be closed.
- **Global Chat.** A public room with topics, discussions, Following, Trending, Saved, and My Activity. You can follow a person without sending a friend request. Messages there can be copied by anyone in the room. If a public peer is dropped, the notice gives the reason and stays until you close it.
- **Live Streams.** Free public television, radio, and cameras in a theater player. Live subtitles stay with the stream, including a translated line when you pick a language other than English. A station can be shared as a post. Chat lives on the Global chat page.
- **Sola Skimer.** The live solar system and public signals from Earth.
- **Profile.** A permanent username tied to this device, a profile picture, and a recovery key that stays on this machine until you reveal it.
- **Account linking.** A model key, X, Google, Spotify, and Grok Bot. Connect X is one sign-in with PKCE. Google linking uses direct OAuth 2.0 + PKCE with no Google SDKs or telemetry. A Grok Bot webhook and an opt-in MCP bridge can be turned on here. Keys stay encrypted on this machine.
- **Preferences.** Chat sound, receipts, online status, friend requests, a verified display name for public spaces, the Global Chat privacy filter, and an app-wide theme: Orion Dark, Matrix, Cockpit Amber, Daylight Slate, or Tactical Crimson.
- **Relays.** This computer can run a local relay for this machine and this network. A join key is required. You can also use a personal relay or public relays. A relay can see who is signaling. It cannot read sealed messages.
- **About.** Check the desktop app for a newer Windows release, read the local-first policy, and open the Apache-2.0 licence and third-party notices.

Chat still works if the model, X, Spotify, captions, or the map cannot be reached.

## What 3.0 adds

3.0 keeps the 2.0 studio and adds the current Dashboard log and network ranks, people you follow in Global Chat, Live Streams station posts, Profile and Account linking as separate screens, Preferences, personal relays, device identity, and the disconnect notices that name why a peer left. The Studio screen uses the linked model and X from Account linking.

## Why version 1 was taken down

The public 1.x repository was removed because the Android signing key and its passwords had been committed. This repository is the later app, and that key is not in it. Do not use it to sign anything again.

Version 1 also looked up peers through the app server, let one bad peer drop a whole room, accepted a sealed message again after a restart, left the address key where the page could read it, and opened local signaling on the network. Later versions drop only the bad peer and remember recent seals across a restart. In 3.0 the local relay listens for this computer and this network, and a join is refused without the current key. A group still joins with one shared passphrase.

## Run it

On Mac, Linux, and Windows, start it in a terminal and open the page on this computer.

```bash
cp .env.example .env.local
npm install
npm test
npm run dev -- --hostname 127.0.0.1 --port 3001
```

Open http://127.0.0.1:3001. Connect X uses the publisher Client ID and a loopback callback on this host. `127.0.0.1` and `localhost` are different callback addresses. Preview and share on X work without an X API key.

`.env.local` and the database in `data/` stay on this machine. They are not in this repository. `.env.example` lists the names with empty values.

## Windows desktop app

Windows is the packaged release. The terminal steps above also work on Windows.

```bash
node scripts/package-apps.mjs windows
```

The installer is written under `dist-installers/`. Secrets stay in the app's own data folder.

## Licence

Smooth Orion's own code is Apache License 2.0, copyright 2026 Zyntrex Studios Ltd. See `LICENSE` and `NOTICE`.

Free use is non-commercial, including personal use. The licence includes a patent grant. It does not grant trademark rights, and it does not cover third-party libraries or model weights.

Whisper and ONNX Runtime are MIT. NLLB-200 is CC-BY-NC-4.0 and is downloaded only when a subtitle language other than English or Original is chosen. libvips is LGPL-3.0-or-later. The list is `THIRD_PARTY_NOTICES.md`, and under Settings → About → Open source licences.

Source: https://github.com/kodai-rr/Smooth-oRion
