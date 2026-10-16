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
- `APP_URL` is the public site address. On your own machine, Kodai uses the host and port in the address bar instead.

## Redirect URIs

`127.0.0.1` and `localhost` are different addresses. Copy the URI from Account while Kodai is open, and paste that exact value.

If the address bar is `http://127.0.0.1:3001`:

- X callback URI: `http://127.0.0.1:3001/api/x/callback`
- Spotify redirect URI: `http://127.0.0.1:3001/api/spotify/callback`
- X website URL can be `http://127.0.0.1:3001`

On [developer.x.com](https://developer.x.com), open the app, then User authentication settings. Choose a confidential web app with Read and Write, and paste the X callback under Callback URI / Redirect URL.

On [developer.spotify.com](https://developer.spotify.com), open the app, then Settings, and add the Spotify URI under Redirect URIs.

The X app needs OAuth 2.0 user authentication and permission to read and write posts. Scopes requested: `tweet.read`, `tweet.write`, `users.read`, `offline.access`. Spotify scopes: `user-read-currently-playing`, `user-read-playback-state`, `user-read-recently-played`.

## What it does

- Talk with Grok while signed out of X
- Draft a post with Grok, then edit it
- Post the draft to X after you connect
- Optionally publish as soon as Grok finishes writing
