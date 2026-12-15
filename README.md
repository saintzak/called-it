# CALLED IT

**Prove it before you trade it.**

CALLED IT is a native Android application for Solana Mobile (built with Expo / React Native and Solana Mobile Wallet Adapter 2.0) that turns market calls into undeletable, signer-verified Memo v2 commitments on Solana Devnet and scores them deterministically against CoinGecko Onchain OHLCV candles and a SOL/USDC benchmark.

> **Network Model:** Calls are committed on **Solana Devnet** (0-SOL sponsored path — no mainnet SOL spent), while token metadata and OHLCV candles come from real Solana Mainnet liquidity pools via CoinGecko Pro.

Live Backend Proxy: `https://called-it-api.vercel.app`

---

## Overview

Most crypto trading calls happen in ephemeral chats where losing calls are deleted and cherry-picking is effortless. CALLED IT anchors every directional call (`UP` or `DOWN`, across `15m`, `1h`, `4h`, `24h`, or `7d`) as a compact `ci1` Memo v2 transaction signed directly by the caller's MWA wallet:

```text
ci1|m=<mint>|p=<pool>|d=<U|D>|h=<seconds>|liq=<intUsd>|age=<hours>h|bs=<ratio2dp>|t10=<pct1dp>|mf=<00|10|01|11>
```

Once recorded on Solana Devnet, calls cannot be edited or deleted, and both the caller and anyone auditing them see the full denominator: closed wins and losses, open calls, unscorable calls, dead pools, overlapping opposite-direction hedges, and spoofed non-signer transactions filtered out.

## Architecture

```text
+-----------------------------------+        HTTPS (Zero Keys in APK)        +-------------------------------------+
| Native Android App (Expo / RN)    | -------------------------------------> | Vercel Serverless Proxy             |
|                                   |                                        | https://called-it-api.vercel.app    |
| - Share Sheet (ACTION_SEND)       |                                        |                                     |
| - Clipboard token/URL detection   |                                        | - COINGECKO_API_KEY isolated on srv |
| - MWA 2.0 (Connect, SIWS, Co-sign)| <------------------------------------- | - Strict route & mint/pool allowlist|
| - Camera QR Scanner & Profile QR  |        JSON + Partial-Signed Tx        | - Solana Kit devnet RPC + Memo parse|
| - Local Resolution Alarms         |                                        | - Mainnet SGT & .skr identity lookup|
+-----------------------------------+                                        +-------------------------------------+
                 |                                                                         |             |
                 v                                                                         v             v
      [ Solana Devnet / MWA ]                                                   [ CoinGecko Pro ] [ Solana Mainnet ]
```

### Packages in This Repository

- [`core/`](./core): Pure TypeScript domain engine (`@called-it/core`) shared across backend and mobile (`scripts/sync-core.mjs` + SHA-256 parity test). Handles `ci1` Memo v2 encoding/decoding, URL/CA parsing, no-lookahead OHLCV entry/exit window selection, directional alpha vs SOL (`Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE`), Wilson 95% confidence intervals, hedge detection, and verdict generation.
- [`proxy/`](./proxy): Stateless Vercel Node/TypeScript API proxy (`@solana/kit`, `bs58`, `@solana-mobile/skr-domain`, `@solana-mobile/skr-genesis-token`). Holds `COINGECKO_API_KEY` and devnet fee-sponsor signer strictly server-side, paginates up to 1,000 signatures via `before`, fetches per-call `1m`/`1h` OHLCV windows using `before_timestamp` matched 1:1 with the SOL/USDC pool, and enforces IP rate limits + 1 SOL faucet reserve protection.
- [`app/`](./app): Native Android Expo / React Native app scaffolded from the official `solana-mobile` `expo-kit-wallet` template with custom Kotlin `withShareIntake` Android Share Sheet handling, `withReleaseSigning`, `expo-camera`, `expo-notifications`, `react-native-mmkv`, and MWA 2.0 signing.
- [`dapp-store/`](./dapp-store): Solana dApp Store publisher manifest (`config.yaml`), 512x512 app icon, and 1200x600 feature banner.

---

## How CoinGecko API Is Used

- **5-Metric Conditions Card Before Calling**: Every token pasted, quick-picked, or shared via Android Share Sheet fetches CoinGecko Pro Onchain token info, top liquidity pool, 24h buy/sell counts, top-10 holder percentage, and mint/freeze authority flags (`/api/cg/token` and `/api/cg/pool-to-token`).
- **Zero-Backdating OHLCV Benchmark Scoring**: Each Devnet call (`UP` or `DOWN` over `15m`, `1h`, `4h`, `24h`, or `7d`) resolves deterministically against CoinGecko Onchain OHLCV candles (`/api/cg/ohlcv`) using the open of the first candle starting at or after transaction `blockTime` (falling back only to the last fully closed candle) and compares directional return against the SOL/USDC pool (`Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE`) over identical `(resolution, entryTs, exitTs)` timestamps.
- **Zero Keys in APK + Required Attribution**: `COINGECKO_API_KEY` stays strictly server-side in Vercel environment variables (`https://called-it-api.vercel.app`) with route allowlisting and rate limiting. Every market surface visibly links to [CoinGecko](https://www.coingecko.com/en/api) (`Data provided by CoinGecko`) and [GeckoTerminal](https://www.geckoterminal.com) (`On-chain data by GeckoTerminal`).

### Upstream CoinGecko Pro Endpoints Used (via Server Proxy)

| Upstream Endpoint | Proxy Consumer | Purpose |
| :--- | :--- | :--- |
| `GET /onchain/networks/solana/tokens/{mint}` | `/api/cg/token` | Spot USD price, reserve liquidity, token symbol & name |
| `GET /onchain/networks/solana/tokens/{mint}/info` | `/api/cg/token` | Mint/freeze authority status, top-10 holder % distribution, GT score |
| `GET /onchain/networks/solana/tokens/{mint}/pools?page=1` | `/api/cg/token` | Pool ranking by volume, trade count, and major quote pair |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders?holders=10` | `/api/cg/token` | Fallback top-10 holder concentration lookup |
| `GET /onchain/networks/solana/pools/{pool}` | `/api/cg/pool-to-token` | Resolve shared GeckoTerminal / DexScreener pool URL to token mint |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{minute\|hour}` | `/api/cg/ohlcv`, `/api/score/:addr` | Time-bounded OHLCV candles (`aggregate=1`, `before_timestamp`, `token=`) for calls & `SOL/USDC` |
| `GET /onchain/simple/networks/solana/token_price/{mints}` | `/api/cg/price`, `/api/score/:addr` | Live mark prices for open calls |
| `GET /onchain/networks/solana/tokens/multi/{mints}` | `/api/score/:addr` | Batched symbol & token image metadata for Record and Audit lists |
| `GET /key` | `/api/health` | Live API plan rate limit (`500 rpm`) and remaining monthly credits |

## How Solana Mobile Is Used

- **Official Template + MWA 2.0 Flows**: Scaffolded from Solana Mobile's `expo-kit-wallet` template (`com.saintzak.calledit`). Supports one-tap MWA 2.0 wallet connect, 0-SOL Sign-In With Solana (SIWS), off-chain message signing, and Devnet `ci1` Memo v2 transaction co-signing (including optional fee-sponsored transactions built server-side).
- **Android-Native Mobile Workflows**: Registers custom `ACTION_SEND` intent handling (`withShareIntake`) for one-tap token sharing from Chrome, X, or Telegram, detects copied token URLs/mints on clipboard, schedules `expo-notifications` (`AndroidImportance.HIGH`) alarms at `blockTime + horizonSec` deep-linking to Record, and provides an `expo-camera` QR reticle (`calledit:///audit?addr=...`) alongside a shareable Caller Profile QR.
- **Seeker Identity & dApp Store Readiness**: Verifies Solana Mainnet Seeker Genesis Token (`SGT`) ownership and `.skr` domains (`/api/seeker/:addrOrDomain`) to anchor sybil-resistant caller records, with complete publishing metadata and assets in [`dapp-store/`](./dapp-store).

## Installable APK, Demo Video & Judge Quick-Start

- **Build Provenance**: Brand-new project built from scratch for the Solana Mobile Long Tail track (no prior codebase reused).
- **Installable Android Build (`v1.1.0`)**: Universal signed release APK (`arm64-v8a` + `x86_64`, `minSdk 24`, `targetSdk 36`, `versionCode 2`, `versionName 1.1.0`, `104,337,332` bytes, SHA-256 `310B4DA8FD04E875CEA6309640678C44F424FE45D1BEAAF2640EA273FE6D52AF`, `0` CoinGecko secrets embedded) compiled locally via `./gradlew assembleRelease` — download [called-it-v1.1.0-universal-release.apk](https://github.com/saintzak/called-it/releases/download/v1.1.0/called-it-v1.1.0-universal-release.apk) ([Release v1.1.0](https://github.com/saintzak/called-it/releases/tag/v1.1.0); baseline [Release v1.0.0](https://github.com/saintzak/called-it/releases/tag/v1.0.0) preserved).
- **Demo Video (`2:08` Narrated, `<= 3:00`)**: [Watch on YouTube (2:08)](https://youtu.be/-Lf3KIDpe80) · [Watch 1080p Walkthrough](https://called-it-api.vercel.app/demo.html) · [Direct MP4 Download (6.42 MB)](https://github.com/saintzak/called-it/releases/download/v1.1.0/called-it-demo-v1.1.0-1080p.mp4) (`127.59s`, narrated 1080p H.264 + 48 kHz stereo AAC, SHA-256 `7FEFC3EC773F89EF5B1B737FFF522EABD4D6718AC911F2F83C4D9DB23291C018`).

### Judge Quick-Start (0 SOL Required)

1. Install **Solana Mobile Fake Wallet** on Android 16 / emulator (or connect any MWA-compatible wallet for 0-SOL SIWS).
2. Install `called-it-v1.1.0-universal-release.apk` (`com.saintzak.calledit`).
3. Open **Call**, connect Fake Wallet (`0 SOL`), pick any token (or Share from GeckoTerminal via Android Share Sheet), and tap **Record** to sign a fee-sponsored Devnet call in one MWA prompt (verified E2E TX `4LztV29btxdh1YQY1Sod17o3h2yTt3uHLRg9WEpyYahCbbeNuxvR5J7XHAPdm8eNWXdS2XkhYWtSZyvXepcwbTCN`).
4. Open **Audit**, look up live verified wallet `5VKupeHZKmjBQbGEb3J7rCpdQPikhYde2BbHcWRu1N8g` (`12` closed · `5/12` beat SOL · `42%` · Wilson 95% CI `19–68%` · `0` open · `0` unscorable · `0` hedged) or scan a Caller Pass QR live with the camera, and tap any closed row to inspect its **Call Receipt** modal (`Called at` / `Entry candle open` / `Exit candle close` UTC timestamps, directional formula, Explorer & GeckoTerminal links).
5. Open **Trust** to run **Sign-In With Solana (0 SOL)** and **Sign a message**, then expand **All systems normal** to inspect live CoinGecko Pro quota (`500 rpm`) & sponsor SOL balance from `https://called-it-api.vercel.app/api/health`.

## Screenshots

Captured on Android 16 (`seeker36`) with Fake Wallet and SystemUI `12:00` demo mode enabled (`v1.1.0` "The Call Receipt" UI):

| Call Tab (BONK 5-Metric Card) | Android Share Sheet Intake (JUP) |
| :---: | :---: |
| <img src="./docs/screenshots/01-call-bonk.png" width="320" alt="Call screen showing BONK liquidity, 24h flow, holders, authority checks, and neutral UP/DOWN buttons" /> | <img src="./docs/screenshots/02-share-intake.png" width="320" alt="Jupiter conditions resolved via Android Share Sheet" /> |

| Live Single-Call Countdown (`0 closed · 1 OPEN`) | Populated Audit (`5VKu...1N8g`: `42%` · `5/12`) |
| :---: | :---: |
| <img src="./docs/screenshots/03-record.png" width="320" alt="Live Devnet Record screen for 0-SOL caller showing 0 closed and 1 OPEN BONK call counting down" /> | <img src="./docs/screenshots/04-audit.png" width="320" alt="Audited track record for 5VKu...1N8g showing 12 closed non-hedged calls, 5/12 beating SOL (42%), and Wilson 95% CI 19–68%" /> |

| Live CameraX QR Scanner (`Walk_to_image_room`) | Trust & Cryptographic Proofs (`0-SOL SIWS`) |
| :---: | :---: |
| <img src="./docs/screenshots/06-camera-scanner.png" width="320" alt="CameraX and MLKit QR scanner framing a Caller Pass QR for auto-decode" /> | <img src="./docs/screenshots/07-info-siws.png" width="320" alt="0-SOL SIWS verification and expanded CoinGecko Pro proxy health telemetry" /> |

Additional verified `v1.1.0` captures ([`01-call-360dp.png`](./docs/screenshots/01-call-360dp.png) at `360dp` compact width, [`02b-call-confirmed.png`](./docs/screenshots/02b-call-confirmed.png) sponsored commit footer receipt, [`03b-evidence-modal.png`](./docs/screenshots/03b-evidence-modal.png) MEW Call Receipt proof, and [`05-audit-qr.png`](./docs/screenshots/05-audit-qr.png) ticket-notched Caller Pass QR) live under [`docs/screenshots/`](./docs/screenshots).

## Known Limitations

- **Devnet Commits vs. Mainnet Candles**: On-chain `ci1` memos anchor on Solana Devnet (enabling zero-cost judge testing via MWA fee sponsorship), while token conditions and 1:1 benchmark OHLCV candles query Solana Mainnet pools via CoinGecko Pro.
- **Devnet Cluster Permanence**: Calls are immutable within Solana Devnet history, but Devnet is a test cluster whose ledger state is not guaranteed permanent across cluster resets.
- **Off-Chain Trust Signatures**: Trust-tab `Sign in with Solana` and `Sign a message` flows display the wallet's returned signed output without running local ed25519 signature verification in `v1.1.0`.
- **Transient Empty Candle Responses**: A temporarily empty CoinGecko candle response is shown as Unscorable until the next refresh; closed windows are cached in-memory per proxy isolate (`ttlMs = 86,400,000`).
- **Emulator vs. Hardware MWA**: On-device Seeker `SGT` NFTs and `.skr` domains resolve against Solana Mainnet, while emulator E2E testing uses Solana Mobile Fake Wallet on Devnet with emulated/virtualscene dual cameras.

---

## Local Setup, Tests & Build

### Prerequisites

- Node.js 20+
- Android SDK (`minSdk 24`, `compileSdk 37`, `targetSdk 36`), JDK 21, and NDK 27
- Environment files copied from `.env.example` (never commit `.env`):
  - [`proxy/.env.example`](./proxy/.env.example) -> `proxy/.env`
  - [`app/.env.example`](./app/.env.example) -> `app/.env`

### 1. Run Core & Proxy Typechecks and Unit Tests

```bash
# Sync shared core modules, typecheck, and run core Vitest suite (15 tests)
cd core
npm run typecheck
npm test

# Sync core into proxy, verify SHA-256 parity + pagination/security tests (10 tests)
cd ../proxy
npm run typecheck
npm test
```

### 2. Typecheck Mobile App & Build Release APK

```bash
cd app
node scripts/sync-core.mjs
npx tsc --noEmit
npx expo prebuild -p android --clean

cd android
# Release signing requires keystore properties configured in your Gradle user properties
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
```

### 3. Proxy Endpoints (`https://called-it-api.vercel.app`)

| Method | Route | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | CoinGecko key quota status, devnet sponsor address/balance, attribution metadata |
| `GET` | `/api/cg/token?mint=...` | Aggregated 5-metric Conditions-at-Call snapshot |
| `GET` | `/api/cg/pool-to-token?pool=...` | Resolves GeckoTerminal/DexScreener pool address to base token mint |
| `GET` | `/api/cg/ohlcv?...` | Time-bounded OHLCV candle series with `before` pagination |
| `POST` | `/api/tx/commit` | Builds & sponsor-signs devnet `ci1` Memo v2 transaction for user co-signature |
| `GET` | `/api/score/:addr?mode=self\|audit` | Paginated signer-verified history + per-call CoinGecko OHLCV & SOL alpha scoring |
| `GET` | `/api/seeker/:addrOrDomain` | Mainnet Seeker Genesis Token (`SGT`) ownership and AllDomains `.skr` lookup |
| `POST` | `/api/faucet` | Rate-limited devnet SOL micro-faucet protected by a 1 SOL sponsor reserve |

---

## License

[MIT](./LICENSE)

Bundled UI typography (`Inter`, `Space Grotesk`, and `DM Mono`) is licensed under the SIL Open Font License 1.1; see [`app/assets/fonts/OFL.txt`](./app/assets/fonts/OFL.txt).
