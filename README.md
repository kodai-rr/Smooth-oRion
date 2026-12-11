# Smooth Orion

A private studio for thinking, listening, posting, and watching the earth.

## Run

```bash
cp .env.example .env.local
npm install
npm run dev -- --hostname 127.0.0.1 --port 3001
```

Open http://127.0.0.1:3001. `127.0.0.1` and `localhost` are different callback addresses.

## Layout

- `app/` pages and API routes
- `components/` the studio, room, and Sola Skimer
- `lib/` sessions, models, feeds, and encryption
- `data/` the local database. It stays on this machine.
- `.env.local` keys and `SESSION_SECRET`. Copy the names from `.env.example`.

## What it does

- Choose a model in Account. Keys are encrypted in the local database.
- Connect X in Account.
- Follow the current Spotify track.
- Open a sealed peer-to-peer room when you choose Connect. It stays off until then.
- Use Sola Skimer for the live solar system, each world's trajectory, and the Earth's public signals.

## Install

The running studio can be installed from the browser: Add to Home Screen on iPhone, Install app on Android, and Install on Mac or Windows. The seal is the icon.

Desktop installers bundle the server:

```bash
npm run package:desktop
```

That writes a Mac disk image and zip under `dist-installers/`. On Windows, run the same command there for a Windows zip. Secrets stay in the app's own data folder and are not copied into the installer.

Each GitHub release also includes `Smooth-Orion-android-<version>.apk`. That app is its own peer. It opens on the phone, joins the public room by itself, and includes the studio: dashboard, chat, stations, sky, account, and updates. Updates downloads the next release and opens the installer on the phone. It does not need a studio running on another computer.

## Licence

Smooth Orion's own code is Apache License 2.0, SPDX `Apache-2.0`, copyright 2026 Zyntrex Studios Ltd. The licence text is `LICENSE`. The copyright notice is `NOTICE`.

You may use Smooth Orion for free for non-commercial purposes. Non-commercial use includes personal use and any use that is not commercialized. Apache 2.0 is the licence for Smooth Orion's own code. It includes a patent grant. People who distribute the code must keep this licence, keep `NOTICE`, and mark files they changed. It does not grant trademark rights. It does not cover third-party libraries or model weights, and it is not a privacy policy.

Other licences stay on their own components. Whisper and ONNX Runtime are MIT. NLLB-200 is CC-BY-NC-4.0. That licence covers free non-commercial use of those weights, and they are downloaded only when a subtitle language other than English or Original is chosen. The weights are not in the installer. libvips is LGPL-3.0-or-later and is not relicensed. The inventory is `THIRD_PARTY_NOTICES.md`, and the same list is under Settings → About → Open source licences. Run `npm run licenses` after dependency changes.

Source is at https://github.com/kodai-rr/wildcardProjectnexim. Releases are at https://github.com/kodai-rr/Smooth-oRion.

## Updates

Branch from `main`. Keep secrets, `data/`, and `.env.local` out of commits. `.env.example` lists the variable names with empty values.
