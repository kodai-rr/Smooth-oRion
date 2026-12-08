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

## Updates

Branch from `main`. Keep secrets, `data/`, and `.env.local` out of commits. `.env.example` lists the variable names with empty values.
