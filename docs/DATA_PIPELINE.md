# Quran data pipeline

This guide covers the checked-in Quran corpus, its source databases, the Python generator, TypeScript data contracts, editorial overlays, validation, and cache versioning.

## 1. Generated corpus

The current checked-in `public/data/` output was inspected directly and contains:

| Artifact | Count / size |
| --- | --- |
| Surah metadata entries | 114 |
| Ayahs | 6,236 |
| Spoken word records | 77,433 |
| Ruku-based portions | 558 |
| Featured Surahs | 43 |
| Full Surah JSON files | 114 |
| English translation packs | 114 |
| Urdu script translation packs | 114 |
| Empty Roman Urdu ayah translations | 0 |
| Negative generated word timestamps | 0 |
| Total `public/data/` size | Approximately 25 MB |

The two local Digital Khatt fonts in `public/fonts/` total approximately 932 KB. `font-archives/` is an ignored local collection and is not read by the app or generator.

## 2. Runtime file layout

```text
public/
├─ data/
│  ├─ surahs.json                 # SurahMeta[] index
│  ├─ surahs/
│  │  ├─ 1.json                   # Full SurahData for Surah 1
│  │  └─ ... 114.json
│  └─ trans/
│     ├─ en/{1..114}.json          # ayah number -> Sahih International
│     └─ ur/{1..114}.json          # ayah number -> Urdu script
└─ fonts/
   ├─ DigitalKhattIndoPak.otf
   └─ DigitalKhattQuranicV1.otf
```

Vite copies `public/` into `dist/` at build time. Runtime requests begin with `/data/` and `/fonts/`; do not include `public/` in URLs.

Roman Urdu ayah translations and word-by-word Roman/English meanings are embedded in each full Surah file. English and Urdu script full-ayah translations are separate so they can load on demand.

## 3. Generator prerequisites

The generator is `scripts/build_quran_data.py`, exposed as:

```bash
npm run data:build
```

It uses only the Python standard library. The external source checkout is currently hard-coded at:

```python
SOURCE_ASSETS = Path('/home/shaffan/Ishraaq Labs/Flutter/mushaf2_0/assets')
```

Change that constant to the correct `mushaf2_0/assets` path on another machine. The source assets are not included in this repository.

Required source inputs, relative to `SOURCE_ASSETS`:

| Input | Used for |
| --- | --- |
| `quran-metadata-surah-name.sqlite` | Surah names, revelation place, ayah counts, Bismillah metadata |
| `all mushafs/qpc-hafs-tajweed.db` | QPC Hafs word text and Tajweed rule markup |
| `all mushafs/uthmani1405/digital-khatt-v1-tajweedi.db` | Digital Khatt Uthmani word forms |
| `all mushafs/indopak15_16/digital-khatt-indopak-tajweedi.db` | Digital Khatt IndoPak word forms and native Tajweed markup |
| `WBWTranslation/quran_wbw.db` | Word-by-word Roman Urdu and English meanings |
| `quran-data/ruku_data.db` | Ruku boundaries and English/Urdu summaries |
| `Translations/urdu_trans/ur_TarjumaBhatwi_roman.zip` | Roman Urdu and Urdu script ayah translations |
| `Translations/en_trans/en-sahih-international-with-footnote-tags.db` | Sahih International English |
| `Recitations/surah-recitation-mahmoud-khalil-al-husary-muallim.db.zip` | Ayah and word audio timestamps |
| `all mushafs/DigitalKhattQuranicV1.otf` | Optional copy of the Uthmani font if output is missing |

The generator expects particular table and column names; inspect the SQL statements in `scripts/build_quran_data.py:438-550` before substituting another database version. ZIP inputs are extracted to a temporary directory that is removed afterward.

The existing IndoPak font is preserved. The script only copies the Uthmani font when its destination does not exist.

## 4. What regeneration changes

`npm run data:build` rewrites:

- `public/data/surahs.json`
- Every `public/data/surahs/{id}.json`
- Every `public/data/trans/en/{id}.json`
- Every `public/data/trans/ur/{id}.json`

It may copy `DigitalKhattQuranicV1.otf` if absent. It does not regenerate TypeScript editorial files, the service worker, or `dist/` until a separate frontend build.

Before running:

1. Commit or otherwise preserve intentional source changes.
2. Confirm the source checkout and database versions.
3. Read the diff afterward; this creates a large generated diff.
4. Run structural validation and inspect Arabic rendering in both scripts.
5. Update data/cache versions when clients must invalidate old content.
6. Run `npm run typecheck` and `npm run build`.

## 5. Generation algorithm

### 5.1 Load and normalize sources

The generator loads chapter metadata, audio segments, translations, word meanings, ruku data, QPC words, and both Digital Khatt word maps into memory keyed by Surah/ayah/word.

- Whitespace is normalized in translations and meanings.
- English footnote/HTML tags are removed.
- IndoPak text is stripped of stray bidi/digit artifacts, and combining waqf marks are attached to their base text.
- Missing ruku data falls back to one portion covering the whole Surah.

### 5.2 Parse Tajweed markup into letter clusters

`TajweedCharParser` reads nested `<rule class=...>` tags into per-character rule assignments. `extract_clusters_and_rules` then:

- Removes existing ZWJ entities/characters before rebuilding spans.
- Attaches diacritics and tatweel to the preceding base-letter cluster.
- Normalizes rule aliases: `qalqalah` → `qalaqah`, `tafkheem` → `takhfeem`, `ikhafa` → `ikhfa`.
- Gives selected diacritic rules priority when cluster rules are merged.
- Detects an additional Madd Lazim pattern from maddah followed by shaddah/sukoon.

### 5.3 Align rules onto each script

QPC is the reference for spoken word order and significant rule keys.

- **Uthmani:** start with plain Digital Khatt text and align QPC rules onto normalized Arabic skeletons using `difflib.SequenceMatcher`, overwriting aligned target rules.
- **IndoPak:** preserve native Digital Khatt Tajweed markup, then overlay QPC Madd, Iqlab, and Idgham-with-Ghunnah rules without overwriting existing target rules.
- Missing Digital Khatt entries fall back to QPC/Uthmani forms.
- Untagged heavy letters receive `takhfeem` fallback markup.
- Laam-Alif ligatures are protected from inconsistent rule splitting.

### 5.4 Build cursive-safe display segments

`clusters_to_segments` merges adjacent clusters with the same rule and emits:

```ts
type WordSegment = [string] | [string, string];
```

The optional second tuple item is the Tajweed rule class. Zero-width joiners are inserted at eligible span boundaries so coloring a substring does not break Arabic cursive joining. Non-connecting letters and Laam-Alif receive special handling.

Do not remove ZWJ characters as part of generic whitespace cleanup. Runtime display helpers remove only specific artifacts or presentation-only joiners where appropriate.

### 5.5 Compute word metadata

For each spoken word, the generator emits:

- Plain and segmented text in both scripts.
- Deduplicated significant rules, excluding structural silent rules from `r`.
- A pacing weight: Arabic letter count plus per-rule weights, with a minimum of 1.
- A primary generated gesture cue `g` with priority Iqlab, long Madd, Ghunnah group, Qalqalah, normal Madd.
- Word-by-word Roman Urdu and English.
- Al-Husary (Muallim) start/end timestamps.

The runtime Tajweed engine derives its active profile from `r`, text segments, reciter metadata, and pace; changing `g` alone does not retime the coach. See [TAJWEED_ENGINE.md](TAJWEED_ENGINE.md).

If a word lacks timestamps but its ayah has a valid duration, the generator interpolates missing word boundaries using the pacing weights. Ayah playback starts at the first spoken-word timestamp when that skips a leading teaching pause.

### 5.6 Write compact JSON

JSON uses UTF-8, `ensure_ascii=False`, and compact separators. Surah metadata is shared between the index and full Surah payload. Reviewed Arabic display-name corrections live in `SURAH_NAME_ARABIC_OVERRIDES` (currently Surah 78, `النبأ`, and Surah 82, `الانفطار`) and are applied to both payloads. Reviewed full-ayah Roman corrections live in `AYAH_ROMAN_OVERRIDES`, keyed by `(surah, ayah)`; current entries expand Al-Baqarah 2:1 to `Alif-Laam-Meem.` and cover spelling corrections in Ya-Sin 36:3, 12, 14, 16, 19, and 29. Reviewed word-by-word Roman corrections live in `WBW_ROMAN_OVERRIDES`, keyed by `(surah, ayah, word)`; these include the matching Ya-Sin word forms and separate `مَعَ` (`Ke saath`) from `الْعُسْرِ` (`Tangii / mushkil`) in Ash-Sharh 94:5. Urdu ruku-summary realignment for Surahs 61–114 runs through `repair_ruku_urdu_summaries` and `RUKU_URDU_OVERRIDES` (keyed by `(surah, rukuNo)`), compensating for the shifted/overwritten entries in `ruku_data.db`. Featured status is generated for IDs:

```text
1, 18, 36, 55, 56, 67, and every ID from 78 through 114
```

At completion the script prints Surah/ayah counts, empty translations, Iqlab count, missing Digital Khatt entries, and leading-combining-mark errors.

## 6. TypeScript JSON contracts

The authoritative contracts are in `src/types/quran.ts`. The following is a documentation view; keep it synchronized with that file.

### Surah index

```ts
interface SurahMeta {
  id: number;                    // 1..114
  nameSimple: string;
  nameArabic: string;
  translationName: string;
  revelationPlace: string;
  versesCount: number;
  bismillahPre: boolean;
  portionsCount: number;
  featured: boolean;
}
```

`/data/surahs.json` is `SurahMeta[]` ordered by ID.

### Full Surah

```ts
interface SurahData extends SurahMeta {
  audioUrl: string;              // Default full-Surah MP3
  portions: ThematicPortion[];
  ayahs: AyahData[];
}

interface ThematicPortion {
  rukuNo: number;                // One-based within Surah
  startAyah: number;
  endAyah: number;
  summaryEn: string;
  summaryUr: string;
}

interface AyahData {
  n: number;                     // One-based within Surah
  ro: string;                    // Roman Urdu full-ayah translation
  ur?: string;                   // Usually supplied by lazy Urdu pack
  a0: number;                    // Ayah audio start, milliseconds
  a1: number;                    // Ayah audio end, milliseconds
  w: WordData[];                 // Spoken words only
}
```

### Word

```ts
interface WordData {
  i: number;                     // One-based spoken word/audio segment index
  t: string;                     // Plain Digital Khatt Uthmani
  s: WordSegment[];              // Structured Uthmani Tajweed spans
  ti: string;                    // Plain Digital Khatt IndoPak
  si: WordSegment[];             // Structured IndoPak Tajweed spans
  r: string[];                   // Deduplicated significant rule keys
  w: number;                     // Generator pacing weight
  g: 'iqlab' | 'madd_long' | 'ghunnah' | 'qalqalah' | 'madd' | null;
  ro: string;                    // Word-by-word Roman Urdu
  en: string;                    // Word-by-word English
  a0: number;                    // Default-reciter word start, ms
  a1: number;                    // Default-reciter word end, ms
}
```

`SurahMeta.portionsCount` should equal `portions.length`; `versesCount` should equal `ayahs.length`. `rukuNo`, `startAyah`, `endAyah`, and word indices are one-based. Do not confuse `WordData.w` (pacing weight) with `AyahData.w` (word array).

### Lazy translation packs

Each English/Urdu file is a string map:

```json
{
  "1": "Translation of ayah 1",
  "2": "Translation of ayah 2"
}
```

Keys are JSON strings even though ayah numbers are numeric in the Surah payload.

## 7. Editorial TypeScript data

These files are maintained by hand and are not overwritten by the generator:

| File | Content |
| --- | --- |
| `src/data/featuredPortions.ts` | Curated `summaryRo` and optional multi-portion `titleRo` keyed by `surahId:rukuNo` for the 43 Featured Surahs and Al-Baqarah's opening three portions |
| `src/data/romanGlossary.ts` | 132 glossary entries, 180 normalized match forms, and 180 exact Urdu form mappings |
| `src/data/tajweedRules.ts` | Rule labels, Arabic names, Roman Urdu explanations, colors, and presets |
| `src/data/reciters.ts` | Eight reciter configurations and pace/calibration constants |

For a new glossary entry, add its `ROMAN_GLOSSARY` record and every desired `PATTERN_URDU` form. `COMPILED_PATTERNS` sorts longest-first and `GLOSSARY_REGEX` enforces token boundaries, supports straight/curly apostrophes, and performs case-insensitive matching.

For portions without a curated entry, Read mode falls back to generated portion summaries without a custom section heading. Curated entries can appear outside the Home Featured collection, as with Al-Baqarah's opening three portions.

## 8. Source Madd repair utility

`scripts/fix_mushaf_madd_tags.py` is a specialized source-maintenance script, not part of the frontend build. It rewrites Madd tag boundaries in three external SQLite databases:

- `all mushafs/qpc-hafs-tajweed.db`
- `all mushafs/uthmani_digital/qpc-hafs-tajweed.db`
- `all mushafs/uthmani1405/digital-khatt-v1-tajweedi.db`

Its goal is to wrap only Madd letters/marks rather than the preceding short vowel. It checks tag-stripped text equality for every row and rolls back on audit failure.

**It mutates databases outside this repository.** Back up those source databases and run it only when this repair is explicitly required:

```bash
python3 scripts/fix_mushaf_madd_tags.py
```

The script's `ALL_MUSHAFS` path is also hard-coded to the external source checkout. After intentional source repair, regenerate and revalidate the web corpus.

## 9. Validation

### Structural corpus check

This read-only command verifies primary counts, ranges, timestamps, and translation-pack coverage:

```bash
python3 - <<'PY'
import json
from pathlib import Path

root = Path('public/data')
index = json.loads((root / 'surahs.json').read_text(encoding='utf-8'))
assert len(index) == 114
assert [s['id'] for s in index] == list(range(1, 115))

ayah_total = word_total = portion_total = 0
for meta in index:
    sid = meta['id']
    surah = json.loads((root / 'surahs' / f'{sid}.json').read_text(encoding='utf-8'))
    assert surah['id'] == sid
    assert len(surah['portions']) == meta['portionsCount']
    assert len(surah['ayahs']) == meta['versesCount']
    assert [a['n'] for a in surah['ayahs']] == list(range(1, meta['versesCount'] + 1))
    portion_total += len(surah['portions'])

    for lang in ('en', 'ur'):
        pack = json.loads((root / 'trans' / lang / f'{sid}.json').read_text(encoding='utf-8'))
        assert len(pack) == meta['versesCount']

    for ayah in surah['ayahs']:
        ayah_total += 1
        assert ayah['ro']
        word_total += len(ayah['w'])
        for word in ayah['w']:
            assert word['i'] > 0
            assert word['t'] and word['ti']
            assert word['s'] and word['si']
            assert word['a0'] >= 0 and word['a1'] >= word['a0']

assert ayah_total == 6236
assert portion_total == 558
print(f'OK: {len(index)} Surahs, {ayah_total} ayahs, {word_total} words, {portion_total} portions')
PY
```

Expected current word total is 77,433. Structural checks do not validate scholarly accuracy, font shaping, or timestamp alignment; manually inspect representative Surahs and audio in both scripts after regeneration.

### Frontend verification

```bash
npm run typecheck
npm run build
```

Then verify Surah index loading, a long and short Surah, first/middle/last portions, lazy English/Urdu, word inspection, word audio, and continuous portion audio. Use the [manual checklist](DEVELOPMENT.md#manual-verification).

## 10. Cache and schema versioning

Quran request versioning is manual:

- `src/App.tsx:34`: `DATA_VERSION = 'v15'`
- `public/sw.js:11`: `/data/surahs.json?v15`

When a corpus change must invalidate previously cached content:

1. Bump `DATA_VERSION` for index, Surah, and translation requests.
2. Update the service-worker precache URL to the same version.
3. Review service-worker cache names and activation cleanup together with `src/utils/offlineCache.ts`.
4. Test an upgrade with an existing service worker and populated caches, followed by an offline reload.

The utility/service-worker cache-name mismatch currently documented in [ARCHITECTURE.md](ARCHITECTURE.md#9-pwa-and-offline-behavior) must be considered during this work.

Schema changes also require updates to `src/types/quran.ts`, all readers/writers, this guide, and any backup/persistence normalization if the field is stored locally.

## 11. Common change recipes

### Update a translation or source database

Update the external source, rerun the generator, inspect the full generated diff, run structural and browser checks, and bump data/cache versions for release. Do not patch only one generated ayah if the generator would later revert it.

### Add or remove a Featured Surah

Change `FEATURED_SURAHS` in the generator, add/remove its curated `FEATURED_PORTIONS` entries for every ruku, regenerate, and check Home's Featured count, offline Featured Pack, and Read-mode fallback content.

### Add a reciter

Add its `ReciterId` and `ReciterInfo` in `src/data/reciters.ts`; no corpus rebuild is needed. Verify the QDC reciter ID, MP3 URL handling, segment/word-index alignment, relative speed, Bismillah calibration duration, and fallback behavior.

### Add a Tajweed rule class

Update source normalization/weights and generated segments as needed, then coordinate runtime zone metadata, profile priority, explanatory labels, CSS colors, and gesture behavior. Use the [rule-change checklist](TAJWEED_ENGINE.md#10-adding-or-changing-a-rule).
