import type { ReciterInfo } from '../data/reciters';
import type { AyahData, QuranScript, TajweedCue, WordData } from '../types/quran';

export const SILENT_RULES = new Set(['ham_wasl', 'laam_shamsiyah', 'slnt']);

export const CROSS_WORD_JUNCTION_RULES = new Set([
  'idgham_ghunnah',
  'idgham_shafawi',
  'ikhfa',
  'ikhafa',
  'ikhafa_shafawi',
  'iqlab',
]);

const NON_TIMED_DISPLAY_RULES = new Set([
  'takhfeem',
  'idgham_wo_ghunnah',
  'idgham_mutajanisayn',
  'idgham_mutaqaribayn',
]);

const ARABIC_BASE_LETTER_RE = /[\u0621-\u063a\u0641-\u064a\u0671\u0679-\u06d3]/g;
const ARABIC_LETTER_CHAR_RE = /^[\u0621-\u063a\u0641-\u064a\u0671\u0679-\u06d3]$/;
const COMBINING_MARK_RE = /\p{Mn}/u;
const FORMAT_CHAR_RE = /\p{Cf}/u;

const NON_CONNECTING_CHARS = new Set([
  'ا',
  'أ',
  'إ',
  'آ',
  'ٱ',
  'د',
  'ذ',
  'ر',
  'ز',
  'ڑ',
  'ژ',
  'و',
  'ؤ',
  'ء',
  'ة',
  'ۃ',
  'ى',
  'ے',
]);

const ALIF_FORMS = new Set(['ا', 'أ', 'إ', 'آ', 'ٱ']);
const QALQALAH_LETTERS = new Set(['ق', 'ط', 'ب', 'ج', 'د']);
const HALQI_LETTERS = new Set(['ء', 'أ', 'إ', 'آ', 'ه', 'ع', 'ح', 'غ', 'خ']);
const HAMZA_BASE_RE = /[ءأإآؤئ]/;
const TANWEEN_RE = /[\u064B\u064C\u064D\u08F0\u08F1\u08F2]/;
const SUKOON_RE = /[\u0652\u06E1]/;
const VOWEL_OR_SHADDAH_RE = /[\u064E\u064F\u0650\u0651\u0670]/;
const SHADDAH_OR_SUKOON_RE = /[\u0651\u0652\u06E1]/;
const SHORT_VOWEL_RE = /[\u064E\u064F\u0650]/;
const DECOMPOSED_HAMZA_RE = /[\u0654\u0655]/;

export interface WordTajweedProfile {
  cue: TajweedCue;
  significantRules: string[];
  targetCounts: number;
  minRatio: number;
  isTajweedJudged: boolean;
  isJunctionContinuation: boolean;
  cueColorVar: string;
  countBadge: string;
  shortHint: string;
}

export interface WordSegmentZone {
  zoneIndex: number;
  zoneKey: string;
  segmentIndices: number[];
  text: string;
  displayText: string;
  rule: string | null;
  isSilent: boolean;
  isTajweedZone: boolean;
  targetCounts: number;
  minRatio: number;
  maxRatio: number;
  requiresBounce: boolean;
  isNoHoldRule: boolean;
  weight: number;
  expectedMs: number;
  minPassMs: number;
  maxPassMs: number;
  startFraction: number;
  endFraction: number;
  colorVar: string;
  badge: string;
  hint: string;
}

export interface WordTimingEntry {
  word: WordData;
  ayahNumber: number;
  wordKey: string;
  profile: WordTajweedProfile;
  expectedMs: number;
  minPassMs: number;
  maxPassMs: number;
  zones: WordSegmentZone[];
}

interface RuleZoneMeta {
  isSilent: boolean;
  isTajweedZone: boolean;
  extraWeight: number;
  targetCounts: number;
  minRatio: number;
  maxRatio: number;
  requiresBounce: boolean;
  isNoHoldRule: boolean;
  colorVar: string;
  badge: string;
  hint: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function getRuleZoneMeta(rule: string | null): RuleZoneMeta {
  if (rule && SILENT_RULES.has(rule)) {
    return {
      isSilent: true,
      isTajweedZone: false,
      extraWeight: 0,
      targetCounts: 0,
      minRatio: 0,
      maxRatio: 0,
      requiresBounce: false,
      isNoHoldRule: false,
      colorVar: 'var(--tajweed-silent)',
      badge: 'skip',
      hint: 'Silent letter — skip cleanly',
    };
  }

  switch (rule) {
    case 'madda_necessary':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 5.0,
        targetCounts: 6,
        minRatio: 0.6,
        maxRatio: 1.65,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--tajweed-madd-necessary)',
        badge: '6',
        hint: 'Madd Lazim — hold full 6 counts here',
      };
    case 'madda_obligatory_mottasel':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 3.5,
        targetCounts: 4,
        minRatio: 0.54,
        maxRatio: 1.6,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--tajweed-madd-obligatory)',
        badge: '4',
        hint: 'Madd Muttasil — hold 4–5 counts here',
      };
    case 'madda_obligatory_monfasel':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 3.5,
        targetCounts: 4,
        minRatio: 0.54,
        maxRatio: 1.6,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--tajweed-madd-permissible)',
        badge: '4',
        hint: 'Madd Munfasil — hold 4–5 counts here',
      };
    case 'madda_permissible':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 2.5,
        targetCounts: 4,
        minRatio: 0.38,
        maxRatio: 2.05,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--tajweed-madd-permissible)',
        badge: '2-6',
        hint: 'Madd Aarid — stretch 2, 4, or 6 counts',
      };
    case 'iqlab':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 1.8,
        targetCounts: 2,
        minRatio: 0.5,
        maxRatio: 1.75,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--tajweed-iqlab)',
        badge: 'م',
        hint: 'Iqlab — lip-close Meem hold (2 counts)',
      };
    case 'ghunnah':
    case 'idgham_ghunnah':
    case 'idgham_shafawi':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 1.8,
        targetCounts: 2,
        minRatio: 0.5,
        maxRatio: 1.75,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--tajweed-ghunnah)',
        badge: '2',
        hint: 'Ghunnah — steady nasal hold (2 counts)',
      };
    case 'ikhfa':
    case 'ikhafa':
    case 'ikhafa_shafawi':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 1.8,
        targetCounts: 2,
        minRatio: 0.5,
        maxRatio: 1.75,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--tajweed-ikhfa)',
        badge: '2',
        hint: 'Ikhfa — soft nasal hold (2 counts)',
      };
    case 'qalaqah':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 0.4,
        targetCounts: 1,
        minRatio: 0,
        maxRatio: 1.8,
        requiresBounce: true,
        isNoHoldRule: false,
        colorVar: 'var(--tajweed-qalqalah)',
        badge: '↑',
        hint: 'Qalqalah — crisp ↑ bounce, don’t hold flat',
      };
    case 'izhar_halqi':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 0,
        targetCounts: 0,
        minRatio: 0,
        maxRatio: 1.45,
        requiresBounce: false,
        isNoHoldRule: true,
        colorVar: 'var(--tajweed-izhar)',
        badge: '×',
        hint: 'Izhar Halqi — read crisp, NO Ghunnah hold!',
      };
    case 'madda_normal':
      return {
        isSilent: false,
        isTajweedZone: true,
        extraWeight: 1.0,
        targetCounts: 2,
        minRatio: 0.42,
        maxRatio: 1.65,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--accent-emerald)',
        badge: '2',
        hint: 'Madd Asli — smooth 2-count stretch',
      };
    case 'takhfeem':
      return {
        isSilent: false,
        isTajweedZone: false,
        extraWeight: 0,
        targetCounts: 0,
        minRatio: 0,
        maxRatio: 2.2,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--tajweed-takhfeem)',
        badge: '●',
        hint: 'Tafkheem — heavy, full-mouth sound',
      };
    default:
      return {
        isSilent: false,
        isTajweedZone: false,
        extraWeight: 0,
        targetCounts: 0,
        minRatio: 0,
        maxRatio: 2.2,
        requiresBounce: false,
        isNoHoldRule: false,
        colorVar: 'var(--text-secondary)',
        badge: '',
        hint: 'Pronounce cleanly & keep moving',
      };
  }
}

function isNoonSakinOrTanween(text: string): boolean {
  if (TANWEEN_RE.test(text)) return true;
  if (firstBaseChar(text) === 'ن') {
    return SUKOON_RE.test(text) || !VOWEL_OR_SHADDAH_RE.test(text);
  }
  return false;
}

function startsWithHalqi(text: string, isAlPrefixWord = false): boolean {
  const base = firstBaseChar(text);
  if (!base) return false;
  if (HALQI_LETTERS.has(base)) return true;
  if (base === 'ا') {
    if (DECOMPOSED_HAMZA_RE.test(text)) return true;
    if (!isAlPrefixWord && SHORT_VOWEL_RE.test(text)) return true;
  }
  return false;
}

const COMBINING_WAQF_CLASS =
  '\\u0614\\u0615\\u0617\\u06D6-\\u06DC\\u06E0\\u08D6-\\u08D8\\u08DA-\\u08DC\\u08DE-\\u08E0';
const SPACE_BEFORE_WAQF_RE = new RegExp(`[ \\t]+(?=[${COMBINING_WAQF_CLASS}])`, 'g');
const SPACE_AFTER_HIGH_SEEN_RE = /(?<=\u06DC)[ \t]+(?=[\u064B-\u065F\u0670])/g;
const SPACE_AFTER_WAQF_END_RE = new RegExp(
  `(?<=[${COMBINING_WAQF_CLASS}\\u08E2])[ \\t]+$`,
  'g'
);
const ENDS_WITH_WAQF_RE = new RegExp(`[${COMBINING_WAQF_CLASS}]$`);

export function sanitizeArabicDisplay(text: string): string {
  return text
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s*[\u0660-\u0669\u06F0-\u06F9]+\s*\u08e2/g, ' \u08e2')
    .replace(SPACE_BEFORE_WAQF_RE, '')
    .replace(SPACE_AFTER_HIGH_SEEN_RE, '')
    .replace(SPACE_AFTER_WAQF_END_RE, '');
}

export function endsWithIndopakWaqf(text: string): boolean {
  return ENDS_WITH_WAQF_RE.test(sanitizeArabicDisplay(text).trimEnd());
}

function getWordFirstClusterInfo(
  word: WordData,
  script: QuranScript
): { text: string; isAlPrefix: boolean; startsWithWasl: boolean } {
  const segs =
    script === 'indopak'
      ? word.si && word.si.length > 0
        ? word.si
        : word.s
      : word.s;
  const plain = sanitizeArabicDisplay(
    script === 'indopak' ? word.ti || word.t : word.t
  ).replace(/\u200D/g, '');
  const startsWithWasl =
    segs[0]?.[1] === 'ham_wasl' ||
    plain.startsWith('ٱ') ||
    (plain.startsWith('ال') && !SHORT_VOWEL_RE.test(plain.slice(0, 2)));
  const isAlPrefix = plain.startsWith('ال') || plain.startsWith('اَل') || plain.startsWith('ٱل');

  for (const [segText] of segs) {
    const clusters = splitArabicClusters(segText);
    if (clusters.length > 0) {
      return { text: clusters[0], isAlPrefix, startsWithWasl };
    }
  }
  return { text: plain, isAlPrefix, startsWithWasl };
}

function computeZoneMaxPassMs(rule: string | null, meta: RuleZoneMeta, expectedMs: number): number {
  if (meta.isSilent) return 0;
  if (meta.isNoHoldRule) {
    return Math.max(Math.round(expectedMs * meta.maxRatio), 440);
  }
  if (meta.requiresBounce) {
    return Math.max(Math.round(expectedMs * meta.maxRatio), 680);
  }
  if (rule === 'madda_necessary') {
    return Math.max(Math.round(expectedMs * meta.maxRatio), expectedMs + 600);
  }
  if (rule === 'madda_obligatory_mottasel' || rule === 'madda_obligatory_monfasel') {
    return Math.max(Math.round(expectedMs * meta.maxRatio), expectedMs + 450);
  }
  if (rule === 'madda_permissible') {
    return Math.max(Math.round(expectedMs * meta.maxRatio), expectedMs + 700);
  }
  if (rule === 'madda_normal') {
    return Math.max(Math.round(expectedMs * meta.maxRatio), 680);
  }
  if (meta.isTajweedZone) {
    return Math.max(Math.round(expectedMs * meta.maxRatio), 750);
  }
  return Math.max(Math.round(expectedMs * meta.maxRatio), 650);
}

function firstBaseChar(text: string): string {
  for (const ch of text) {
    if (
      ch !== '\u200D' &&
      ch !== '\u0640' &&
      !COMBINING_MARK_RE.test(ch) &&
      !FORMAT_CHAR_RE.test(ch) &&
      ch.trim() !== ''
    ) {
      return ch;
    }
  }
  return '';
}

function lastBaseChar(text: string): string {
  const chars = Array.from(text);
  for (let i = chars.length - 1; i >= 0; i -= 1) {
    const ch = chars[i];
    if (
      ch !== '\u200D' &&
      ch !== '\u0640' &&
      !COMBINING_MARK_RE.test(ch) &&
      !FORMAT_CHAR_RE.test(ch) &&
      ch.trim() !== ''
    ) {
      return ch;
    }
  }
  return '';
}

function canJoinClusters(left: string, right: string): boolean {
  if (/\s$/.test(left) || /^\s/.test(right)) return false;
  const l = lastBaseChar(left);
  const r = firstBaseChar(right);
  if (!l || !r) return false;
  if (!ARABIC_LETTER_CHAR_RE.test(l) || !ARABIC_LETTER_CHAR_RE.test(r)) return false;
  if (NON_CONNECTING_CHARS.has(l)) return false;
  if (r === 'ء') return false;
  if (l === 'ل' && ALIF_FORMS.has(r)) return false;
  return true;
}

export function splitArabicClusters(segmentText: string): string[] {
  const hasLeadingZwj = segmentText.startsWith('\u200D');
  const hasTrailingZwj = segmentText.endsWith('\u200D');
  const core = sanitizeArabicDisplay(segmentText).replace(/\u200D/g, '');
  if (!core) return [];

  const rawClusters: string[] = [];
  let sawLeadingSpace = false;
  for (const ch of core) {
    const isExtension =
      ch === '\u0640' ||
      COMBINING_MARK_RE.test(ch) ||
      FORMAT_CHAR_RE.test(ch) ||
      ch.trim() === '';

    if (isExtension && rawClusters.length > 0) {
      rawClusters[rawClusters.length - 1] += ch;
    } else if (rawClusters.length === 0) {
      if (ch.trim() === '') {
        sawLeadingSpace = true;
      } else if (ch === '\u08e2' || ch === '\u06dd') {
        rawClusters.push((sawLeadingSpace ? ' ' : '') + ch);
      } else if (!FORMAT_CHAR_RE.test(ch)) {
        rawClusters.push(ch);
      }
    } else if (ch.trim() !== '' && !FORMAT_CHAR_RE.test(ch)) {
      rawClusters.push(ch);
    }
  }

  if (rawClusters.length === 0) return [];

  // Keep Laam-Alif ligatures merged as one cluster
  const merged: string[] = [];
  for (const cluster of rawClusters) {
    if (
      merged.length > 0 &&
      lastBaseChar(merged[merged.length - 1]) === 'ل' &&
      ALIF_FORMS.has(firstBaseChar(cluster))
    ) {
      merged[merged.length - 1] += cluster;
    } else {
      merged.push(cluster);
    }
  }

  // Re-attach ZWJ bridges between connecting adjacent clusters
  return merged.map((cluster, idx) => {
    let out = cluster;
    const needLeftZwj =
      (idx === 0 && hasLeadingZwj) ||
      (idx > 0 && canJoinClusters(merged[idx - 1], cluster));
    const needRightZwj =
      (idx === merged.length - 1 && hasTrailingZwj) ||
      (idx < merged.length - 1 && canJoinClusters(cluster, merged[idx + 1]));

    if (needLeftZwj && !out.startsWith('\u200D')) {
      out = '\u200D' + out;
    }
    if (needRightZwj && !out.endsWith('\u200D')) {
      out = out + '\u200D';
    }
    return out;
  });
}

function countBaseLetters(text: string): number {
  const matches = text.match(ARABIC_BASE_LETTER_RE);
  return matches ? matches.length : 0;
}

export function buildWordZones(
  wordKey: string,
  word: WordData,
  script: QuranScript,
  wordExpectedMs: number,
  _mode: 'rail' | 'drill',
  nextWord?: WordData
): WordSegmentZone[] {
  const segments =
    script === 'indopak'
      ? word.si && word.si.length > 0
        ? word.si
        : word.s
      : word.s;

  interface DraftZone {
    segmentIndices: number[];
    text: string;
    rule: string | null;
    meta: RuleZoneMeta;
  }

  const drafts: DraftZone[] = [];

  for (let idx = 0; idx < segments.length; idx += 1) {
    const [segText, segRule = null] = segments[idx];
    const cleanSegText = sanitizeArabicDisplay(segText);
    if (drafts.length > 0 && /^[\p{Mn}\s]+$/u.test(cleanSegText)) {
      const trimmedMarks = cleanSegText.trim();
      if (trimmedMarks) {
        drafts[drafts.length - 1].text += trimmedMarks;
      }
      continue;
    }
    const meta = getRuleZoneMeta(segRule);

    if (meta.isSilent || meta.isTajweedZone) {
      drafts.push({
        segmentIndices: [idx],
        text: cleanSegText,
        rule: segRule,
        meta,
      });
    } else {
      const clusters = splitArabicClusters(cleanSegText);
      if (clusters.length === 0) {
        drafts.push({
          segmentIndices: [idx],
          text: cleanSegText,
          rule: segRule,
          meta,
        });
      } else {
        for (const cluster of clusters) {
          drafts.push({
            segmentIndices: [idx],
            text: cluster,
            rule: segRule,
            meta,
          });
        }
      }
    }
  }

  // 1) IndoPak Qalqalah fallback (si often tags final qaf as takhfeem instead of qalaqah)
  if (
    word.r.includes('qalaqah') &&
    !drafts.some((d) => d.rule === 'qalaqah')
  ) {
    let qIdx = drafts.findIndex(
      (d) =>
        !d.meta.isSilent &&
        !d.meta.isTajweedZone &&
        QALQALAH_LETTERS.has(firstBaseChar(d.text)) &&
        SUKOON_RE.test(d.text)
    );
    if (qIdx < 0) {
      for (let i = drafts.length - 1; i >= 0; i -= 1) {
        if (!drafts[i].meta.isSilent) {
          if (
            !drafts[i].meta.isTajweedZone &&
            QALQALAH_LETTERS.has(firstBaseChar(drafts[i].text))
          ) {
            qIdx = i;
          }
          break;
        }
      }
    }
    if (qIdx >= 0) {
      drafts[qIdx] = {
        ...drafts[qIdx],
        rule: 'qalaqah',
        meta: getRuleZoneMeta('qalaqah'),
      };
    }
  }

  // 2) Automatic Izhar Halqi detection (Noon Sakin/Tanween + Halqi letter -> crisp, NO Ghunnah hold)
  for (let i = 0; i < drafts.length; i += 1) {
    const d = drafts[i];
    if (d.meta.isSilent || d.meta.isTajweedZone) continue;
    if (!isNoonSakinOrTanween(d.text)) continue;

    let halqiFollows = false;
    if (i < drafts.length - 1) {
      const nextDraft = drafts[i + 1];
      if (!nextDraft.meta.isSilent && startsWithHalqi(nextDraft.text)) {
        halqiFollows = true;
      }
    } else if (nextWord) {
      const nextInfo = getWordFirstClusterInfo(nextWord, script);
      if (startsWithHalqi(nextInfo.text, nextInfo.isAlPrefix)) {
        halqiFollows = true;
      }
    }

    if (halqiFollows) {
      drafts[i] = {
        ...d,
        rule: 'izhar_halqi',
        meta: getRuleZoneMeta('izhar_halqi'),
      };
    }
  }

  // 3) IndoPak madda_normal fallback (word.si often omits tj-madda_normal tags)
  if (
    word.r.includes('madda_normal') &&
    !drafts.some((d) => d.rule?.startsWith('madda_'))
  ) {
    let targetIdx = drafts.findIndex(
      (d) => !d.meta.isSilent && !d.meta.isTajweedZone && d.text.includes('\u0670')
    );
    if (targetIdx < 0) {
      targetIdx = drafts.findIndex(
        (d, i) =>
          !d.meta.isSilent &&
          !d.meta.isTajweedZone &&
          i > 0 &&
          d.text.includes('ا')
      );
    }
    if (targetIdx < 0) {
      targetIdx = drafts.findIndex(
        (d) =>
          !d.meta.isSilent &&
          !d.meta.isTajweedZone &&
          (d.text.includes('يْ') || d.text.includes('وْ'))
      );
    }
    if (targetIdx >= 0) {
      drafts[targetIdx] = {
        ...drafts[targetIdx],
        rule: 'madda_normal',
        meta: getRuleZoneMeta('madda_normal'),
      };
    }
  }

  // 3.5) Madd Lazim fallback (untagged Maddah U+0653 followed by shaddah or sukoon, e.g. 93:7 ضَآلࣰّا)
  for (let i = 0; i < drafts.length; i += 1) {
    const d = drafts[i];
    if (d.meta.isSilent || d.meta.isTajweedZone) continue;
    if (!d.text.includes('\u0653') && !d.text.includes('\u0622')) continue;

    let nextNonSilent: DraftZone | null = null;
    for (let j = i + 1; j < drafts.length; j += 1) {
      if (!drafts[j].meta.isSilent) {
        nextNonSilent = drafts[j];
        break;
      }
    }
    if (nextNonSilent && SHADDAH_OR_SUKOON_RE.test(nextNonSilent.text)) {
      drafts[i] = {
        ...d,
        rule: 'madda_necessary',
        meta: getRuleZoneMeta('madda_necessary'),
      };
    }
  }

  // 4) Natural Madd Asli auto-detection (e.g. أَعُوذُ, غَاسِقٍ, مَا) so over-elongation is caught
  const nextWordInfo = nextWord ? getWordFirstClusterInfo(nextWord, script) : null;
  let lastNonSilentIdx = -1;
  for (let i = drafts.length - 1; i >= 0; i -= 1) {
    if (!drafts[i].meta.isSilent) {
      lastNonSilentIdx = i;
      break;
    }
  }

  for (let i = 0; i < drafts.length; i += 1) {
    const d = drafts[i];
    if (d.meta.isSilent || d.meta.isTajweedZone) continue;
    if (d.text.includes('\u06DF')) continue;

    // Avoid marking final vowel letter as Madd when connected to hamzatul-wasl (e.g. فِي ٱلْعُقَدِ)
    if (i === lastNonSilentIdx && nextWordInfo?.startsWithWasl) {
      continue;
    }

    const prev = i > 0 ? drafts[i - 1] : null;
    const next = i < drafts.length - 1 ? drafts[i + 1] : null;
    const nextBlocksMadd =
      next !== null &&
      !next.meta.isSilent &&
      (SHADDAH_OR_SUKOON_RE.test(next.text) || HAMZA_BASE_RE.test(firstBaseChar(next.text)));

    if (nextBlocksMadd) continue;

    const base = firstBaseChar(d.text);
    const prevClean = prev ? prev.text.replace(/\u200D/g, '') : '';
    const isBareOrSukoon =
      !VOWEL_OR_SHADDAH_RE.test(d.text) && !DECOMPOSED_HAMZA_RE.test(d.text);

    const isDaggerAlif = d.text.includes('\u0670');
    const isAlifMadd =
      base === 'ا' &&
      isBareOrSukoon &&
      !SUKOON_RE.test(d.text) &&
      prevClean.includes('\u064E');
    const isWawMadd =
      base === 'و' && isBareOrSukoon && prevClean.includes('\u064F');
    const isYaaMadd =
      (base === 'ي' || base === 'ی') &&
      isBareOrSukoon &&
      prevClean.includes('\u0650');

    if (isDaggerAlif || isAlifMadd || isWawMadd || isYaaMadd) {
      drafts[i] = {
        ...d,
        rule: 'madda_normal',
        meta: getRuleZoneMeta('madda_normal'),
      };
    }
  }

  if (drafts.length === 0) {
    const plainMeta = getRuleZoneMeta(null);
    return [
      {
        zoneIndex: 0,
        zoneKey: `${wordKey}:z0`,
        segmentIndices: [0],
        text: word.t,
        displayText: word.t,
        rule: null,
        isSilent: false,
        isTajweedZone: false,
        targetCounts: 0,
        minRatio: 0,
        maxRatio: plainMeta.maxRatio,
        requiresBounce: false,
        isNoHoldRule: false,
        weight: 1,
        expectedMs: wordExpectedMs,
        minPassMs: 0,
        maxPassMs: computeZoneMaxPassMs(null, plainMeta, wordExpectedMs),
        startFraction: 0,
        endFraction: 1,
        colorVar: plainMeta.colorVar,
        badge: plainMeta.badge,
        hint: plainMeta.hint,
      },
    ];
  }

  const timingWeights = drafts.map((d) => {
    if (d.meta.isSilent) return 0;
    const baseLetters = Math.max(d.meta.isTajweedZone ? 0.5 : 1, countBaseLetters(d.text));
    return Math.round((baseLetters + d.meta.extraWeight) * 100) / 100;
  });

  const visualWeights = drafts.map((d, idx) => {
    if (d.meta.isSilent) return _mode === 'drill' ? 0.45 : 0.35;
    return Math.max(0.5, timingWeights[idx]);
  });

  const totalTimingWeight = timingWeights.reduce((sum, w) => sum + w, 0) || 1;
  const totalVisualWeight = visualWeights.reduce((sum, w) => sum + w, 0) || 1;

  let fracAcc = 0;
  const zones = drafts.map((d, idx) => {
    const timingWeight = timingWeights[idx];
    const visualWeight = visualWeights[idx];
    const startFraction = fracAcc;
    fracAcc =
      idx === drafts.length - 1
        ? 1
        : Math.min(1, fracAcc + visualWeight / totalVisualWeight);
    const endFraction = fracAcc;

    const expectedMs =
      timingWeight <= 0
        ? 0
        : Math.max(
            d.meta.isTajweedZone && !d.meta.isNoHoldRule ? 140 : 80,
            Math.round((wordExpectedMs * timingWeight) / totalTimingWeight)
          );
    const minPassMs = d.meta.isTajweedZone
      ? Math.round(expectedMs * d.meta.minRatio)
      : 0;
    const maxPassMs = computeZoneMaxPassMs(d.rule, d.meta, expectedMs);

    return {
      zoneIndex: idx,
      zoneKey: `${wordKey}:z${idx}`,
      segmentIndices: d.segmentIndices,
      text: d.text,
      displayText: d.text.replace(/\u200D/g, '').trim(),
      rule: d.rule,
      isSilent: d.meta.isSilent,
      isTajweedZone: d.meta.isTajweedZone,
      targetCounts: d.meta.targetCounts,
      minRatio: d.meta.minRatio,
      maxRatio: d.meta.maxRatio,
      requiresBounce: d.meta.requiresBounce,
      isNoHoldRule: d.meta.isNoHoldRule,
      weight: visualWeight,
      expectedMs,
      minPassMs,
      maxPassMs,
      startFraction,
      endFraction,
      colorVar: d.meta.colorVar,
      badge: d.meta.badge,
      hint: d.meta.hint,
    };
  });

  if (zones.length > 0) {
    zones[0].text = zones[0].text.replace(/^[ \t]+/, '');
    zones[zones.length - 1].text = zones[zones.length - 1].text.replace(
      /[ \t]+$/,
      ''
    );
  }

  return zones;
}

export function computePhoneticUnits(word: WordData): number {
  let letters = 0;
  for (const seg of word.s) {
    const [text, rule] = seg;
    if (rule && SILENT_RULES.has(rule)) continue;
    const matches = text.match(ARABIC_BASE_LETTER_RE);
    if (matches) letters += matches.length;
  }

  let units = Math.max(1, letters);
  for (const rule of word.r) {
    if (rule === 'madda_necessary') {
      units += 5.0;
    } else if (rule === 'madda_obligatory_mottasel' || rule === 'madda_obligatory_monfasel') {
      units += 3.5;
    } else if (rule === 'madda_permissible') {
      units += 2.5;
    } else if (rule === 'madda_normal') {
      units += 1.0;
    } else if (
      rule === 'ghunnah' ||
      rule === 'idgham_ghunnah' ||
      rule === 'ikhfa' ||
      rule === 'ikhafa' ||
      rule === 'iqlab' ||
      rule === 'idgham_shafawi' ||
      rule === 'ikhafa_shafawi'
    ) {
      units += 1.8;
    } else if (rule === 'qalaqah') {
      units += 0.4;
    }
  }

  return Math.round(units * 100) / 100;
}

export function getWordTajweedProfile(
  word: WordData,
  prevWord?: WordData
): WordTajweedProfile {
  const significantRules = word.r.filter((r) => !SILENT_RULES.has(r));
  const timedRules = significantRules.filter((r) => !NON_TIMED_DISPLAY_RULES.has(r));
  const timedSet = new Set(timedRules);

  let cue: TajweedCue = null;
  let targetCounts = 0;
  let minRatio = 0;
  let isTajweedJudged = false;
  let cueColorVar = 'var(--accent-emerald)';
  let countBadge = '';
  let shortHint = 'Natural steady pace';

  if (timedSet.has('madda_necessary')) {
    cue = 'madd_long';
    targetCounts = 6;
    minRatio = 0.66;
    isTajweedJudged = true;
    cueColorVar = 'var(--tajweed-madd-necessary)';
    countBadge = '6';
    shortHint = 'Madd Lazim — hold full 6 counts';
  } else if (
    timedSet.has('madda_obligatory_mottasel') ||
    timedSet.has('madda_obligatory_monfasel')
  ) {
    cue = 'madd_long';
    targetCounts = 4;
    minRatio = 0.6;
    isTajweedJudged = true;
    cueColorVar = timedSet.has('madda_obligatory_mottasel')
      ? 'var(--tajweed-madd-obligatory)'
      : 'var(--tajweed-madd-permissible)';
    countBadge = '4';
    shortHint = timedSet.has('madda_obligatory_mottasel')
      ? 'Madd Muttasil — hold 4–5 counts'
      : 'Madd Munfasil — hold 4–5 counts';
  } else if (timedSet.has('madda_permissible')) {
    cue = 'madd_long';
    targetCounts = 4;
    minRatio = 0.42;
    isTajweedJudged = true;
    cueColorVar = 'var(--tajweed-madd-permissible)';
    countBadge = '2-6';
    shortHint = 'Madd Aarid — stretch 2, 4, or 6 counts';
  } else if (timedSet.has('iqlab')) {
    cue = 'iqlab';
    targetCounts = 2;
    minRatio = 0.56;
    isTajweedJudged = true;
    cueColorVar = 'var(--tajweed-iqlab)';
    countBadge = 'م';
    shortHint = 'Iqlab — gentle lip-close Meem hold (2 counts)';
  } else if (
    timedSet.has('ghunnah') ||
    timedSet.has('idgham_ghunnah') ||
    timedSet.has('ikhfa') ||
    timedSet.has('ikhafa') ||
    timedSet.has('idgham_shafawi') ||
    timedSet.has('ikhafa_shafawi')
  ) {
    cue = 'ghunnah';
    targetCounts = 2;
    minRatio = 0.56;
    isTajweedJudged = true;
    cueColorVar =
      timedSet.has('ikhfa') || timedSet.has('ikhafa') || timedSet.has('ikhafa_shafawi')
        ? 'var(--tajweed-ikhfa)'
        : 'var(--tajweed-ghunnah)';
    countBadge = '2';
    shortHint =
      timedSet.has('ikhfa') || timedSet.has('ikhafa') || timedSet.has('ikhafa_shafawi')
        ? 'Ikhfa — soft nasal hold (2 counts)'
        : 'Ghunnah — nasal hold (2 counts)';
  } else if (timedSet.has('qalaqah')) {
    cue = 'qalqalah';
    targetCounts = 1;
    minRatio = 0;
    isTajweedJudged = true;
    cueColorVar = 'var(--tajweed-qalqalah)';
    countBadge = '↑';
    shortHint = 'Qalqalah — crisp ↑ bounce, don’t hold flat';
  } else if (timedSet.has('madda_normal')) {
    cue = 'madd';
    targetCounts = 2;
    minRatio = 0.46;
    isTajweedJudged = true;
    cueColorVar = 'var(--accent-emerald)';
    countBadge = '2';
    shortHint = 'Madd Asli — smooth 2-count stretch';
  }

  // Cross-word junction check: avoid double-penalizing the second word of an Idgham/Ikhfa/Iqlab pair
  let isJunctionContinuation = false;
  if (prevWord && timedRules.length > 0) {
    const prevRules = new Set(prevWord.r);
    const hasNonJunctionTimedRule = timedRules.some(
      (r) => !CROSS_WORD_JUNCTION_RULES.has(r)
    );
    const sharesJunction = timedRules.some(
      (r) => CROSS_WORD_JUNCTION_RULES.has(r) && prevRules.has(r)
    );
    if (sharesJunction && !hasNonJunctionTimedRule) {
      isJunctionContinuation = true;
    }
  }

  return {
    cue,
    significantRules,
    targetCounts,
    minRatio,
    isTajweedJudged,
    isJunctionContinuation,
    cueColorVar,
    countBadge,
    shortHint,
  };
}

export function getExpectedWordTiming(
  word: WordData,
  prevWord: WordData | undefined,
  reciter: ReciterInfo,
  paceMultiplier: number
): {
  profile: WordTajweedProfile;
  expectedMs: number;
  minPassMs: number;
  maxPassMs: number;
} {
  const profile = getWordTajweedProfile(word, prevWord);
  const phoneticUnits = computePhoneticUnits(word);
  const phoneticMs = phoneticUnits * (155 * reciter.relativeSpeed);
  const rawQariMs = word.a1 > word.a0 ? word.a1 - word.a0 : 0;

  const hasLongMadd = word.r.some(
    (r) =>
      r === 'madda_necessary' ||
      r === 'madda_obligatory_mottasel' ||
      r === 'madda_obligatory_monfasel' ||
      r === 'madda_permissible'
  );
  const maxFactor = hasLongMadd ? 2.6 : 1.9;
  const baseMs =
    rawQariMs >= 120
      ? clamp(rawQariMs, phoneticMs * 0.48, phoneticMs * maxFactor)
      : phoneticMs;

  const safePace = clamp(paceMultiplier || 1.0, 0.55, 1.5);
  const expectedMs = Math.max(180, Math.round(baseMs / safePace));
  const minPassMs = Math.round(expectedMs * profile.minRatio);
  const maxPassMs = hasLongMadd
    ? Math.max(Math.round(expectedMs * 1.85), expectedMs + 700)
    : Math.max(Math.round(expectedMs * 1.75), expectedMs + 550);

  return { profile, expectedMs, minPassMs, maxPassMs };
}

export function buildAyahTimings(
  surahId: number,
  ayah: AyahData,
  reciter: ReciterInfo,
  paceMultiplier: number,
  script: QuranScript = 'uthmani'
): WordTimingEntry[] {
  return ayah.w.map((word, index) => {
    const prevWord = index > 0 ? ayah.w[index - 1] : undefined;
    const nextWord = index < ayah.w.length - 1 ? ayah.w[index + 1] : undefined;
    const wordKey = `${surahId}:${ayah.n}:${word.i}`;
    const { profile, expectedMs, minPassMs, maxPassMs } = getExpectedWordTiming(
      word,
      prevWord,
      reciter,
      paceMultiplier
    );
    const zones = buildWordZones(
      wordKey,
      word,
      script,
      expectedMs,
      'rail',
      nextWord
    );

    let resolvedProfile = profile;
    const extraRules: string[] = [];
    const hasDetectedMaddLazim = zones.some((z) => z.rule === 'madda_necessary');
    const hasIzhar = zones.some((z) => z.rule === 'izhar_halqi');
    const hasDetectedMadd = zones.some((z) => z.rule === 'madda_normal');
    if (hasDetectedMaddLazim && !profile.significantRules.includes('madda_necessary')) {
      extraRules.push('madda_necessary');
    }
    if (hasIzhar && !profile.significantRules.includes('izhar_halqi')) {
      extraRules.push('izhar_halqi');
    }
    if (hasDetectedMadd && !profile.significantRules.includes('madda_normal')) {
      extraRules.push('madda_normal');
    }

    if (extraRules.length > 0) {
      const mergedRules = [...profile.significantRules, ...extraRules];
      if (hasDetectedMaddLazim && profile.targetCounts < 6) {
        resolvedProfile = {
          ...profile,
          cue: 'madd_long',
          significantRules: mergedRules,
          targetCounts: 6,
          minRatio: 0.66,
          isTajweedJudged: true,
          cueColorVar: 'var(--tajweed-madd-necessary)',
          countBadge: '6',
          shortHint: 'Madd Lazim — hold full 6 counts',
        };
      } else if (!profile.isTajweedJudged) {
        if (hasDetectedMadd) {
          resolvedProfile = {
            ...profile,
            cue: 'madd',
            significantRules: mergedRules,
            targetCounts: 2,
            minRatio: 0.42,
            isTajweedJudged: true,
            cueColorVar: 'var(--accent-emerald)',
            countBadge: hasIzhar ? '2·×' : '2',
            shortHint: hasIzhar
              ? 'Madd Asli (2) + Izhar Halqi (crisp)'
              : 'Madd Asli — smooth 2-count stretch',
          };
        } else if (hasIzhar) {
          resolvedProfile = {
            ...profile,
            significantRules: mergedRules,
            isTajweedJudged: true,
            cueColorVar: 'var(--tajweed-izhar)',
            countBadge: '×',
            shortHint: 'Izhar Halqi — read crisp, NO Ghunnah hold!',
          };
        }
      } else {
        resolvedProfile = {
          ...profile,
          significantRules: mergedRules,
        };
      }
    }

    return {
      word,
      ayahNumber: ayah.n,
      wordKey,
      profile: resolvedProfile,
      expectedMs,
      minPassMs,
      maxPassMs,
      zones,
    };
  });
}

export function computeCalibrationMultiplier(
  elapsedMs: number,
  reciter: ReciterInfo
): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 1.0;
  const raw = reciter.bismillahMs / elapsedMs;
  return Math.round(clamp(raw, 0.55, 1.5) * 100) / 100;
}

export type TajweedMotionKind =
  | 'qalqalah'
  | 'takhfeem'
  | 'ghunnah'
  | 'madd'
  | 'izhar'
  | null;

export function getTajweedMotionKind(
  rule: string | null | undefined
): TajweedMotionKind {
  switch (rule) {
    case 'qalaqah':
      return 'qalqalah';
    case 'takhfeem':
      return 'takhfeem';
    case 'izhar_halqi':
      return 'izhar';
    case 'ghunnah':
    case 'idgham_ghunnah':
    case 'idgham_shafawi':
    case 'ikhfa':
    case 'ikhafa':
    case 'ikhafa_shafawi':
    case 'iqlab':
      return 'ghunnah';
    case 'madda_necessary':
    case 'madda_obligatory_mottasel':
    case 'madda_obligatory_monfasel':
    case 'madda_permissible':
    case 'madda_normal':
      return 'madd';
    default:
      return null;
  }
}

export interface ResolvedAudioZone {
  zone: WordSegmentZone | null;
  wordFraction: number;
  zoneStartFrac: number;
  zoneEndFrac: number;
  zoneWallDurationMs: number;
}

export function resolveAudioZoneForWord(
  entry: WordTimingEntry,
  wordStartMs: number,
  wordEndMs: number,
  nowMs: number,
  playbackRate: number
): ResolvedAudioZone {
  const audioSpanMs = Math.max(80, wordEndMs - wordStartMs);
  const localElapsedMs = clamp(nowMs - wordStartMs, 0, audioSpanMs);
  const wordFraction = Math.min(1, localElapsedMs / audioSpanMs);

  let zone: WordSegmentZone | null = entry.zones[0] ?? null;
  let zoneStartFrac = 0;
  let zoneEndFrac = 1;

  if (entry.zones.length > 1) {
    const rawDurs = entry.zones.map((z) => (z.expectedMs > 0 ? z.expectedMs : 60));
    const rawTotal = rawDurs.reduce((s, d) => s + d, 0) || 1;
    let accFrac = 0;
    for (let i = 0; i < entry.zones.length; i += 1) {
      const z = entry.zones[i];
      const nextAccFrac =
        i === entry.zones.length - 1 ? 1 : accFrac + rawDurs[i] / rawTotal;
      if (wordFraction <= nextAccFrac || i === entry.zones.length - 1) {
        zone = z;
        zoneStartFrac = accFrac;
        zoneEndFrac = nextAccFrac;
        break;
      }
      accFrac = nextAccFrac;
    }
  }

  const safeRate = Math.max(0.55, playbackRate || 1);
  const zoneSpanFrac = Math.max(0.05, zoneEndFrac - zoneStartFrac);
  const zoneWallDurationMs = Math.round(
    (entry.zones.length > 1 ? audioSpanMs * zoneSpanFrac : audioSpanMs) / safeRate
  );

  return {
    zone,
    wordFraction,
    zoneStartFrac,
    zoneEndFrac,
    zoneWallDurationMs,
  };
}
