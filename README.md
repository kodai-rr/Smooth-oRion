# Kodai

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
- `components/` the studio, room, and Skim Earth Tracker
- `lib/` sessions, models, feeds, and encryption
- `data/` the local database. It stays on this machine.
- `.env.local` keys and `SESSION_SECRET`. Copy the names from `.env.example`.

## What it does

- Talk with xAI, OpenRouter, Groq, Gemini, OpenAI, or Anthropic. Keys are encrypted in the local database.
- Draft a post, then publish it to X after you connect.
- Follow the current Spotify track.
- Open a sealed peer-to-peer room.
- Use Skim Earth Tracker for public flights, military ADS-B, satellites, storms, launches, earth events, and shipping lanes.

## Updates

Branch from `main`. Keep secrets, `data/`, and `.env.local` out of commits. `.env.example` lists the variable names with empty values.
