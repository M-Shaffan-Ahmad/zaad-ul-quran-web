import type { ReciterId } from '../data/reciters';

export type { ReciterId };
export type ThemeMode = 'system' | 'light' | 'dark';
export type FontScale = 'sm' | 'md' | 'lg';
export type QuranScript = 'indopak' | 'uthmani';
export type PrimaryTranslation = 'roman' | 'english';
export type TajweedCue = 'iqlab' | 'madd_long' | 'ghunnah' | 'qalqalah' | 'madd' | null;
export type TajweedColorKey =
  | 'takhfeem'
  | 'ghunnah'
  | 'ikhfa'
  | 'iqlab'
  | 'qalaqah'
  | 'madda_permissible'
  | 'madda_obligatory'
  | 'madda_necessary'
  | 'silent';

export interface SurahMeta {
  id: number;
  nameSimple: string;
  nameArabic: string;
  translationName: string;
  revelationPlace: string;
  versesCount: number;
  bismillahPre: boolean;
  portionsCount: number;
  featured: boolean;
}

export interface ThematicPortion {
  rukuNo: number;
  startAyah: number;
  endAyah: number;
  summaryEn: string;
  summaryUr: string;
}

/** [text] or [text, tajweedRuleClass] */
export type WordSegment = [string] | [string, string];

export interface WordData {
  /** 1-based word index in the ayah (matches recitation segments) */
  i: number;
  /** Plain Uthmani Arabic word (Digital Khatt) */
  t: string;
  /** Structured Uthmani Tajweed segments */
  s: WordSegment[];
  /** Plain IndoPak Arabic word (Digital Khatt) */
  ti: string;
  /** Structured IndoPak Tajweed segments */
  si: WordSegment[];
  /** Deduplicated significant Tajweed rule keys */
  r: string[];
  /** Pacing weight derived from mushaf2_0 letter + Tajweed rule formula */
  w: number;
  /** Primary gesture/pacing cue for Finger-Glide Tajweed */
  g: TajweedCue;
  /** Word-by-word Roman Urdu meaning */
  ro: string;
  /** Word-by-word English meaning */
  en: string;
  /** Al-Husary (Muallim) start timestamp (ms) */
  a0: number;
  /** Al-Husary (Muallim) end timestamp (ms) */
  a1: number;
}

export interface AyahData {
  /** Ayah number within Surah */
  n: number;
  /** Clean Roman Urdu translation */
  ro: string;
  /** Urdu script translation (loaded on demand when enabled) */
  ur?: string;
  /** Ayah audio start (ms) */
  a0: number;
  /** Ayah audio end (ms) */
  a1: number;
  /** Spoken words (ayah markers excluded) */
  w: WordData[];
}

export interface SurahData extends SurahMeta {
  audioUrl: string;
  portions: ThematicPortion[];
  ayahs: AyahData[];
}

export type WordPracticeStatus = 'clean' | 'rushed' | 'overheld' | 'qalqalah_bounce';

export type ZoneIssueKind = 'rushed' | 'overheld' | 'qalqalah_bounce' | 'izhar_overheld';

export interface MissedTajweedZone {
  text: string;
  rule: string;
  issue: ZoneIssueKind;
  actualMs: number;
  expectedMs: number;
  maxPassMs?: number;
  targetCounts: number;
}

export interface TajweedWordResult {
  wordIndex: number;
  wordKey: string;
  word: WordData;
  status: WordPracticeStatus;
  actualMs: number;
  expectedMs: number;
  maxPassMs?: number;
  issueLabel?: string;
  targetCounts: number;
  rules: string[];
  missedZones?: MissedTajweedZone[];
}

export interface TajweedAyahPractice {
  cleanWords: number;
  totalWords: number;
  updatedAt: number;
}

export interface SavedWordItem {
  key: string;
  roman: string;
  urdu: string;
  simpleRo: string;
  english: string;
  entryId: string;
  savedAt: number;
}

export interface ProgressState {
  completedPortions: Record<string, number>;
  completedSurahs: Record<number, number>;
  lastRead: {
    surahId: number;
    portionIndex: number;
    ayahNumber: number;
    timestamp: number;
  } | null;
  streakDays: number;
  lastActiveDate: string | null;
  tajweedPracticedAyahs: Record<string, TajweedAyahPractice>;
  savedWords: Record<string, SavedWordItem>;
  bookmarkedAyahs?: Record<string, string>;
}

export interface SettingsState {
  theme: ThemeMode;
  script: QuranScript;
  primaryTranslation: PrimaryTranslation;
  showBothTranslations: boolean;
  fontScale: FontScale;
  showTajweedColors: boolean;
  spotlightReveal: boolean;
  tajweedMotionEffects: boolean;
  tajweedColors: Partial<Record<TajweedColorKey, string>>;
  showWbwInline: boolean;
  showUrduScript: boolean;
  reciterId: ReciterId;
  paceMultiplier: number;
  calibrated: boolean;
  hapticsEnabled: boolean;
  calibrationDismissed: boolean;
}

export interface AnonProfile {
  id: string;
  createdAt: number;
  backupDismissedAt?: number;
}
