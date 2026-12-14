# Development guide

Use this guide for setup, everyday changes, verification, deployment, and troubleshooting. Architecture and data details live in [ARCHITECTURE.md](ARCHITECTURE.md), [DATA_PIPELINE.md](DATA_PIPELINE.md), and [TAJWEED_ENGINE.md](TAJWEED_ENGINE.md).

## 1. Prerequisites

- **Node.js 20 or newer recommended.** `.replit` selects Node 20; the repository has no `engines` constraint.
- **npm**, using the checked-in `package-lock.json`.
- **Python 3.12** only for Quran data scripts (matching `.replit`); the generator itself uses standard-library modules.
- A modern browser with ES2022, CSS `light-dark()`, native dialog, Pointer Events, and Cache Storage support for full behavior.

No `.env`, API key, account, backend, or database server is required for frontend development.

## 2. Install and run

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`.

Vite is configured with `host: '0.0.0.0'` and `allowedHosts: true`. To test on a phone, use the computer's LAN URL with port 5173 while both devices are on the same network and the firewall permits it.

Use `npm install` instead of `npm ci` only when intentionally changing dependencies or the lockfile. Existing runtime dependencies are React, React DOM, and Lucide React; build tooling is Vite, TypeScript, Tailwind CSS 4, and their plugins/types.

## 3. Available commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite development server at `0.0.0.0:5173` |
| `npm run typecheck` | Run strict TypeScript with no emit |
| `npm run build` | Run `tsc -b && vite build`; emit static production site to `dist/` |
| `npm run preview` | Serve the production build at `0.0.0.0:4173` |
| `npm run data:build` | Regenerate Quran JSON from external `mushaf2_0` assets |

There is no `test`, `lint`, or formatting script in `package.json`. TypeScript settings include strict mode, unused-local/parameter errors, ES2022, DOM libraries, bundler module resolution, and `src/`-only inclusion.

`npm run build` may update the ignored `tsconfig.tsbuildinfo` incremental build metadata and always regenerates ignored `dist/` output.

## 4. Choose the right workflow

### UI or application logic

1. Locate ownership in [the architecture source map](ARCHITECTURE.md#11-source-map).
2. Match existing component, hook, type-only import, callback, and Tailwind patterns.
3. Reuse `ArabicWord`, `ModalDialog`, router, timing, storage, haptic, and sharing utilities rather than creating parallel behavior.
4. Run typecheck/build and the relevant manual flows below.
5. Update the corresponding documentation when behavior or contracts change.

### Quran corpus

Do not regenerate for ordinary frontend setup. When regeneration is required:

1. Read [DATA_PIPELINE.md](DATA_PIPELINE.md).
2. Configure the external source-assets path and verify every required database.
3. Preserve existing work, then run `npm run data:build` intentionally.
4. Inspect the large generated diff and run the structural validation in that guide.
5. Check Arabic text/Tajweed shaping in both scripts and audio timing.
6. Update `DATA_VERSION` and service-worker precache version for released incompatible content.
7. Build and test a service-worker upgrade with existing caches.

### Editorial content

- Featured portion title/takeaway: `src/data/featuredPortions.ts`, keyed by `surahId:rukuNo`.
- Roman glossary term/form: `src/data/romanGlossary.ts`; update both `ROMAN_GLOSSARY` and `PATTERN_URDU`.
- Rule explanation/colors: `src/data/tajweedRules.ts` and `src/index.css`.
- Reciter metadata: `src/data/reciters.ts`; verify API timings and calibration manually.

These TypeScript files do not require `npm run data:build` unless the underlying generated metadata also changes.

### Tajweed behavior

Read [TAJWEED_ENGINE.md](TAJWEED_ENGINE.md) first. Keep word timing and zone construction in `src/utils/tajweedTiming.ts`, use shared audio frames, and preserve real-time pub/sub behavior. Test actual pointer gestures, not only rendering or TypeScript compilation.

## 5. Manual verification

Run the flows affected by your change. For a broad release, run all of them in light/dark mode and at mobile/desktop widths.

### Home and navigation

- Load `/`; confirm all Surah metadata appears without console/network errors.
- Search by number (`36`), English name (`Mulk`), meaning, and Arabic name.
- Switch Featured, All, Juz Amma, and Completed filters; check the sliding indicator and capped card entrances with reduced motion both off and on.
- Press `/` outside a form field to focus Surah search.
- Load the landing-page Ash-Sharh preview and confirm فَإِنَّ initially shows Ghunnah with two right-to-left sequential beat dots and a 1250 ms elongation fill. Confirm the ghost touch moves continuously through each letter zone in RTL order and visits every word once with dwell times of 1250/420/600/1150 ms and per-word glide speeds, shows two-count Madd 'Iwad on يُسْرًا, and settles back on فَإِنَّ. The rail thumb and selected translation segment must stay synchronized. Toggle RU/EN and confirm the line switches between the Roman Urdu ayah and Saheeh International's `For indeed, with hardship [will be] ease.` without changing the active word; pointer/touch/focus input permanently cancels the walkthrough. Verify reduced motion omits the ghost and shows completed hold cues without animation. Glide with mouse and touch in both Arabic scripts; verify مَعَ shows `Ke saath · With` while الْعُسْرِ shows `Har mushkil · Every hardship`. Open full practice, complete a portion, and confirm the preview remains available and the reading-journey summary appears with pluralized `day/days in a row` copy and an explanation of streak-building activities. When the reading summary is eligible for a backup reminder, confirm the small Back up progress link opens Settings without a separate home banner.
- At desktop widths, confirm the navbar, hero, reading summary, and Surah library align within the 1180 px container and the hero gradient fades across the full viewport without a vertical seam. At 393×852 and 375×852, confirm both hero CTAs and the dark preview header stay on one row, the full preview fits above the fold, and Ar-Rahman's metadata stays on one line. Recheck 320/375 px layouts for horizontal overflow.
- Use the home navbar's Surahs and Silent Glide links to scroll to those sections, then open and close Word Bank from the navbar.
- Open a Surah, change portion and mode, then use browser Back and Forward.
- Reload a deep link such as `/surah/67-al-mulk/ayah-5` and `/surah/18-al-kahf/part-2/glide`; confirm the correct portion/ayah/mode.
- Confirm the URL slug/title/canonical metadata update and Next Surah navigation works.

### Reader and translations

- Switch IndoPak/Uthmani and Compact/Balanced/Large font sizes; inspect Arabic joins, diacritics, waqf marks, and Tajweed colors.
- Switch Roman Urdu/English primary translation; expand per-ayah alternate translation; enable Show Both and Urdu Script.
- Confirm the first English/Urdu request loads only the required Surah pack and repeated toggles reuse it.
- Reach a portion's last ayah and confirm portion/Surah progress and streak behavior.
- Reload and use Continue to restore the last-read ayah.
- At 393/375/320 px, confirm all six ayah actions remain on one row, including Bookmark and Share; below 360 px, Tafsir keeps its icon and hides its text label.

### Words and sharing

- Tap Arabic words; verify Roman/English meanings, rule explanations, and exact word audio.
- Run the letter-cluster drill with rushed, clean, overheld, and Qalqalah gestures.
- Tap highlighted Roman Urdu glossary words; switch word-family variants, save/remove words, and open Word Bank.
- Create ayah and word cards in 9:16 and 4:5, both themes; check Arabic/Nastaliq rendering, PNG download, copy link, and native share where available.

### Audio and reciters

- Play/stop a word, an ayah, and a complete portion; verify highlighting and Auto-next.
- Change reciter and confirm playback stops, calibration resets, and alternate timings load.
- Test at least one alternate reciter with valid network access and inspect word alignment.
- Simulate failed audio/API requests and confirm the default Surah remains usable with visible feedback.

### Tajweed gestures

- Complete Bismillah calibration in order; also test starting on the wrong word and a sub-900-ms swipe.
- Try 0.75×, 1×, 1.25×, and recalibration; verify target timing and audio rate change.
- Glide on full and compact-height line-matched rails across short, one-line, and wrapped-line ayahs; open Options to check Spotlight, Rail Size, Calibrate Pace, and the Tajweed legend.
- Test forward RTL movement, backward slips, taps, vertical scrolling, pointer cancellation, and Qalqalah vertical bounce.
- Verify Madd/Ghunnah holds, Izhar no-hold feedback, rushed/overheld review chips, replay, Drill, and Reset. Confirm review panels stay hidden during a pointer glide, then return with human coaching cues and collision-free Arabic tokens after release. Check that the dark-emerald floating HUD remains legible over adjacent cards and that green steady badges appear only when every relevant spot is clean. Confirm Madd Asli letters are emerald in both scripts and no centered rule dash appears beneath Arabic words.
- Test Pacer, Qari Guide, Spotlight, motion disabled, haptics disabled, and reduced-motion OS preference.
- On mobile, complete a Madd Asli hold and confirm `Hold complete · glide ←` fits in the HUD. When the compact `1 to polish` badge appears, Pacer/Qari must stay on the ayah header row and the Arabic/rail must not shift vertically.
- Repeat representative cases with mouse and a real touch device.

### Persistence, backup, and reset

- Change settings and progress, reload, and verify both restore.
- From Settings, download a backup file, change progress, restore the file, and verify record merging and newest last-read behavior.
- Import malformed JSON and a JSON object without progress/settings; verify a visible error.
- Test with IndexedDB unavailable if the target browser/privacy mode requires it.
- Reset progress and confirm the full `ProgressState` resets, including completions, streak, last-read, Tajweed snapshots, and saved words.

### Production PWA and offline

Service workers do not register in `npm run dev`.

```bash
npm run build
npm run preview
```

On `http://localhost:4173` (or HTTPS):

1. Open the production site once and confirm `/sw.js` registers and activates.
2. Reload online so runtime assets/data populate caches.
3. Install/inspect the manifest if testing installability.
4. Download Featured Pack in Settings and inspect Cache Storage names and requests.
5. Enable browser offline mode, reload `/` and a featured deep link, and verify shell, fonts, and Surah data actually load.
6. Test a non-featured Surah and translation/audio offline to confirm expected network-dependent behavior.
7. Test an upgrade from the previous service worker with old caches present.

The current cache-name mismatch below makes step 5 especially important; do not infer offline success from the Settings counter alone.

## 6. Deployment

### Replit

`.replit` configures:

- Modules: Node.js 20, Python 3.12, web.
- Run command: `npm run dev`.
- External port 80 mapped to local port 5173.
- Static deployment build: `npm run build`.
- Published directory: `dist/`.

Import the repository, install dependencies if Replit does not do so automatically, run the app, then Deploy using the static deployment configuration.

### Other static hosts

1. Install with `npm ci`.
2. Build with `npm run build`.
3. Publish `dist/`.
4. Rewrite application routes to `/index.html` while serving real files normally.
5. Use HTTPS for production service workers, install prompts, clipboard, and sharing capabilities.
6. Preserve correct MIME types for JavaScript, JSON, OTF, Web Manifest, and `sw.js`.

`public/_redirects` contains `/* /index.html 200` and is copied into `dist/` for hosts that support Netlify-style redirects. Configure an equivalent SPA fallback elsewhere.

No server-side rendering is present. Dynamic title/Open Graph updates happen in the browser, so social crawlers that do not execute JavaScript may see only the static `index.html` metadata.

## 7. Current implementation caveats

These are observations from the current source, useful when planning or verifying changes:

1. **Featured Pack cache names are inconsistent.** `src/utils/offlineCache.ts` reads/writes `zuq-data-v1` and `zuq-shell-v1`; `public/sw.js` reads `zuq-data-v2` and `zuq-shell-v2`. Activation deletes cache names other than its own two. The Settings download/status path and worker fetch path therefore need alignment and a real offline test before the Featured Pack can be considered reliable.
2. **Corpus/cache versions are manual.** `DATA_VERSION = 'v15'` in `src/App.tsx`, the worker's `/data/surahs.json?v15`, and cache names must be reviewed together for content upgrades.
3. **Audio remains network-dependent.** The service worker handles only same-origin requests. Default MP3s and alternate-reciter API/media are cross-origin and are not part of Featured Pack downloads.
4. **Some web fonts are remote.** Digital Khatt Quran fonts are local and precached; Plus Jakarta Sans, Amiri, Noto Nastaliq Urdu, and Amiri Quran use Google Fonts with local fallbacks.
5. **No automated tests or lint are configured.** Typecheck/build do not validate gestures, Arabic shaping, audio alignment, storage migration, or offline behavior.
6. **Tajweed scoring is heuristic gesture scoring.** There is no microphone or speech recognizer, and Qari letter-zone positions are proportional estimates within word timestamps.
7. **`dist/` is generated output.** Make changes in `src/`, `public/`, or `scripts/`, then rebuild.
8. **`font-archives/` is ignored local material.** It is not needed for the app and should not be treated as a runtime dependency.

## 8. Troubleshooting

### Surah index or Surah JSON does not load

- Confirm the app is served through Vite/static hosting, not opened as a `file://` URL.
- Check that `public/data/surahs.json` and `public/data/surahs/{id}.json` exist.
- Inspect the exact `/data/...?v15` request and HTTP status.
- In production, inspect service-worker cache contents and try an intentional worker/cache refresh after preserving any needed offline data.

### Arabic is broken or spans disconnect letters

- Confirm both OTF files load from `/fonts/`.
- Do not strip zero-width joiners or normalize generated Arabic with generic text cleanup.
- Check whether the issue occurs in plain text, generated spans, computed zones, or only Canvas sharing; these are separate rendering paths.
- Test both scripts and wait for `document.fonts.ready` before assessing rail alignment.

### English or Urdu stays empty

- Check the corresponding `/data/trans/{en,ur}/{id}.json?v15` request.
- Confirm the relevant setting/expanded action actually requested the pack.
- Roman Urdu remains the embedded fallback for Roman-primary mode; pack failures are intentionally non-fatal.

### Audio or alternate reciter fails

- Test the MP3 URL directly and inspect browser media/CORS/network errors.
- Check the Quran Foundation API response for `audio_files[0].audio_url` and `verse_timings`.
- Verify API word indices match generated `WordData.i`; missing segments are interpolated, but mismatched numbering can misalign audio.
- A failed alternate-reciter fetch falls back to the default Surah/audio and shows an error; it does not prove the selected reciter is available offline.

### Gestures do not start or page scrolls unexpectedly

- Use the dedicated rail for touch testing; direct-on-text glide is intentionally restricted on touch/mobile.
- Check pointer capture, movement thresholds, RTL direction, and whether the gesture began on the first expected calibration word.
- Preserve `.glide-surface` and `.glide-text-surface` touch-action rules when changing layout.
- Test wrapped lines and font loading; rail positions depend on measured DOM geometry.

### Old content persists after a data update

- Bump the app data version and the service-worker precache query together.
- Review both worker and offline-utility cache names and activation cleanup.
- Reload with an active new worker; test with existing caches rather than only a clean browser profile.

### TypeScript cannot find a file or emits unused errors

- `tsconfig.json` includes only `src`; scripts outside it are not part of frontend typechecking.
- Strict unused-local/parameter checks are enabled. Remove dead imports/state rather than suppressing them broadly.
- `tsc -b` uses ignored incremental metadata; if diagnosing stale incremental behavior, remove only the generated `tsconfig.tsbuildinfo` and rerun the standard build.

## 9. Before finishing a change

- Run `npm run typecheck` and `npm run build` when source or configuration changes.
- Exercise the original user scenario end to end in the deliverable itself.
- Run the affected manual flows above; documentation-only changes still need link/factual review.
- Update `README.md`, the relevant guide, and `AGENTS.md` when behavior, contracts, or workflow changes.
- Run `git status --short`; review only intended files and clean up artifacts created by your checks.
- State plainly which browser/device/network/offline cases were and were not verified.
