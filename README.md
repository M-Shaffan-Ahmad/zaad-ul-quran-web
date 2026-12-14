# Zaad ul Quran (زاد القرآن)

A mobile-first Quran reading, understanding, and gesture-based Tajweed practice web app built for **BuildGood (Ramadan)**. It combines Digital Khatt Arabic scripts, Roman Urdu and English translations, thematic reading portions, word-level meanings and audio, local progress tracking, and silent Finger-Glide Tajweed coaching.

The application is a **React single-page app and installable PWA** with an optional lightweight Node/Vercel serverless proxy (`/api/qf/*`) for authenticated **Quran Foundation Content API** and **Quran ID (OAuth2 + PKCE) User API** integrations. Quran JSON and fonts are bundled with the site so core reading and Tajweed practice work instantly offline or without login.

## Documentation map

Start here, then use the guide for the area you are changing:

| Document | What it explains |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | React composition, state ownership, routing, audio, storage, PWA behavior, styling, and the full source map |
| [Quran data pipeline](docs/DATA_PIPELINE.md) | Source databases, JSON schemas, generation algorithm, editorial data, validation, and cache versioning |
| [Tajweed engine](docs/TAJWEED_ENGINE.md) | Timing formulas, letter zones, gesture recognition, calibration, scoring, haptics, and audio synchronization |
| [Development guide](docs/DEVELOPMENT.md) | Setup, commands, manual verification, deployment, troubleshooting, and current implementation caveats |
| [AGENTS.md](AGENTS.md) | Concise project map and invariants for coding agents and contributors |

## What is implemented

- **All 114 Surahs:** 6,236 ayahs, 77,433 word records, and 558 ruku-based reading portions in the checked-in generated corpus.
- **Two Arabic scripts:** IndoPak and Uthmani Digital Khatt fonts, structured Tajweed-colored spans, and a one-tap script switch.
- **Translations:** Roman Urdu by default, lazy-loaded Sahih International English and Nastaliq Urdu packs, optional dual translations, and word-by-word meanings.
- **Thematic reading:** curated Roman Urdu titles and takeaways for 43 Featured Surahs (1, 18, 36, 55, 56, 67, and 78–114), plus Al-Baqarah's opening three portions.
- **Word understanding:** tap Arabic words for meanings, Tajweed rules, audio, and a letter-cluster drill; tap difficult Roman Urdu terms for a 132-entry glossary with 180 mapped word forms and a saved Word Bank.
- **Finger-Glide Tajweed:** an interactive landing-page ayah preview, right-to-left pointer tracking, calibrated reciter-relative pacing, letter-level hold zones, Madd/Ghunnah counts, Qalqalah bounce detection, Izhar no-hold checks, visual pacer, haptics, and mistake review.
- **Audio:** word, ayah, and continuous portion playback with word/letter highlighting. Eight reciters are configured; Al-Husary (Muallim) timings are bundled and the others are resolved through the Quran Foundation API.
- **Local progress:** completed portions and Surahs, reading position, streaks, Tajweed practice, saved words, settings, JSON backup/restore, and an anonymous local profile ID.
- **Sharing:** browser-rendered 9:16 and 4:5 PNG reflection cards with native sharing or download/copy-link fallback.
- **Quran Foundation Content API:** Ayah-level **Tafsir Ibn Kathir (Abridged)**, **Surah Info** (revelation context & themes), and authenticated alternate-reciter audio/word timings via `/api/qf/*` (`server/qfHandler.mjs`, `api/qf/[...path].mjs`).
- **Quran ID & User APIs (optional):** OAuth2 Authorization Code + PKCE sign-in in Settings to sync ayah bookmarks, reading sessions, and activity streaks with Quran Foundation accounts while keeping local-first storage authoritative.
- **PWA support:** application manifest, production service worker, cached shell/data/fonts, and a Featured Pack download control.

## Quick start

Prerequisites:

- Node.js 20 or newer (Node 20 matches the Replit module)
- npm
- Python 3 only when regenerating Quran data

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite listens on `0.0.0.0`, so a device on the same network can also use the host machine's LAN address. Copy `.env.example` to `.env` and set `QF_CLIENT_ID` / `QF_CLIENT_SECRET` from the [Quran Foundation Developer Console](https://api-docs.quran.foundation/) to enable live Tafsir Ibn Kathir, Surah Info, authenticated reciter audio, and Quran ID sign-in.

The checked-in `public/data/` corpus is sufficient to run the app. Do **not** run the data generator for ordinary setup.

## Commands

```bash
npm run dev         # Vite development server on port 5173 (includes /api/qf/* proxy)
npm run typecheck   # Strict TypeScript check without emitting files
npm run build       # tsc -b followed by the production Vite build in dist/
npm run preview     # Serve the production build on port 4173 (includes /api/qf/* proxy)
npm start           # Run standalone Node production server (dist/ + /api/qf/*)
npm run data:build  # Regenerate public/data from external mushaf2_0 assets
```

There is currently no automated test runner or lint script. Use the [manual verification checklist](docs/DEVELOPMENT.md#manual-verification) alongside `typecheck` and `build`.

## Repository at a glance

```text
src/
  App.tsx                  Application coordinator and route-level state
  components/             Reading, Tajweed, dialogs, sharing, and navigation UI
  hooks/                  Settings, progress, audio, reciter, translation, and gesture logic
  utils/                  Timing, routing, storage, offline, sharing, and haptic utilities
  data/                   Reciters, Tajweed metadata, featured themes, Roman glossary
  types/quran.ts          Shared runtime and persisted TypeScript contracts
  index.css               Tailwind v4 entry, fonts, theme tokens, Tajweed and motion CSS
public/
  data/                   Generated Surah and translation JSON served at /data/*
  fonts/                  Local Digital Khatt Arabic fonts
  icons/                  Dark-emerald Arabic logo, ز favicon, and PWA icons
  manifest.webmanifest    Installable-app metadata
  sw.js                   Production service worker
  _redirects              SPA fallback for compatible static hosts
scripts/
  build_quran_data.py     Reproducible corpus generator; requires external source assets
  fix_mushaf_madd_tags.py One-off source-database Madd-tag repair utility
font-archives/            Ignored local font archives; not runtime inputs
```

`dist/` is generated by `npm run build`; edit source and `public/`, not `dist/`.

## Regenerating Quran data

The generator reads SQLite/ZIP databases from a hard-coded sibling checkout:

```text
/home/shaffan/Ishraaq Labs/Flutter/mushaf2_0/assets
```

Adjust `SOURCE_ASSETS` in `scripts/build_quran_data.py` for another machine, then run:

```bash
npm run data:build
```

This overwrites generated files under `public/data/`. Read the [data pipeline guide](docs/DATA_PIPELINE.md) first, especially the source-database requirements, integrity checks, and cache-version steps.

### Quran Foundation API & Deployment

1. Copy `.env.example` to `.env` (or configure environment variables in Vercel/Replit):
   - `QF_CLIENT_ID` and `QF_CLIENT_SECRET` (for Content API: Tafsir Ibn Kathir, Surah Info, authenticated reciter audio).
   - Optional `QF_USER_CLIENT_ID`, `QF_USER_CLIENT_SECRET`, `QF_REDIRECT_URI`, and `QF_USER_SCOPES` (for Quran ID OAuth2 + PKCE and User API sync).
2. **Vercel:** Uses `api/qf/[...path].mjs` and `vercel.json` automatically alongside `npm run build` (`dist/`).
3. **Node / Replit (with backend proxy):** Run `npm run build` then `npm start` (`server/index.mjs` serves both `dist/` and `/api/qf/*`).
4. **Static-only deploy:** `.replit` configures `npm run build` -> `dist/`, though `/api/qf/*` requires either Vercel serverless functions or running `npm start`.
