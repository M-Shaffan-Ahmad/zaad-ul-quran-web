# Finger-Glide Tajweed engine

This guide explains the timing, Arabic letter zones, gestures, calibration, scoring, and audio guidance used by Tajweed mode and the single-word drill.

## 1. What the engine measures

The engine is a **gesture-and-time coach**. It uses Pointer Events, element geometry, `performance.now()`, generated Tajweed metadata, and reciter timing data. It does not request microphone access, perform speech recognition, or judge makhrāj/pronunciation from sound.

A “clean” result means the user moved through the expected words/zones in the expected direction and satisfied configured timing/bounce checks. It is not an acoustic certification of recitation.

Primary files:

| File | Role |
| --- | --- |
| `src/utils/tajweedTiming.ts` | Shared rule profiles, phonetic units, expected timings, Arabic clusters, zones, calibration formula |
| `src/hooks/useTajweedGlide.ts` | Full-ayah gesture state machine, pacer, Qari guide, live snapshots, scoring |
| `src/components/TajweedGlideView.tsx` | Reciter/pace controls, visual line measurement, rails, coaching and mistake UI |
| `src/components/WordClusterDrill.tsx` | Single-word zone-by-zone drill using the same timing utilities |
| `src/hooks/useQuranAudio.ts` | MP3 playback and audio-frame publication |
| `src/hooks/useAudioLetterGuide.ts` | Read-mode audio-to-zone/beat conversion |
| `src/components/ArabicWord.tsx` | Plain/segment/zone rendering and active letter cues |
| `src/components/HomeGlidePreview.tsx` | Landing-page Ash-Sharh 94:5 word/zone explorer using shared timing and rendering |
| `src/utils/haptics.ts` | Optional vibration feedback |
| `src/data/reciters.ts` | Reciter speed and Bismillah calibration metadata |
| `src/data/tajweedRules.ts` | Human-readable rule explanations and color metadata |

## 2. End-to-end pipeline

```text
Generated WordData (text, spans, rules, default timestamps)
                         │
                         ▼
          getWordTajweedProfile(word, previousWord)
                         │
          computePhoneticUnits + reciter speed + pace
                         │
                         ▼
             getExpectedWordTiming(...)
                         │
                         ▼
       buildWordZones(..., script, expectedMs, nextWord)
                         │
                         ▼
 WordTimingEntry { profile, expected/min/max, zones[] }
                         │
          ┌──────────────┼───────────────┐
          ▼              ▼               ▼
    Manual glide    Silent pacer     Qari audio guide
          │              │               │
          └──────────────┼───────────────┘
                         ▼
          LiveProgressSnapshot / ActiveWordMeta
                         │
                         ▼
       TajweedWordResult and AyahPracticeState
                         │
                         ▼
        UI review + latest counts in persisted progress
```

`buildAyahTimings` precomputes entries for every word whenever Surah, ayahs, reciter, pace, or script changes. Word identity is `surahId:ayahNumber:wordIndex`; zones have stable `zoneIndex` and `zoneKey` values.

## 3. Phonetic units and expected time

`computePhoneticUnits` counts non-silent Arabic base letters and adds rule weights:

| Rule | Extra units |
| --- | ---: |
| Madd Lazim (`madda_necessary`) | 5.0 |
| Madd Muttasil/Munfasil | 3.5 |
| Madd Aarid/Jaaiz (`madda_permissible`) | 2.5 |
| Madd Asli (`madda_normal`) | 1.0 |
| Ghunnah, Idgham Ghunnah, Ikhfa/Ikhafa, Iqlab, Idgham/Ikhafa Shafawi | 1.8 |
| Qalqalah (`qalaqah`) | 0.4 |
| Silent rules | Excluded letters, no extra units |

Minimum units are 1. The result is rounded to two decimals.

`getExpectedWordTiming` then calculates:

```text
phoneticMs = phoneticUnits × 155 × reciter.relativeSpeed
rawQariMs  = word.a1 - word.a0 (when positive)
maxFactor  = 2.6 for long Madd, otherwise 1.9

baseMs = rawQariMs >= 120
  ? clamp(rawQariMs, phoneticMs × 0.48, phoneticMs × maxFactor)
  : phoneticMs

safePace   = clamp(paceMultiplier || 1.0, 0.55, 1.50)
expectedMs = max(180, round(baseMs / safePace))
minPassMs  = round(expectedMs × profile.minRatio)

maxPassMs = long Madd
  ? max(round(expectedMs × 1.85), expectedMs + 700)
  : max(round(expectedMs × 1.75), expectedMs + 550)
```

This blends actual default/resolved-reciter word duration with a phonetic estimate, preventing extreme recordings from producing unreasonable bounds. Alternate-reciter missing word segments are interpolated before this calculation; see `useReciterAudioData`.

## 4. Word-level rule profile

`getWordTajweedProfile` chooses the main coaching cue by priority. Display-only Takhfeem and non-timed Idgham rules do not independently create a hold profile.

| Priority | Rule group | Cue | Target | Word `minRatio` |
| ---: | --- | --- | ---: | ---: |
| 1 | Madd Lazim | `madd_long` | 6 | 0.66 |
| 2 | Madd Muttasil/Munfasil | `madd_long` | 4 | 0.60 |
| 3 | Madd Aarid/Jaaiz | `madd_long` | 4 | 0.42 |
| 4 | Iqlab | `iqlab` | 2 | 0.56 |
| 5 | Ghunnah / Ikhfa group | `ghunnah` | 2 | 0.56 |
| 6 | Qalqalah | `qalqalah` | 1 bounce | 0 |
| 7 | Madd Asli | `madd` | 2 | 0.46 |

If adjacent words share only a cross-word Idgham/Ikhfa/Iqlab rule, the second is marked `isJunctionContinuation`. Its hold can receive grace after a clean previous word, avoiding a double penalty for one junction.

Zone construction can additionally detect Madd Lazim, Madd Asli, or Izhar Halqi from Arabic text. `buildAyahTimings` merges those detections into the profile so runtime judgments and display agree.

## 5. Letter and rule zones

`buildWordZones` converts generated script segments into ordered `WordSegmentZone` objects.

- Silent and timed Tajweed segments remain distinct zones.
- Ordinary text is split into Arabic base-letter clusters, keeping diacritics/format marks attached.
- Laam-Alif remains one cluster.
- ZWJ bridges are reattached between connecting clusters so inline highlighting does not break cursive shaping.
- IndoPak uses `si` with `s` fallback; Uthmani uses `s`.
- Each zone receives visual start/end fractions and expected/min/max durations.

### Runtime recovery heuristics

The builder includes targeted fallbacks for incomplete source markup:

1. Locate Qalqalah when `word.r` contains it but IndoPak spans do not.
2. Detect Izhar Halqi from Noon Sakin/Tanween followed by a throat letter, including across word boundaries.
3. Recover normal Madd when rule metadata exists without a corresponding IndoPak span.
4. Detect Madd Lazim from maddah/Alif forms followed by shaddah or sukoon.
5. Detect natural Alif/Waw/Yaa and dagger-Alif Madd while avoiding blocking Hamza/shaddah/sukoon and Hamzat-ul-Wasl cases.

These are heuristic display/timing aids. Source corrections belong in the generator or source databases so results remain reproducible.

### Zone metadata

| Rule | Extra timing weight | Target | Zone `minRatio` | Zone `maxRatio` | Special behavior |
| --- | ---: | ---: | ---: | ---: | --- |
| Madd Lazim | 5.0 | 6 | 0.60 | 1.65 | Long hold |
| Madd Muttasil/Munfasil | 3.5 | 4 | 0.54 | 1.60 | Long hold |
| Madd Aarid/Jaaiz | 2.5 | 4 (display 2–6) | 0.38 | 2.05 | Flexible hold |
| Iqlab | 1.8 | 2 | 0.50 | 1.75 | Lip-close/Meem cue |
| Ghunnah/Idgham Ghunnah/Shafawi | 1.8 | 2 | 0.50 | 1.75 | Nasal hold |
| Ikhfa/Ikhafa/Shafawi | 1.8 | 2 | 0.50 | 1.75 | Soft nasal hold |
| Qalqalah | 0.4 | 1 | 0 | 1.80 | Requires vertical bounce |
| Izhar Halqi | 0 | 0 | 0 | 1.45 | No-hold; penalize overholding |
| Madd Asli | 1.0 | 2 | 0.42 | 1.65 | Natural stretch |
| Takhfeem | 0 | 0 | 0 | 2.20 | Visual/heavy cue, not a timed hold |
| Silent rules | 0 | 0 | 0 | 0 | Zero timing weight |
| Ordinary text | 0 | 0 | 0 | 2.20 | Natural movement, overhold guard |

Zone maximums are calculated separately from whole-word maximums:

- Izhar: at least `expected × maxRatio` or 440 ms.
- Qalqalah: at least ratio maximum or 680 ms.
- Madd Lazim: ratio maximum or expected + 600 ms.
- Madd Muttasil/Munfasil: ratio maximum or expected + 450 ms.
- Madd Aarid: ratio maximum or expected + 700 ms.
- Madd Asli: ratio maximum or 680 ms.
- Other Tajweed zones: ratio maximum or 750 ms.
- Ordinary zones: ratio maximum or 650 ms.

Expected zone time distributes the word's expected time by base letters plus extra rule weight. Visual fractions use a separate weight so silent letters remain visible without adding hold time. Timed non-silent zones have minimum expected durations of 140 ms for hold rules and 80 ms otherwise.

## 6. Gesture recognition

### Dedicated rails

Each rendered Arabic line has a corresponding right-to-left tactile rail. `TajweedGlideView` measures an invisible layout copy and maps rail cells to actual word positions where possible; the fallback distributes segments by expected word timing. Rail width matches the measured Arabic words, excluding the ayah rosette so single-word lines do not reserve empty space beneath it, with the card width as the maximum. Full and Compact in Options change only the rail height. Rails show neutral word segments plus colored hold dots or isolated LTR count cues rather than duplicate Arabic labels. Active Arabic words use a soft whole-word highlight; the letter-zone cursor stays in the rail. Arabic words do not have a separate centered rule dash—the colored letters and aligned rail carry those cues, with Madd Asli letters shown in muted emerald.

`useTajweedGlide`:

- Captures the active pointer.
- Resolves the nearest rail word from X coordinates.
- Enables sub-word zones when the word has multiple zones and is at least 28 CSS px wide.
- Converts X position to an RTL zone fraction.
- Advances only to later zone/word indices; backward slips do not move the session backward.
- Finalizes the previous word when entering a new one.
- Measures vertical travel for Qalqalah without allowing it to alter horizontal word navigation.

### Direct-on-text glide

Desktop/direct text handling distinguishes tap, vertical scroll, backward swipe, and intentional RTL glide. Movement must exceed 10 px to lock; horizontal RTL intent must dominate vertical motion. Wrapped-line diagonal brushes and backward word jumps are rejected.

Touch/mobile text is primarily tap-to-inspect plus rail glide so normal scrolling remains available. A short tap under 10 px and 260 ms opens the word inspector. Accidental taps/backward gestures are silently cancelled using the session thresholds in `shouldCancelSessionOnEnd`.

### Landing-page preview

`HomeGlidePreview` loads Ash-Sharh 94:5 from the bundled Surah JSON and uses `buildAyahTimings`, `ArabicWord`, and the shared rule metadata in the reader's selected script. Mouse hover, pointer/touch drag, and keyboard focus update the active word meaning, synchronized Roman Urdu or Saheeh International English segment selected by the preview's RU/EN switch, zone highlight, and preview coaching cue. Dragging preserves forward RTL word/zone movement; vertical touch scrolling remains available. A continuous rail thumb is measured with `ResizeObserver` and `document.fonts.ready`, avoiding Arabic text-decoration. A one-shot ghost-touch walkthrough uses requestAnimationFrame and direct style updates to interpolate through each shared zone's RTL start/end fractions, with `expectedMs` weighting scaled to per-word movement and dwell timing (1250/420/600/1150 ms). Right-to-left sequential beat dots and hold-duration elongation fills mark Ghunnah and stopping Madd 'Iwad. It yields immediately to user input and is omitted for reduced motion, which shows completed hold cues without animation. The preview does not score practice, persist Tajweed progress, play audio, or replace the full coach.

### Qalqalah bounce

Vertical travel thresholds are:

- 11 px for mouse/general rail and word drill.
- 8 px for touch rail input.

A Qalqalah zone requires this bounce and must not exceed its maximum dwell. A flat hold alone does not pass.

### Haptics and live feedback

When enabled and supported, vibration patterns distinguish word ticks, zone entry, hold completion, Madd beats, Qalqalah entry/bounce, overholding, flagged words, and calibration.

`useTajweedGlide` publishes live snapshots through a ref-based subscriber set. `GlideLivePill` and rail fills update high-frequency visuals without rerendering every ayah on each animation frame. React state changes are reserved for meaningful word/zone/result transitions. Mistake review panels stay hidden during an active pointer glide and reappear after release, keeping the fixed dark-emerald glass HUD clear of review content and visually distinct from adjacent ayah cards.

## 7. Practice results

On word finalization, each non-silent zone is evaluated:

- Timed hold shorter than `minPassMs` → `rushed`.
- Hold or ordinary zone longer than its maximum → `overheld`.
- Qalqalah without the required bounce → `qalqalah_bounce`.
- Izhar beyond its no-hold maximum → `izhar_overheld` issue, surfaced as `overheld` status.
- Otherwise the zone is clean.

Whole-word over-elongation is checked as well. If multiple issues exist, displayed status priority is Qalqalah bounce, then overheld, then rushed.

`AyahPracticeState` stores the latest result per word, flagged words, visited/clean counts, and Tajweed-specific clean/total counts. Re-practicing a word replaces its previous result. Every finalized word reports the ayah's latest clean/total counts through `onAyahPracticed`; `useProgress` persists that snapshot under `surahId:ayahNumber` and updates the streak.

The Reset button clears the current in-memory ayah practice view. The next practice snapshot updates persisted counts again. Fully clean ayahs are also added to a separate localStorage list used for the compact-height rail suggestion.

Review chips and drill summaries use plain-language timing cues and approximate count differences rather than raw milliseconds. Isolated Arabic tokens have their own RTL direction and inline padding to keep diacritics clear of adjacent English text.

Flagged-word actions:

- Tap the flagged Arabic word or review chip to play its exact timestamp range and focus the issue.
- Open Drill for meanings, rules, and the isolated `WordClusterDrill`.

## 8. Calibration and pace

Calibration presents the four words of Bismillah in the selected script. The user must:

1. Start on word 1 (`بِسْمِ`).
2. Visit all four words in right-to-left order.
3. Complete in at least 900 ms; faster gestures are rejected as unnatural.

The formula in `computeCalibrationMultiplier` is:

```text
paceMultiplier = clamp(reciter.bismillahMs / elapsedMs, 0.55, 1.50)
```

It is rounded to two decimals. Reciter `bismillahMs` values live in `src/data/reciters.ts`.

A larger multiplier means a faster target pace: expected word time is divided by it, and the shared audio element plays at that rate. Manual presets are 0.75, 1.0, and 1.25. Changing reciter resets multiplier to 1.0 and clears calibrated status.

Calibration can be skipped; this stores `calibrationDismissed`. Closing via the normal close action and skipping follow the settings/modal callbacks in `TajweedGlideView`, so test both when changing this flow.

## 9. Three guidance modes and word drill

### Manual Glide (`mode: 'glide'`)

Pointer position determines active word/zone; elapsed dwell determines beats, hold completion, and mistakes.

### Silent Pacer (`mode: 'pacer'`)

A requestAnimationFrame timeline walks through expected word/zone durations without audio. The user can shadow it on the rail. Starting the pacer stops shared audio; starting Qari playback stops the pacer.

### Qari Guide (`mode: 'qari'`)

`useQuranAudio` publishes actual `audio.currentTime`, active word boundaries, and playback rate. Zone positions within a word are estimated from expected zone proportions because the MP3 data does not include per-letter timestamps. Highlighting is synchronized to real word timing, while sub-letter timing remains proportional.

`useAudioLetterGuide` applies the same idea in Read mode and derives beat indicators and zone durations for visual effects.

### WordClusterDrill

Opening a word inspector creates an isolated proportional zone rail. It reuses `getExpectedWordTiming` and `buildWordZones` in `drill` mode, with its own pointer/pacer state and per-zone result summary. It does not use microphone input and does not replace full-ayah progress until the full glide coach records a result.

## 10. Adding or changing a rule

A rule can cross generation, timing, rendering, and explanation layers. Review all applicable items:

1. **Source/generator:** normalize the rule and assign source weight/cue in `scripts/build_quran_data.py`; ensure it appears in `r` and the correct `s`/`si` spans.
2. **Shared types:** extend `TajweedCue` or `TajweedColorKey` only if existing unions cannot represent it.
3. **Phonetics:** update `computePhoneticUnits` in `src/utils/tajweedTiming.ts`.
4. **Word profile:** update priority, target count, `minRatio`, cue, color, and hint in `getWordTajweedProfile`.
5. **Zone behavior:** update `getRuleZoneMeta`, `computeZoneMaxPassMs`, and any Arabic detection needed in `buildWordZones`.
6. **Cross-word handling:** update `CROSS_WORD_JUNCTION_RULES` or silent/non-timed sets when appropriate.
7. **Motion:** update `getTajweedMotionKind` and corresponding CSS if visual pronunciation cues change.
8. **Explanations:** add labels, Arabic name, counts, Roman Urdu guidance, and gesture hints in `src/data/tajweedRules.ts`.
9. **Colors:** add/align CSS variables and `.tj-*` selectors in `src/index.css`; add settings controls/presets when user customization is required.
10. **Data and docs:** regenerate if generated output changes, validate both scripts, update request/cache versions, and update this guide plus `AGENTS.md` invariants if necessary.

Verify with words containing the rule alone, multiple rules, at a word boundary, beside silent letters, and in both scripts. Exercise rushed, clean, overheld, backward-slip, tap, wrapped-line, and touch gestures.

## 11. Performance and correctness checklist

- Keep rule/timing calculations in shared utilities rather than divergent copies in the full coach and drill.
- Preserve ZWJ and Laam-Alif handling when splitting or rendering Arabic.
- Recompute timings and layouts after reciter, pace, script, font scale, Surah, or portion changes.
- Stop animation-frame loops and audio when their owning view/target changes or unmounts.
- Avoid state updates on every animation frame for large lists; use subscriptions and direct style updates as the existing code does.
- Test real Pointer Events on desktop and a touch device; mouse-only testing does not cover mobile scroll/tap behavior.
- Test reduced motion, haptics disabled, unsupported vibration, missing audio, alternate-reciter API failure, and missing word timing fallback.
- Remember that per-letter Qari highlighting is an allocation within word timestamps, not measured letter-level audio alignment.
