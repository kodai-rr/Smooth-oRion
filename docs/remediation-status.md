# Smooth Orion remediation status

This is not a completed security audit. Native Android and iOS were not compiled. No installer was built. Peers were not run across desktop, browser, and Android. Items below say what the code does now and what was actually executed.

Version 2.0.0 is the desktop app. The published history starts clean and does not contain the v1.0.70 Android signing key or its passwords. Do not sign another release with that key. No release tag was cut from this machine.

## What peer traffic does without the app server

Local mode is the default. The page opens `ws://127.0.0.1:47831`. The Next process starts that socket in `instrumentation.ts`. The socket answers `hello` with LAN addresses it learned from the UDP beacon. The page does not call `/api/local-peers` or any other `/api` route to join, discover, or send peer messages. A test reads `lib/local-peers.ts` and fails if `/api/` appears.

Messages after the connection are Trystero data channels. Local history and the address key stay on the device.

Public-relay mode uses Trystero 0.26 Nostr. `relay.nostr.blockhenge.com` is filtered out. There is no Smooth Orion API key. A public STUN server is used only in that mode. Custom mode reads `wss://` relays and an optional TURN URL from this device. If the custom list is empty, the room stays on the local socket. Changing mode applies on the next join.

An already open data channel does not need the signaling socket to keep sending. A new remote peer needs local pairing, a public relay, or a relay the user runs. The header says that. This is not a claim that WebRTC crosses every network with no infrastructure.

## Optional services that still leave the device

These are not used to discover peers or deliver chat:

- `/api/session`, `/api/settings`, `/api/grok` — account and optional model replies
- `/api/x`, `/api/spotify` — those logins
- `/api/news`, `/api/stations`, `/api/reactions` — stations and GIF search
- `/api/eye`, `/api/place`, `/api/street`, `/api/sky` — map and sky
- `/api/update` — app updates
- `https://photon.komoot.io` — place search

AI, X, Spotify, captions, news, and maps can fail while local chat still joins.

## Fixes in this pass

- One malformed peer no longer raises a room-wide score, clears history, or disconnects everyone. `lib/peer-guard.ts` scores that peer, decays by the minute, caps the map at 200, and the room closes only that peer's connection. Test: one peer quarantines at score 5 and a second peer stays clear.
- ICE candidates queue at most 32 and the queue clears on `close()`. A remote description with no ML-KEM line, or a key that is not 1184 bytes, is treated as an older peer and candidates are passed through. `addEventListener("icecandidate")` is sealed through the same path as `onicecandidate`.
- The posture label for a quiet room is "No anomalies detected".
- Nerd Mode is off until the user turns it on. It reads `getStats()` on connections that already exist, every 5 seconds, and prints unknown where a stat is missing. It does not open a peer connection and does not upload.

## Status after the follow-up

| Item | Severity | Status |
| --- | --- | --- |
| Peer discovery through the app server by default | High | Fixed. Local socket. Public relays are a separate choice. |
| One bad peer disconnects the room | High | Fixed. |
| Unbounded ICE candidates | Medium | Fixed. Cap of 32. |
| A peer with no ML-KEM key | Medium | Fixed. That peer is closed and its candidates are not passed through. |
| Replayed sealed message | High | Fixed for restart. The last 8000 seals are stored on this device. Older than that can be accepted again. |
| Address and name-recovery keys in page storage | Critical | Fixed on Android and desktop. The browser keeps the address secret in the page module, not in the value returned to the rest of the page. |
| Provider API keys sent from the phone page | High | Fixed. |
| Nerd Mode on by default | Low | Fixed. |
| Android signing keystore in the current tree | Critical | Fixed. Gitignored. |
| Cleartext signal socket on the LAN | Medium | Fixed. The socket binds to 127.0.0.1 and the page does not open LAN signal URLs. Loopback stays `ws://` because the page has to reach the local socket. |
| Call-address secret decrypted in the page | High | Fixed on desktop and Android (host holds it). Partly fixed in a normal browser: callers receive only the public key, and the secret stays in the address module. |
| Friend messages use P-256 only | Medium | Fixed. A friend channel also needs an ML-KEM exchange. P-256 alone does not open it. |
| Group rooms use one shared passphrase | Medium | Not fixed. The passphrase is the join secret for that room. Replacing it would reject every current room. |
| v1.0.70 signing keystore still in Git history | Critical | Fixed for this publication. Version 2.0 is a new history. The keystore and its passwords are not in it. Do not sign another release with that key. |

## Not done

- The 2.0 repository does not contain the Android keystore that signed v1.0.70. Older local branches may still have it. Do not push those branches, and do not sign another release with that key.
- A normal browser still decapsulates with the address secret inside the address module. Desktop and Android keep that secret in the host. Callers outside the module receive the public key only.
- Group rooms are still a shared passphrase. That passphrase is how someone joins the room. Friend channels now also require ML-KEM, so P-256 alone does not open a friend chat.
- The room screen is still one large component. A four-pane desktop redesign was not started.
- Electron still has `desktop/main.cjs` and `desktop/shell.cjs`. The shell proxy still exists for provider HTTP. It requires a per-launch token.
- Loopback cleartext remains for `ws://127.0.0.1`. The signal socket does not listen on the LAN.
- Trystero stayed at 0.26.0. 0.27 is a different wire protocol.
- Release workflows were not pinned to action SHAs. Installers were not built. Cross-platform calls were not run.
- Nerd Mode does not yet list every section in the specification. It shows peer count, ICE state, bytes, and RTT from a selected candidate pair, or unknown.

## Tests that were run

`node --experimental-strip-types --test lib/peer-guard.test.ts lib/sealed-rtc.test.ts lib/room-media.test.ts`

4 new checks passed, and the existing media checks passed. Typecheck reported no errors in the files this pass edited. That does not prove the native shells, the Nostr relays, or a two-peer call.
