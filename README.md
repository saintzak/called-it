# CALLED IT

**Prove it before you trade it.**

CALLED IT is a native Android application for Solana Mobile (built with Expo / React Native and Solana Mobile Wallet Adapter 2.0) that turns market calls into undeletable, signer-verified Memo v2 commitments on Solana Devnet and scores them deterministically against CoinGecko Onchain OHLCV candles and a SOL/USDC benchmark.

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
| - Android Share Sheet (ACTION_SEND|                                        |                                     |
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

## Mobile-First Capabilities

1. **Android Share Sheet & Clipboard Token Intake**: Share any GeckoTerminal, DexScreener, pump.fun, Birdeye, `solana:` link, or contract address directly into Called It from X, Telegram, or Chrome (`calledit:///?shareText=...` + hidden `/share` redirect).
2. **5-Metric Conditions Snapshot Before Calling**: Surfaces price, liquidity, pool age, 24h buy/sell ratio (amber warning `< 0.8x`), top-10 holder concentration (amber warning `>= 60%`), and on-chain mint/freeze authority status before the caller commits.
3. **Zero-Backdating Deterministic Scoring**: Entry price uses the open of the first CoinGecko OHLCV candle starting at or after the transaction `blockTime` (if no subsequent trade exists within bounds, falls back only to the last fully closed candle with `ts + periodSec <= blockTime`). Alpha vs SOL is evaluated as `sign * (tokenReturn - solReturn)` over identical `(resolution, entryTs, exitTs)` windows for `+1` (`UP`) and `-1` (`DOWN`).
4. **0-SOL Verification & Sponsored Devnet Commits**: Judges and testers with 0 SOL can verify MWA 2.0 Connect, Sign-In With Solana (SIWS), and off-chain Message Signing in Trust & Info, and co-sign sponsor-funded Memo v2 transactions built server-side (verified via `getSignatureStatuses` before any fallback to prevent duplicate calls).
5. **In-Person Camera QR & Seeker SGT Audit**: Generate a shareable Caller Profile QR (`calledit:///audit?addr=<wallet>`) with summary stats, scan any caller QR via `expo-camera`, or look up any `.skr` domain to verify mainnet Seeker Genesis Token ownership alongside devnet call history.
6. **Scheduled Local Resolution Alerts**: Uses `expo-notifications` (`AndroidImportance.HIGH`) to schedule a local alert at `blockTime + horizonSec` that navigates straight to the Record tab when tapped.

---

## Screenshots

Captured on Android 16 (`seeker36`) with SystemUI demo mode enabled:

| Call Tab (BONK Micro-Price & Sticky CTA) | Android Share Sheet Intake (JUP) |
| :---: | :---: |
| <img src="./docs/screenshots/01-call-bonk.png" width="320" alt="Call screen showing BONK conditions and sticky Record CTA" /> | <img src="./docs/screenshots/02-share-intake.png" width="320" alt="Jupiter conditions loaded via Android Share Sheet" /> |

| Record Tab (Clean Empty CTA) | Caller Audit (Sign-Verified Check) |
| :---: | :---: |
| <img src="./docs/screenshots/03-record.png" width="320" alt="Record screen prompt" /> | <img src="./docs/screenshots/04-audit.png" width="320" alt="Audit caller lookup and signer-verified check" /> |

| Caller Profile QR & Stats | Camera QR Reticle | Trust & Info (0-SOL SIWS) |
| :---: | :---: | :---: |
| <img src="./docs/screenshots/05-audit-qr.png" width="240" alt="Shareable Caller Profile QR and stats" /> | <img src="./docs/screenshots/06-camera-scanner.png" width="240" alt="Camera QR viewfinder overlay" /> | <img src="./docs/screenshots/07-info-siws.png" width="240" alt="0-SOL SIWS verification and proxy health" /> |

---

## CoinGecko Attribution & API Key Security

- **Zero Secrets in APK or Source**: `COINGECKO_API_KEY` exists solely in server environment variables on Vercel (`called-it-api.vercel.app`) and local git-ignored `.env` files. All `/api/cg/*` endpoints enforce strict path/mint validation, caching, and rate limits. Release APKs are scanned post-build for key bytes and header strings.
- **Required Attribution**: Market metrics, token metadata, pool liquidity/age, holder ratios, and OHLCV candle series link visibly in-app to [CoinGecko](https://www.coingecko.com/en/api) (`Data provided by CoinGecko`) and [GeckoTerminal](https://www.geckoterminal.com) (`On-chain data by GeckoTerminal`).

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
# Sync shared core modules, typecheck, and run core Vitest suite (13 tests)
cd core
npm run typecheck
npm test

# Sync core into proxy, verify SHA-256 parity + pagination/security tests (7 tests)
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
