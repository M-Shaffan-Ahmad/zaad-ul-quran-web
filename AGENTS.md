# AGENTS.md

Guidance for coding agents and contributors working in this repository. Keep this file current when commands, architecture, data contracts, or project conventions change.

## Read before changing code

- `README.md`: product scope, setup, and documentation index.
- `docs/ARCHITECTURE.md`: runtime composition and source map.
- `docs/DATA_PIPELINE.md`: required before changing generated JSON, scripts, schemas, or editorial content.
- `docs/TAJWEED_ENGINE.md`: required before changing gesture, timing, Tajweed, or audio-highlight behavior.
- `docs/DEVELOPMENT.md`: verification, deployment, and known implementation caveats.

## Project summary

Zaad ul Quran is a mobile-first, client-only React 19 + TypeScript + Vite 6 + Tailwind CSS 4 Quran SPA/PWA. Roman Urdu is the default translation and IndoPak is the default script. It has no backend, authentication, database server, environment-variable setup, React Router, or global state library.

The checked-in corpus contains 114 Surahs, 6,236 ayahs, 77,433 words, and 558 portions. Forty-three Featured Surahs and Al-Baqarah's opening three portions have additional curated editorial content.

## Commands

```bash
npm ci                 # Clean dependency install from package-lock.json
npm run dev            # Development at 0.0.0.0:5173
npm run typecheck      # tsc --noEmit
npm run build          # tsc -b && vite build; output in dist/
npm run preview        # Production preview at 0.0.0.0:4173
npm run data:build     # Destructive regeneration of public/data; see below
```

Node 20 matches `.replit`; newer compatible Node versions also work. Python is only needed for data scripts. No test or lint command currently exists. Do not claim UI behavior is verified without exercising it in a browser.

Do not run `npm run data:build` during routine frontend work. It requires the external `mushaf2_0/assets` checkout configured in `scripts/build_quran_data.py` and overwrites generated JSON. `scripts/fix_mushaf_madd_tags.py` mutates source SQLite databases outside this repository; run it only when that source repair is explicitly intended and backed up.

## Source ownership map

| Area | Primary files |
| --- | --- |
| Application composition, route state, sharing payloads | `src/App.tsx` |
| Entry and production service-worker registration | `src/main.tsx`, `src/utils/offlineCache.ts` |
| Shared data and persisted-state contracts | `src/types/quran.ts` |
| Home, search, filters, stats, Word Bank, landing Glide preview | `src/components/HomeView.tsx`, `src/components/HomeGlidePreview.tsx` |
| Reader, portion completion, scroll-spy, translations | `src/components/ReadModeView.tsx`, `src/hooks/useTranslationPack.ts` |
| Tajweed screen and visual rail layout | `src/components/TajweedGlideView.tsx` |
| Gesture state machine and practice scoring | `src/hooks/useTajweedGlide.ts` |
| Shared timing and letter-zone rules | `src/utils/tajweedTiming.ts` |
| Single-word cluster drill | `src/components/WordClusterDrill.tsx` |
| Arabic rendering | `src/components/ArabicWord.tsx` |
| Word inspector and glossary | `src/components/WordInspectorDialog.tsx`, `src/components/GlossaryDialog.tsx`, `src/data/romanGlossary.ts` |
| Audio element, seeking, playback frames | `src/hooks/useQuranAudio.ts`, `src/hooks/useAudioLetterGuide.ts` |
| Alternate-reciter API timing merge | `src/hooks/useReciterAudioData.ts`, `src/data/reciters.ts` |
| Settings and progress persistence | `src/hooks/useSettings.ts`, `src/hooks/useProgress.ts`, `src/utils/localDb.ts` |
| Routing and metadata | `src/utils/router.ts`, `src/App.tsx` |
| Reflection-card Canvas rendering and sharing | `src/utils/reflectionCard.ts`, `src/components/ShareCardDialog.tsx` |
| Theme, Tajweed colors, dialogs, glide motion | `src/index.css`, `src/data/tajweedRules.ts`, `src/components/ModalDialog.tsx` |
| PWA shell and cache behavior | `public/sw.js`, `public/manifest.webmanifest`, `src/utils/offlineCache.ts` |
| Corpus generation and source repair | `scripts/build_quran_data.py`, `scripts/fix_mushaf_madd_tags.py` |

## Invariants to preserve

### Arabic text and word identity

- Treat generated Quran text, diacritics, waqf marks, and zero-width joiners as content. Do not Unicode-normalize, re-space, trim interior segments, or reconstruct Arabic words from display text.
- Uthmani uses `WordData.t` and `WordData.s`; IndoPak uses `ti` and `si`, with fallbacks already implemented in `ArabicWord` and `tajweedTiming`.
- `WordData.i` is the 1-based spoken-word index and aligns text with recitation segments. Ayah markers are excluded.
- Audio timestamps are milliseconds relative to the Surah MP3. Word keys are `surahId:ayahNumber:wordIndex`; zone keys append `:zN`.
- Preserve the generated `[text]` / `[text, ruleClass]` segment tuples and their ZWJ cursive bridges. Run both Arabic scripts through the shared rendering/sanitization path.

### Portions and routes

- `portionIndex` is zero-based in memory and `lastRead`; route `part-N` and data `rukuNo` are one-based. Completed-portion keys are `surahId:rukuNo`.
- Routes are parsed and built manually in `src/utils/router.ts`. Preserve `/surah/:id-or-slug`, optional `part-N` or `ayah-N`, and trailing `glide` behavior, browser Back/Forward handling, canonical slugs, and SPA rewrites.
- Reader completion is driven by reaching a portion's final ayah, advancing explicitly, or a fully visible short portion. Preserve the user-scroll guard so merely opening a long portion does not complete it.

### Tajweed and real-time updates

- Right-to-left forward motion means increasing word and zone indices. Preserve backward-slip rejection, line-wrap guards, tap cancellation, pointer capture, and mobile scroll behavior.
- `tajweedTiming.ts` owns phonetic units, expected/min/max timing, rule priority, and zone construction. The full-ayah coach and single-word drill must use these shared calculations.
- Rule changes usually require coordinated updates in `build_quran_data.py`, `tajweedTiming.ts`, `tajweedRules.ts`, `index.css`, and sometimes `types/quran.ts`. Use the checklist in `docs/TAJWEED_ENGINE.md`.
- High-frequency progress uses refs plus subscription snapshots and direct DOM style updates. Avoid making the entire ayah list render at animation-frame frequency.
- Rail geometry depends on actual font/layout measurements, `ResizeObserver`, and `document.fonts.ready`. Recalculate after script, font scale, viewport, or portion changes.
- The engine measures gestures and time; it does not capture a microphone or evaluate pronunciation acoustically.

### Persistence and backups

- Settings and progress are mirrored between localStorage and IndexedDB (`zuq_local_db`, object store `kv`). Preserve normalization, legacy-key fallback, hydration guards, and merge behavior when changing schemas.
- Theme is stored separately under `color-scheme`; other settings use `zuq_settings_v1` and IndexedDB key `settings`.
- Progress uses `zuq_progress_v1` and IndexedDB key `progress`; anonymous profile data uses `zuq_anon_profile_v1` and `anon_profile`.
- Backup import merges progress records and keeps the newest reading position/latest activity; settings are normalized. Export schema identifier is `zaad-ul-quran-backup-v1`.
- Do not silently drop old keys or stored fields during migrations. Resetting progress replaces the full `ProgressState`, including saved words and Tajweed practice.

### Generated assets, caching, and deployment

- `public/data/` is generated but checked in. Ordinary frontend setup uses it directly; do not hand-edit individual generated Surah files for systemic changes.
- `dist/` and `font-archives/` are ignored/generated/local artifacts. Build from `src/` and `public/`.
- Quran request version is manually defined as `DATA_VERSION = 'v15'` in `src/App.tsx` and `/data/surahs.json?v15` in `public/sw.js`. Bump both for incompatible corpus changes and address all related caches.
- Service workers register only in production. Verify PWA changes using `npm run build && npm run preview`, with HTTPS or localhost and an actual offline reload.
- Before relying on the Featured Pack offline, address the documented cache-name mismatch: `src/utils/offlineCache.ts` uses `zuq-data-v1`/`zuq-shell-v1`, while `public/sw.js` uses `zuq-data-v2`/`zuq-shell-v2` and removes other cache names on activation.

## Coding conventions

- Match existing React function-component style, hook names, type-only imports, concise callback props, and Tailwind utility classes.
- TypeScript is strict with `noUnusedLocals` and `noUnusedParameters`. The app targets ES2022 and uses native browser APIs.
- Tailwind 4 is loaded through `@tailwindcss/vite`; theme tokens live in `src/index.css`. There is no Tailwind config file.
- Use native `<dialog>` through `ModalDialog`, existing theme CSS variables, and existing haptic/router/storage utilities instead of parallel implementations.
- Do not add a dependency without confirming the capability is missing and explaining why it is needed.
- Keep remote failures graceful: translation packs fall back, reciter failure retains default Surah data, and storage/cache APIs can be unavailable.

## Verification and documentation sync

At minimum, run:

```bash
npm run typecheck
npm run build
```

Then exercise affected user flows from `docs/DEVELOPMENT.md`, including real pointer gestures for Tajweed changes, both scripts for Arabic changes, and a production offline reload for service-worker changes. Check `git status` afterward and remove artifacts created by your own checks when they are not part of the change.

Update the relevant guide in the same change when altering behavior, schemas, commands, routes, storage keys, external services, cache versions, or setup requirements. Update this file when its map or invariants no longer match the code.
