# Fehm (فہم) — Zaad ul Quran Web

A mobile-first Quran reading, understanding, and silent Tajweed learning web app built for **BuildGood (Ramadan)** so Gen Z South Asian Muslims can **read, understand, and practice Tajweed** effortlessly.

## Features Implemented

1. **Dual Digital Khatt Scripts (IndoPak & Uthmani):**
   - Lightweight **Digital Khatt** OpenType fonts (`DigitalKhattIndoPak.otf` and `DigitalKhattQuranicV1.otf`, ~928 KB total) with normalized, ZWJ-bridged Tajweed spans across all **114 Surahs (6,236 ayahs)**.
   - One-tap **IndoPak / Uthmani** switcher in Reader mode and Settings, plus customizable per-rule Tajweed colors and presets.
2. **Roman Urdu + Lazy-Loaded Sahih International & Urdu Packs:**
   - Clean Roman Urdu translation (`ur_TarjumaBhatwi_roman`) by default, or switch to **English (Sahih International)** as primary.
   - Secondary translations are split into tiny on-demand per-Surah packs (`public/data/trans/en/<id>.json` and `public/data/trans/ur/<id>.json`) to minimize cloud bandwidth, with a per-ayah **`EN` / `Roman`** toggle and an optional **Show Both** mode.
3. **Thematic Portions & Editorial Word Glossary:**
   - All **43 Featured Surahs** (*Al-Fatiha, Al-Kahf, Ya-Sin, Ar-Rahman, Al-Waqi'ah, Al-Mulk*, and all of *Juz Amma 78–114*) include curated Gen-Z Roman Urdu thematic titles and flow takeaways.
   - Tapping difficult Roman Urdu words opens a mobile bottom-sheet card showing the **exact Nastaliq Urdu script spelling** (`260` mapped word forms), plain Roman Urdu explanation, Word Family chips, and 1-tap bookmarking into **My Saved Word Bank**.
   - Tapping any Arabic word opens word-by-word Roman Urdu/English meanings, Tajweed rules, and **Sheikh Mahmoud Khalil Al-Husary (Muallim)** word audio.
4. **Silent Finger-Glide Tajweed Coach & Progress Tracker:**
   - Calibrates to your natural silent reading pace on *Bismillah*, tracks thumb/cursor glide speed across Arabic words, checks Madd/Ghunnah dwell duration and Iqlab dip/circle gestures, flags rushed words softly, and plays exact word audio from Sheikh Al-Husary (Muallim).
   - Tracks completed portions, Surahs, Tajweed-practiced ayahs, saved words, and daily streaks locally in `localStorage`.

---

## Local Development

```bash
npm install
npm run dev
```

Rebuild `public/data/` from `mushaf2_0/assets`:

```bash
npm run data:build
```

Verify types and production bundle:

```bash
npm run typecheck
npm run build
```

---

## Hosting on Replit

1. Go to **replit.com** → **Create App** → **Import from GitHub** and select `M-Shaffan-Ahmad/zaad-ul-quran-web`.
2. `.replit` is already configured for Node 22 + static deployment (`npm run build` -> `dist/`).
3. Click **Run** to preview, then **Deploy** to publish your live `.replit.app` URL.

---

## Portable JSON Schema (for `mushaf2_0` Flutter Integration)

- `public/data/surahs.json`: array of `SurahMeta` objects (`id`, `nameSimple`, `nameArabic`, `translationName`, `revelationPlace`, `versesCount`, `bismillahPre`, `portionsCount`, `featured`).
- `public/data/surahs/<id>.json`:
  - `portions`: `[{ rukuNo, startAyah, endAyah, summaryEn, summaryUr }]`
  - `ayahs`: `[{ n, ro, a0, a1, w }]`
  - `w` (words): `[{ i, t, s, ti, si, r, w, g, ro, en, a0, a1 }]` where `s`/`si` are normalized, ZWJ-bridged Uthmani/IndoPak `[text, ruleClass?]` segments, `w` is the `mushaf2_0` letter + Tajweed weight, `g` is the primary cue (`iqlab | madd_long | ghunnah | qalqalah | madd | null`), and `a0`/`a1` are Sheikh Al-Husary (Muallim) millisecond timestamps.
- `public/data/trans/en/<id>.json` & `public/data/trans/ur/<id>.json`: lazy-loaded `{ "<ayahNumber>": "<translation>" }` maps.
