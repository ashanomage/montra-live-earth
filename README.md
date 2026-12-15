# Montra Live Earth

**Every Montra trade, on a living 3D Earth.**

[Live site](https://montraearth.pages.dev/) · [Source](https://github.com/ashanomage/montra-live-earth) · [montramarkets.xyz](https://montramarkets.xyz) · [@MontraXYZ](https://x.com/MontraXYZ)

![Montra Live Earth](docs/screens/01-hero.jpg)

## What it is

An independent live explorer for Elysium. The Earth at night, with an arc for every trade the Montra stream reports. Watch activity arrive in real time, search a token, open its market panel, inspect a trade, follow a wallet, or replay the last minutes of activity.

- A live stream of Montra pool trades, proxied by a Cloudflare Pages Function
- One arc per pool leg, with the token, side and USD estimate
- Token search from `/`, by name, ticker or address
- A token panel with market cap, volume, holders, liquidity, candles, links and a trade button
- Trade detail with the transaction, contract, wallet and a follow-wallet filter
- Historical playback at 1x, 4x, 16x or 64x from a real capture
- Cinematic mode, ambient sound and fullscreen
- A phone layout that keeps the globe, feed and controls usable
- No wallet connection and no signature

The arcs are symbolic. They are seeded from the event and drawn between points on the globe, so they represent activity without revealing where a trader is.

<p align="center"><img src="docs/screens/preview.gif" width="480" alt="Montra Live Earth preview"></p>

<p align="center"><a href="https://github.com/ashanomage/montra-live-earth/releases/download/v1.0.0/montra-live-earth-demo.mp4">Watch the 9 second live demo, 16:10, MP4</a></p>

## The experience

| Desktop | Phone | Live launches |
| --- | --- | --- |
| ![Desktop](docs/screens/01-hero.jpg) | ![Phone](docs/screens/02-mobile.jpg) | ![Live launches](docs/screens/03-launches.jpg) |

| Token panel | Trade detail | Historical replay |
| --- | --- | --- |
| ![Token panel](docs/screens/04-token.jpg) | ![Trade detail](docs/screens/05-trade.jpg) | ![Replay](docs/screens/06-replay.jpg) |

## Under a second

- The first paint is a 75 KB poster, not the 3D scene, so the Earth is visible immediately.
- The app module loads after DOMContentLoaded, letting the poster win the first frame.
- The build inlines the latest MONTRA trades and renders five rows in the HTML. The feed has real trades before the app starts.
- Textures ship as WebP: about 0.7 MB for the pair instead of 5 MB of JPEG.
- The 3D globe and the live stream take over as soon as they are ready, usually under two seconds on a good connection.

## How it works

1. **Stream.** The Pages Function proxies `https://api.montramarkets.xyz/api/stream`, forwards the event stream unbuffered, validates the cursor and keeps the response open.
2. **Decode.** Each event becomes a pool leg: token, quote, side, fee-adjusted quote amount, approximate USD and a stable identity from the transaction hash and log index.
3. **Draw.** three.js renders the night Earth. Each event becomes a seeded arc with its own hue and bend. The camera, rotation, zoom and cinematic mode are all local.
4. **Explore.** A token panel reads details and candles from the public API. A trade opens its receipt view. A wallet filter follows one address without connecting anything.
5. **Replay.** If the live source fails, or when historical playback is opened, the app replays `public/history.json`: 204 authentic trades across 49 pools from 2026-12-15.
6. **Presence.** Visitor counts are strictly opt-in. A visitor who clicks "Share my country" gets a random ID, kept in memory, and the Function stores only the country and an expiry for 90 seconds.

## Stack

- TypeScript and Vite
- three.js for the Earth, atmosphere and arcs
- Web Audio for the ambient bed
- Lucide icons
- Cloudflare Pages for the static site and the SSE proxy
- Cloudflare D1 for the optional visitor presence
- Inter and IBM Plex Mono

## Run it locally

```bash
npm ci
npm run dev -- --host 127.0.0.1   # http://127.0.0.1:5173
npm test                          # receipt, filtering, throttling and server checks
npm run build                     # strict TypeScript and the production build
```

On Windows, `Start Montra.cmd` installs the locked dependencies and opens the local server.

The Vite dev server proxies only `/api/stream`. The presence endpoint needs the Pages Function and D1.

## Deploy

```bash
npm run build
npx wrangler pages deploy dist/client --project-name montraearth
```

Cloudflare Pages serves `dist/client` directly and runs the Function at `functions/api/[[path]].js` for `/api/*`. The D1 binding is `DB` in `wrangler.jsonc`. If D1 is missing, the globe and the stream still work and only the visitor counter is unavailable. Cloudflare's D1 free tier has a daily row read limit; when it is reached, the counter reports unavailable until midnight UTC and the rest of the app is unaffected.

The live site runs at https://montraearth.pages.dev/.

## Project structure

```
index.html            the page shell, HUD and dialogs
src/
  main.ts             boot, HUD, presence, stats and controls
  data.ts             stream decode, token data, replay and archive
  earth.ts            the night Earth, atmosphere and shader
  effects.ts          trade arcs, glows and trails
  view.ts             camera, rotation, zoom and picking
  explore.ts          token panel, search and trade detail
  logs.ts             Elysium contract constants and RPC fallback
  style.css  explore.css
public/
  history.json        the historical capture
  poster.jpg          the instant Earth poster
  fallback.jpg  mark.svg  og.jpg
  textures/           Earth imagery, WebP plus JPEG fallback
scripts/seed.mjs      captures the latest trades for the first paint
seed.json             the inlined first paint seed
worker/index.js       the API handler shared with the Pages Function
functions/api/[[path]].js  the Cloudflare Pages Function for /api/*
tests/                receipt fixtures and server checks
docs/DATA.md          data and privacy
docs/screens/         screenshots and the preview
SOURCES.md            every data source and the interpretation rules
RESEARCH.md           the design research
```

## Data and privacy

**No account, no wallet connection, no API key. Visitor presence is opt-in and stores only a country count.**

- Reads Montra's public API and the public Elysium RPC. No private endpoint is used.
- The app records no IP address, no device fingerprint and no wallet.
- If a visitor chooses to share, the Function stores a random ID, the Cloudflare country code and a 90 second expiry in D1. The ID is in memory only and is deleted when they stop sharing. No IP is stored.
- The historical capture is public trade data. It contains no wallet identity beyond the public addresses already in the stream.
- There is no analytics script and no third-party tracker.

Read the full note in [docs/DATA.md](docs/DATA.md) and the source rules in [SOURCES.md](SOURCES.md).

## Credits

- Earth imagery: NASA Black Marble 2016, NASA Earth Observatory. No NASA endorsement is implied.
- Relief, clouds and roughness: Solar System Scope, CC BY 4.0, resized and channel-packed by the three.js contributors.
- Fonts: Inter and IBM Plex Mono, under the SIL OFL.
- Montra name, logo and token data belong to Montra and their owners.

The code is MIT licensed. The Earth imagery, textures and Montra brand assets are not.

<img src="docs/author.jpg" width="56" height="56" alt="@ash_anomage">

Built by [@ash_anomage](https://x.com/ash_anomage) for Montra.

Montra Live Earth is an independent community project and is not an official Montra product unless Montra says so. It is not financial advice and it is not a guarantee of execution or accounting.
