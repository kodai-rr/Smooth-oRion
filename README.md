# Kodai

A local studio for talking with Grok and posting on X.

Grok works from an xAI API key on its own. Connecting X is only needed when you want to publish.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Keys

You can paste keys in Account, or put them in `.env.local`:

- `XAI_API_KEY` from [console.x.ai](https://console.x.ai)
- `X_CLIENT_ID` and `X_CLIENT_SECRET` from [developer.x.com](https://developer.x.com)
- `APP_URL` must match the host you open, default `http://localhost:3000`
- Callback to register: `http://localhost:3000/api/x/callback`

The X app needs OAuth 2.0 user authentication, a confidential web client, and permission to read and write posts. Scopes requested: `tweet.read`, `tweet.write`, `users.read`, `offline.access`.

## What it does

- Talk with Grok while signed out of X
- Draft a post with Grok, then edit it
- Post the draft to X after you connect
- Optionally publish as soon as Grok finishes writing
