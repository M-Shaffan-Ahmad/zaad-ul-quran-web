# Application architecture

This guide describes how the running application is assembled. For Quran JSON generation, see [DATA_PIPELINE.md](DATA_PIPELINE.md). For gesture and timing internals, see [TAJWEED_ENGINE.md](TAJWEED_ENGINE.md).

## 1. System shape

```text
Browser
  └─ React 19 SPA (TypeScript, Vite, Tailwind 4)
       ├─ App coordinator: route, selected Surah, dialogs, shared hooks
       ├─ Home / Read / Tajweed views
       ├─ localStorage + IndexedDB: settings, progress, anonymous local ID
       ├─ Cache Storage + production service worker: shell, fonts, Quran JSON
       └─ Canvas + Web Share/clipboard/download APIs: reflection cards

Same-origin static assets
  ├─ /data/surahs.json
  ├─ /data/surahs/{1..114}.json
  ├─ /data/trans/{en,ur}/{1..114}.json
  ├─ /fonts/*.otf
  └─ built JS/CSS and PWA files

External services
  ├─ audio-cdn.tarteel.ai: default full-Surah MP3s
  ├─ api.qurancdn.com: alternate-reciter MP3 URLs and segment timings
  ├─ reciter-provided audio URLs returned by that API
  └─ fonts.googleapis.com / fonts.gstatic.com: UI and fallback fonts
```

There is no application server. `App.tsx` coordinates browser state and callbacks directly; it does not use Redux, React Query, React Router, or a backend SDK.

## 2. Startup and composition

`src/main.tsx` imports global CSS, requests production service-worker registration, and mounts `App` inside React `StrictMode`.

`src/App.tsx` owns the application-level state:

- Parses the initial URL before first render.
- Fetches `/data/surahs.json?v15` once for the 114-Surah index.
- Loads the selected `/data/surahs/{id}.json?v15`, with an in-memory Surah cache.
- Owns selected Surah, active Read/Tajweed tab, initial portion, focused ayah, online status, and open dialogs.
- Creates shared settings, progress, translation, audio, and reciter hooks.
- Converts navigation and sharing actions into route updates or reflection-card payloads.

The rendered tree is conceptually:

```text
App
├─ Header
├─ HomeView                         when no Surah is selected
│  ├─ HomeGlidePreview            interactive Ash-Sharh 94:5 explorer
│  └─ ModalDialog (Word Bank)
├─ ReadModeView                     selected Surah + read tab
│  ├─ ArabicWord per word
│  └─ InlineGlossaryText per Roman Urdu ayah
├─ TajweedGlideView                 selected Surah + tajweed tab
│  ├─ ArabicWord and glide rails
│  ├─ GlideLivePill
│  └─ GlideCalibrationModal
├─ SettingsDialog
├─ WordInspectorDialog
│  └─ WordClusterDrill
├─ GlossaryDialog
└─ ShareCardDialog
```

### State ownership

| State | Owner | Lifetime |
| --- | --- | --- |
| Surah index and selected Surah JSON | `App` | Memory; Surah cache lasts for the page session |
| English/Urdu translation maps | `useTranslationPack` | Module-level cache for the page session |
| Selected portion and expanded translations | Read/Tajweed view | Component state; route stores selected portion/ayah |
| Settings and calibration | `useSettings` | localStorage + IndexedDB |
| Progress, saved words, streak, last-read | `useProgress` | localStorage + IndexedDB |
| Anonymous local profile | `localDb` helpers | localStorage + IndexedDB |
| Current audio element and playback target | `useQuranAudio` refs | One audio element for the app session |
| Alternate-reciter Surah timings | `useReciterAudioData` | Module-level reciter/Surah cache |
| Current glide session and live progress | `useTajweedGlide` refs | Current view/portion; published to subscribers |
| Full gesture results for the current Surah | `useTajweedGlide` state | Reset on Surah change; summary snapshots also enter progress |
| Rail height preference, clean-ayah markers | `TajweedGlideView` | Dedicated localStorage keys |

## 3. Loading and caching Quran data

### Surah index and Surah content

1. `App` fetches the small Surah metadata index on mount.
2. Opening a Surah sets `selectedSurahId` and updates the URL.
3. An effect fetches that Surah's full JSON unless its `DATA_VERSION:id` key exists in `surahCacheRef`.
4. Aborted/stale responses are ignored through a cancellation flag; loading and error states are rendered in `App`.
5. `useReciterAudioData` may return a copy of that Surah with alternate audio timings. `activeSurahData` is the resolved copy when available, otherwise the bundled Surah.

The current corpus version constant is `v15` in `src/App.tsx:34`. Query versions are cache-busting identifiers, not URL query parameters consumed by application code.

### Translation packs

`src/hooks/useTranslationPack.ts` keeps module-level maps for loaded packs and in-flight requests.

- Roman Urdu ayah text is already embedded in each Surah JSON as `ayah.ro`.
- English loads when English is primary, Show Both is enabled, or a user expands an English alternate translation.
- Urdu script loads when `showUrduScript` is enabled.
- Packs live at `/data/trans/en/{id}.json` and `/data/trans/ur/{id}.json`.
- Requests are deduplicated by language and Surah; failures leave the existing UI usable.

### Reciter resolution

`src/data/reciters.ts` defines eight reciters and their pace metadata.

- `husary_muallim` is bundled: use the Surah JSON's `audioUrl`, ayah timings, and word timings directly.
- Other reciters call `https://api.qurancdn.com/api/qdc/audio/reciters/{qdcId}/audio_files?chapter={surahId}&segments=true`.
- `mergeQdcReciterAudio` replaces the MP3 URL and maps API ayah/word timings onto the existing text and translations.
- If every word segment exists, timings are used directly. Missing words are interpolated over the ayah duration using `computePhoneticUnits`.
- On request failure, the bundled Surah remains visible and audible with an explanatory error. This is a fallback to default-reciter audio, not offline alternate-reciter audio.
- Changing reciter stops playback and resets pace to 1.0 and calibration to false.

## 4. Routing and metadata

`src/utils/router.ts` implements a small History API router.

| Route | Meaning |
| --- | --- |
| `/` | Home |
| `/surah/67` or `/surah/67-al-mulk` | Surah reader |
| `/surah/67-al-mulk/part-2` | Reader at one-based portion 2 |
| `/surah/67-al-mulk/ayah-5` | Reader focused on ayah 5; its containing portion is resolved after data loads |
| `/surah/67-al-mulk/glide` | Tajweed mode |
| `/surah/67-al-mulk/part-2/glide` | Tajweed mode at portion 2 |
| `/surah/67-al-mulk/ayah-5/glide` | Tajweed mode focused on ayah 5 |

Important behavior:

- Slugs are derived from numeric ID plus lowercase `nameSimple`; the numeric ID is authoritative.
- Invalid paths and IDs outside 1–114 resolve to Home.
- In-memory portion indices are zero-based; URL portions are one-based.
- `pushState` handles user navigation and `replaceState` canonicalizes slugs, active ayah, and metadata without adding history entries.
- `popstate` stops audio and restores route state.
- `App` updates title, description, Open Graph tags, and canonical URL on route changes.
- The static host must rewrite unknown application paths to `/index.html`; `public/_redirects` contains `/* /index.html 200` for compatible hosts.

## 5. Reader workflow

`src/components/ReadModeView.tsx` filters the full Surah to the active portion's ayah range.

### Reading position

- Initial selection prefers a deep-linked ayah, then the saved position in that portion, then the portion's first ayah.
- A requestAnimationFrame-throttled scroll-spy chooses the ayah nearest the viewport's 35% focal band.
- Selection updates are debounced by 200 ms and flushed on cleanup to `recordReadPosition`.
- Read mode also replaces the route with the active ayah deep link.
- Audio playback scrolls the active ayah into view and temporarily suppresses scroll-spy interference.

### Completion

A portion is marked complete when:

- The user scrolls/taps to its final ayah after actual scroll activity.
- The user chooses Next Portion or Next Surah.
- A short portion fits entirely within the viewport and remains open for the completion timer.

`markPortionComplete` is idempotent. When every `rukuNo` from 1 through `portionsCount` is complete, the Surah is marked complete. These actions update the streak.

### Reading tools

- Script selection in the reader header chooses `t/s` for Uthmani or `ti/si` for IndoPak; Surah Info opens beside the Surah title.
- Auto-next is controlled from Settings and continues ayah playback through the current portion.
- `ArabicWord` renders plain text, generated Tajweed segments, or computed letter zones depending on context.
- `useAudioLetterGuide` maps audio frames to word and letter-zone highlights.
- Inline Roman Urdu glossary matches open `GlossaryDialog`; saved entries appear in Home's Word Bank.
- Arabic word taps open `WordInspectorDialog`, which combines meanings, audio, rules, sharing, and `WordClusterDrill`.
- Sharing opens a Canvas-generated reflection card with a deep link.

## 6. Home and progress

`src/components/HomeView.tsx` provides search by Surah number, English name, meaning, or Arabic name (with `/` keyboard focus); animated Featured/All/Juz Amma/Completed filters; resume actions; a returning-user reading summary with a plain-language activity streak and backup-settings link; and Word Bank management. `HomeGlidePreview` keeps an interactive Ash-Sharh 94:5 word/zone preview in the hero for both new and returning readers, using the reader's selected Arabic script. It initially selects فَإِنَّ with its Ghunnah coaching rule and runs a one-shot ghost-touch walkthrough that follows shared letter-zone positions along a continuous rail, RU/EN-switchable synchronized Roman Urdu and Saheeh International English segments, variable per-word movement/dwell timing, and right-to-left sequential two-count beat dots with hold-duration elongation fills for Ghunnah and stopping Madd 'Iwad. The walkthrough yields to pointer/touch/focus input and is disabled for reduced motion. Home navigation scrolls to the Surah library or Glide preview and opens the app-level Word Bank dialog.

`src/hooks/useProgress.ts` stores:

- `completedPortions`: `surahId:rukuNo` to completion timestamp.
- `completedSurahs`: Surah ID to completion timestamp.
- `lastRead`: Surah, zero-based portion, ayah, and timestamp.
- `streakDays` and `lastActiveDate`, calculated from local calendar dates.
- `tajweedPracticedAyahs`: `surahId:ayahNumber` to latest clean/total word counts.
- `savedWords`: normalized word key to glossary display content and save timestamp.

Streaks advance on portion completion, Tajweed practice, and saving a word. Same-day activity does not increment the streak; consecutive yesterday/today activity does; older activity restarts at one.

During IndexedDB hydration, progress is scored by record counts and reading timestamp. The richer/newer state is merged into the other store. Backup import unions record maps, retains the newest last-read/latest-active values, and takes the maximum streak count.

## 7. Settings and persistence

`src/hooks/useSettings.ts` defines defaults and setters. Notable defaults are system theme, IndoPak script, Roman Urdu primary translation, medium font, Tajweed colors/spotlight/motion/haptics enabled, Al-Husary (Muallim), and pace 1.0.

Pace is clamped to 0.55–1.50. Settings are mirrored to both browser stores, with legacy `fehm_*` fallback and guards against IndexedDB hydration overwriting a user change made during startup.

| Data | localStorage | IndexedDB (`zuq_local_db`, store `kv`) |
| --- | --- | --- |
| Settings except theme | `zuq_settings_v1` | `settings` |
| Theme override | `color-scheme` (`light`/`dark`; absent means system) | Not duplicated |
| Legacy settings fallback | `fehm_settings_v1` | — |
| Progress | `zuq_progress_v1` | `progress` |
| Legacy progress fallback | `fehm_progress_v1` | — |
| Anonymous profile | `zuq_anon_profile_v1` | `anon_profile` |
| Rail preference | `zuq-rail-length-v1` | — |
| Clean-ayah markers | `zuq-glide-clean-ayahs-v1` | — |
| Compact-rail nudge dismissed | `zuq-compact-rail-nudge-v1` | — |

`src/utils/localDb.ts` resolves gracefully when IndexedDB is unavailable. `buildBackupJson` exports progress, settings, anonymous ID, export time, and `zaad-ul-quran-backup-v1`. Restore accepts objects containing progress and/or settings; `parseBackupJson` performs structural checks and `useSettings` normalizes imported settings.

## 8. Audio architecture

`src/hooks/useQuranAudio.ts` owns a single `HTMLAudioElement` and supports three targets:

- Word: seek to `a0`, stop after `a1` plus padding.
- Ayah: seek to ayah start and track its words.
- Portion: play a continuous timestamp range across ayahs and update active ayah/word state.

A `requestAnimationFrame` loop reads `audio.currentTime` and publishes `AudioFrameSnapshot` objects to subscribers. This avoids allocating separate MP3 requests for every word. `useAudioLetterGuide` and `useTajweedGlide` derive letter-zone guidance from those frames.

Playback rate is the calibrated pace multiplier, clamped to 0.55–1.50, with pitch preservation when supported. Route/tab/reciter changes stop playback. Browser autoplay rules still require a user action, and remote MP3s require network access and working CORS/media support.

## 9. PWA and offline behavior

`registerServiceWorker` runs only for production builds. `public/sw.js` uses:

- Network-first navigation with cached SPA-shell fallback.
- Cache-first same-origin `/fonts/` and `/data/` requests.
- Stale-while-revalidate for built `/assets/` files and `/icons/` branding assets.
- Precache for the shell, manifest, dark-emerald Arabic app icons and single-ز favicon, Digital Khatt fonts, and Surah index.

`src/utils/offlineCache.ts` additionally precaches fonts and implements Featured Pack download/status/clear controls in Settings. It downloads two fonts, the Surah index, and 43 featured Surah JSON files in batches of four. Translation packs and cross-origin audio are not included in that explicit pack.

**Current caveat:** the utility uses cache names `zuq-data-v1` and `zuq-shell-v1`, while the service worker uses `zuq-data-v2` and `zuq-shell-v2`. The worker's activation handler deletes names other than its own two, and its fetch handler does not read the utility's `v1` data cache. Treat Featured Pack offline reliability as unverified until these names and cleanup behavior are aligned and an offline browser test passes.

## 10. Styling, dialogs, and accessibility

- Tailwind CSS 4 is imported by `src/index.css` and enabled through `@tailwindcss/vite` in `vite.config.ts`; there is no separate Tailwind config.
- Theme colors are CSS variables using `light-dark()`. The selected theme is represented by the `meta[name="color-scheme"]` content and `:root:has(...)` selectors.
- Digital Khatt fonts are local; Amiri, Amiri Quran, Noto Nastaliq Urdu, and Plus Jakarta Sans have Google Fonts/fallback loading. Surah names use classical Amiri, and the home hero uses tight-tracked Plus Jakarta Sans.
- Home's navbar, hero content, reading summary, and Surah library share an 1180 px maximum-width container. The hero's ambient gradient belongs to a separate full-width section so it does not clip at the content edges.
- Tajweed classes map generated rule names to semantic CSS variables. User color overrides are set on `document.documentElement`.
- `ModalDialog` wraps native `<dialog>` with close/cancel/backdrop handling, mobile bottom-sheet layout, exit transitions, and reduced-motion behavior.
- `glide-surface` disables browser touch actions for rails; text surfaces preserve mobile tapping/scrolling behavior.
- Motion utilities include `prefers-reduced-motion` overrides. The app also exposes a separate Tajweed motion-effects setting.
- Reflection cards use Canvas 2D at 1080×1920 (story) or 1080×1350 (post), then Web Share with files where supported, or PNG download plus link copy.

## 11. Source map

### Components

| File | Responsibility |
| --- | --- |
| `ArabicWord.tsx` | Script selection, generated spans, zone highlighting, cursive-safe letter cues |
| `GlideCalibrationModal.tsx` | Four-word Bismillah pace calibration UI |
| `GlossaryDialog.tsx` | Roman/Urdu word details, variants, save, share |
| `Header.tsx` | Frosted sticky navigation, home section links, mode tabs, settings, reader auto-hide on scroll |
| `HomeView.tsx` | Progress, resume, filters, search, Surah cards, Word Bank |
| `HomeGlidePreview.tsx` | Interactive ayah, continuous glide rail, ghost walkthrough, live meanings, and Tajweed cues |
| `InlineGlossaryText.tsx` | Glossary regex tokenization into buttons and text |
| `ModalDialog.tsx` | Shared native-dialog lifecycle and transitions |
| `ReadModeView.tsx` | Thematic reader, translations, audio, sharing, completion |
| `SettingsDialog.tsx` | Appearance, reciter, offline pack, backup, reset controls |
| `ShareCardDialog.tsx` | Card format/theme, preview, share/download/copy |
| `TajweedGlideView.tsx` | Reciter/pace setup, Arabic line measurement, rails, review UI |
| `WordClusterDrill.tsx` | Single-word letter-zone pacer and gesture scoring |
| `WordInspectorDialog.tsx` | Word meanings, audio, rules, drill, sharing |

### Hooks

| File | Responsibility |
| --- | --- |
| `useAudioLetterGuide.ts` | Convert audio frames to Read-mode zone and beat state |
| `useProgress.ts` | Progress state, streaks, persistence, merge, backup import |
| `useQuranAudio.ts` | Shared audio element, range playback, frame pub/sub |
| `useReciterAudioData.ts` | Fetch and merge Quran Foundation reciter timings |
| `useSettings.ts` | Settings defaults, normalization, persistence, setters |
| `useTajweedGlide.ts` | Calibration, gestures, pacer, live state, practice scoring |
| `useTranslationPack.ts` | Lazy translation fetch, caching, in-flight deduplication |

### Utilities and static data

| File | Responsibility |
| --- | --- |
| `utils/haptics.ts` | Browser vibration patterns with support guards |
| `utils/localDb.ts` | IndexedDB key/value helpers, anonymous ID, backup serialization |
| `utils/offlineCache.ts` | SW registration, font precache, Featured Pack controls |
| `utils/reflectionCard.ts` | Canvas layout, PNG rendering, native/fallback sharing |
| `utils/router.ts` | Route types, parse/build, History API, document metadata |
| `utils/tajweedTiming.ts` | Arabic clusters, rule profiles, zones, timing formulas |
| `utils/tajweedFeedback.ts` | Plain-language rushed/overheld coaching cues |
| `data/featuredPortions.ts` | Curated reader Roman Urdu themes |
| `data/reciters.ts` | Reciter IDs, QDC IDs, pace/calibration metadata |
| `data/romanGlossary.ts` | Glossary entries, regex, Urdu word-form mappings |
| `data/tajweedRules.ts` | Rule explanations, colors, presets, CSS-variable mapping |
| `types/quran.ts` | Quran, settings, progress, and Tajweed result contracts |

## 12. Extension points

- **New Surah content or translations:** change sources/generator, regenerate and validate JSON, then update request/cache versions. See [DATA_PIPELINE.md](DATA_PIPELINE.md).
- **New editorial theme:** add a `surahId:rukuNo` entry to `FEATURED_PORTIONS`. Mark the Surah featured in the generator only when it should also join Home Featured and the offline Featured Pack.
- **New glossary term:** add one `ROMAN_GLOSSARY` entry and matching `PATTERN_URDU` forms; matching and Word Bank behavior then reuse existing UI.
- **New reciter:** add `ReciterInfo`, verify QDC segment indices align with generated word indices, and test failure fallback and calibration.
- **New Tajweed rule:** update the complete chain described in [TAJWEED_ENGINE.md](TAJWEED_ENGINE.md#10-adding-or-changing-a-rule).
- **New persisted field:** extend the relevant type, defaults, normalization, backup compatibility, and documentation without dropping old stored data.
