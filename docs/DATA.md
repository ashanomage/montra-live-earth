# Data and privacy

Montra Live Earth reads public data and never connects to a wallet. The only stored data is an opt-in country count.

## What the site reads

| Source | Used for |
| --- | --- |
| `https://api.montramarkets.xyz/api/stream` | the live trade stream |
| `/api/tokens`, `/api/tokens/{token}` | the directory, token details and links |
| `/api/tokens/{token}/candles` | the candles in the token panel |
| `/api/stats` | 24h volume and trade count |
| `https://rpc.elysium.kinetiq.xyz` | optional on-chain checks and fallback reads |
| `public/history.json` | the historical capture for replay and offline fallback |

All requests are reads. No key is needed and none is included.

## What is stored

| Place | What | Public |
| --- | --- | --- |
| Browser | Nothing persistent. No cookie, no `localStorage`, no `sessionStorage`. | No |
| Repository | `public/history.json`: 204 public trades used for replay. | Yes |
| Cloudflare D1 | Only if a visitor opts in: random ID, country code, expiry. | Aggregated counts only |

## Visitor presence

Visitor counts are opt-in. Nothing is stored until a visitor opens the visitors dialog and clicks "Share my country".

- The browser creates a random UUID with `crypto.randomUUID()`.
- The Worker reads the country from Cloudflare's request metadata and stores the ID, country and a 90 second expiry in D1.
- The ID is kept in memory only. It is not written to storage.
- Clicking "Stop sharing" deletes the row.
- The public response is a list of countries and counts, never IDs or addresses.
- No IP address is recorded by the app.
- If D1 is not bound, the counter reports unavailable and the rest of the app is unaffected.
- Cloudflare's D1 free tier has a daily row read limit. When it is reached, the counter reports unavailable until midnight UTC and the rest of the app is unaffected.

Cloudflare, as the host, may keep standard request logs under its own policy. The app does not write any.

## The historical capture

`public/history.json` is a real capture of the public stream: 204 trades across 49 pools from 2026-12-15, with token and quote fields from the directory. It is used for historical playback and as a fallback when the live sources fail. It contains public on-chain data and no personal information.

## What is not stored

- No wallet connection, signature or transaction.
- No account, email or name.
- No IP address or device fingerprint in the app.
- No analytics or third-party tracker.
- No API key.

## If Montra asks where the data is stored

> Montra Live Earth is a static site behind a Cloudflare Worker. It reads Montra's public API and the public Elysium RPC; there is no wallet connection and no account. The only stored data is an optional visitor counter: a visitor must click Share my country, and we store a random ID and the country code for 90 seconds, never an IP. The historical replay file is public trade data. There are no API keys and no user data beyond that opt-in counter.
