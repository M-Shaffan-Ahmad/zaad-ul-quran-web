import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Hand,
  Info,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Settings2,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { ArabicWord } from './ArabicWord';
import { AyahRosette } from './AyahRosette';
import { GlideCalibrationModal } from './GlideCalibrationModal';
import { RECITERS, type ReciterId, type ReciterInfo } from '../data/reciters';
import { getRuleInfo } from '../data/tajweedRules';
import type { AudioFrameSnapshot } from '../hooks/useQuranAudio';
import {
  useTajweedGlide,
  type AyahPracticeState,
  type LiveProgressSnapshot,
} from '../hooks/useTajweedGlide';
import type {
  AyahData,
  QuranScript,
  SettingsState,
  SurahData,
  WordData,
} from '../types/quran';
import { getTimingCoachingCue } from '../utils/tajweedFeedback';
import {
  endsWithIndopakWaqf,
  getTajweedMotionKind,
  sanitizeArabicDisplay,
  type WordTimingEntry,
} from '../utils/tajweedTiming';

interface TajweedGlideViewProps {
  surah: SurahData;
  initialPortionIndex?: number;
  focusAyahNumber?: number | null;
  settings: SettingsState;
  activeReciter: ReciterInfo;
  isLoadingReciter: boolean;
  reciterError: string | null;
  playingKey: string | null;
  activeWordKey: string | null;
  isLoadingAudio: boolean;
  audioError: string | null;
  onReciterChange: (reciterId: ReciterId) => void;
  onPaceChange: (multiplier: number, calibrated?: boolean) => void;
  onDismissCalibration: () => void;
  onToggleSpotlightReveal: () => void;
  onAyahPracticed: (
    surahId: number,
    ayahNumber: number,
    cleanWords: number,
    totalWords: number
  ) => void;
  onPlayWord: (
    audioUrl: string,
    startMs: number,
    endMs: number,
    wordKey: string
  ) => void;
  onPlayAyah: (audioUrl: string, surahId: number, ayah: AyahData) => void;
  onStopAudio: () => void;
  subscribeAudioFrame?: (cb: (frame: AudioFrameSnapshot) => void) => () => void;
  onInspectWord: (word: WordData, ayahNumber: number) => void;
  onPortionChange?: (portionIndex: number) => void;
}

const CALIBRATION_WORDS_UTHMANI = [
  { key: 'cal:1', arabic: 'بِسْمِ' },
  { key: 'cal:2', arabic: 'ٱللَّهِ' },
  { key: 'cal:3', arabic: 'ٱلرَّحْمَٰنِ' },
  { key: 'cal:4', arabic: 'ٱلرَّحِيمِ' },
];

const CALIBRATION_WORDS_INDOPAK = [
  { key: 'cal:1', arabic: 'بِسْمِ' },
  { key: 'cal:2', arabic: 'اللّٰهِ' },
  { key: 'cal:3', arabic: 'الرَّحْمٰنِ' },
  { key: 'cal:4', arabic: 'الرَّحِيْمِ' },
];

const RAIL_LENGTH_STORAGE_KEY = 'zuq-rail-length-v1';
const CLEAN_AYAHS_STORAGE_KEY = 'zuq-glide-clean-ayahs-v1';
const COMPACT_NUDGE_STORAGE_KEY = 'zuq-compact-rail-nudge-v1';

const PACE_PRESETS = [
  { label: '0.75×', title: '0.75× Slower', val: 0.75 },
  { label: '1×', title: '1.0× Match Qari', val: 1.0 },
  { label: '1.25×', title: '1.25× Faster', val: 1.25 },
];

const GLIDE_FONT_SIZE_CLASS: Record<SettingsState['fontScale'], string> = {
  sm: 'reader-arabic-sm',
  md: 'reader-arabic-md',
  lg: 'reader-arabic-lg',
};

function chunkRailEntries<T>(entries: T[], maxPerRow: number): T[][] {
  if (entries.length <= maxPerRow) return [entries];
  const rowCount = Math.ceil(entries.length / maxPerRow);
  const perRow = Math.ceil(entries.length / rowCount);
  const rows: T[][] = [];
  for (let i = 0; i < entries.length; i += perRow) {
    rows.push(entries.slice(i, i + perRow));
  }
  return rows;
}

interface WordBoxMetric {
  left: number;
  width: number;
}

interface AyahVisualLayout {
  counts: number[];
  containerWidth: number;
  wordsByKey: Record<string, WordBoxMetric>;
  signature: string;
}

function measureVisualWordLayout(container: HTMLElement): AyahVisualLayout | null {
  const containerWidth = Math.round(container.clientWidth);
  if (containerWidth <= 0) return null;
  const wordEls = container.querySelectorAll<HTMLElement>('[data-measure-word]');
  if (wordEls.length === 0) return null;

  const counts: number[] = [];
  const wordsByKey: Record<string, WordBoxMetric> = {};
  const sigParts: string[] = [];
  let currentLineCenterY: number | null = null;

  for (const el of wordEls) {
    const centerY = el.offsetTop + el.offsetHeight / 2;
    const threshold = Math.max(18, el.offsetHeight * 0.45);
    if (
      currentLineCenterY === null ||
      Math.abs(centerY - currentLineCenterY) > threshold
    ) {
      counts.push(1);
      currentLineCenterY = centerY;
    } else {
      counts[counts.length - 1] += 1;
    }
    const key = el.dataset.measureWord;
    if (key) {
      const left = Math.round(el.offsetLeft);
      const width = Math.round(el.offsetWidth);
      wordsByKey[key] = { left, width };
      sigParts.push(`${key}:${left}:${width}`);
    }
  }

  return {
    counts,
    containerWidth,
    wordsByKey,
    signature: `${counts.join(',')}|${containerWidth}|${sigParts.join(';')}`,
  };
}

function sliceEntriesByLineCounts<T>(
  entries: T[],
  lineCounts: number[] | undefined,
  fallbackMaxPerRow: number
): T[][] {
  if (!lineCounts || lineCounts.length === 0) {
    return chunkRailEntries(entries, fallbackMaxPerRow);
  }
  let total = 0;
  for (const count of lineCounts) {
    if (count <= 0) {
      return chunkRailEntries(entries, fallbackMaxPerRow);
    }
    total += count;
  }
  if (total !== entries.length) {
    return chunkRailEntries(entries, fallbackMaxPerRow);
  }

  const rows: T[][] = [];
  let offset = 0;
  for (const count of lineCounts) {
    rows.push(entries.slice(offset, offset + count));
    offset += count;
  }
  return rows;
}

interface GlideLivePillProps {
  script: QuranScript;
  subscribeLiveProgress: (
    listener: (snap: LiveProgressSnapshot) => void
  ) => () => void;
}

function GlideLivePill({ script, subscribeLiveProgress }: GlideLivePillProps) {
  const [snap, setSnap] = useState<LiveProgressSnapshot | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const pctRef = useRef<HTMLSpanElement | null>(null);
  const lastMetaKeyRef = useRef<string>('');

  useEffect(() => {
    return subscribeLiveProgress((next) => {
      if (!next.active || !next.word || !next.profile) {
        if (lastMetaKeyRef.current !== '') {
          lastMetaKeyRef.current = '';
          setSnap(null);
        }
        return;
      }

      const progressRatio = Math.min(1, Math.max(0, next.progressRatio));
      const pct = Math.round(progressRatio * 100);
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${progressRatio})`;
      }
      if (pctRef.current) {
        pctRef.current.textContent = `${pct}%`;
      }

      const metaKey = `${next.mode}:${next.wordKey}:${next.activeZone?.zoneIndex ?? ''}:${next.currentBeat}:${next.zoneReached ? 1 : 0}:${next.wordCompleted ? 1 : 0}:${next.isOverheld ? 1 : 0}:${next.qalqalahBounced ? 1 : 0}`;
      if (metaKey !== lastMetaKeyRef.current) {
        lastMetaKeyRef.current = metaKey;
        setSnap(next);
      }
    });
  }, [subscribeLiveProgress]);

  if (!snap || !snap.active || !snap.word || !snap.profile) return null;

  const isIndopak = script === 'indopak';
  const quranFontClass = isIndopak ? 'font-quran-indopak' : 'font-quran-uthmani';
  const {
    profile,
    word,
    activeZone,
    targetCounts,
    currentBeat,
    zoneReached,
    wordCompleted,
    isOverheld,
    qalqalahBounced,
    mode,
  } = snap;
  const pct = Math.min(100, Math.round(snap.progressRatio * 100));
  const zoneRuleInfo =
    activeZone &&
    (activeZone.isTajweedZone || activeZone.rule === 'takhfeem') &&
    activeZone.rule
      ? getRuleInfo(activeZone.rule)
      : null;
  const rulesToShow = profile.significantRules.slice(0, 3);
  const isTakhfeemActive = !isOverheld && activeZone?.rule === 'takhfeem';
  const isQalqalahActive = !isOverheld && activeZone?.rule === 'qalaqah';
  const isEmeraldReady =
    !isOverheld &&
    (wordCompleted || Boolean(activeZone?.isTajweedZone && zoneReached));

  let statusText: string;
  if (mode === 'qari') {
    statusText =
      activeZone?.isTajweedZone || activeZone?.rule === 'takhfeem'
        ? `Qari: ${activeZone.hint}`
        : 'Qari synced — glide rail to shadow';
  } else if (mode === 'pacer') {
    statusText =
      activeZone?.isTajweedZone || activeZone?.rule === 'takhfeem'
        ? `Pacer: ${activeZone.hint}`
        : 'Silent Pacer — glide rail to shadow';
  } else if (isOverheld) {
    statusText = activeZone?.isNoHoldRule
      ? 'Izhar Halqi — NO Ghunnah! Move on ←'
      : 'Over-stretched! Move on ←';
  } else if (activeZone?.requiresBounce) {
    statusText = qalqalahBounced
      ? wordCompleted
        ? 'Crisp Qalqalah bounce! ←'
        : 'Crisp Qalqalah bounce! Keep gliding ←'
      : 'Qalqalah — flick ↑ to bounce!';
  } else if (activeZone?.rule === 'takhfeem') {
    statusText = 'Tafkheem — heavy, full-mouth sound ←';
  } else if (activeZone?.isNoHoldRule) {
    statusText = 'Izhar Halqi — crisp, NO Ghunnah hold! ←';
  } else if (activeZone?.isTajweedZone) {
    if (!zoneReached) {
      statusText = activeZone.hint;
    } else if (!wordCompleted) {
      statusText = 'Hold complete · glide ←';
    } else {
      statusText = 'Word complete — glide ←';
    }
  } else if (activeZone) {
    statusText = wordCompleted
      ? 'Word complete — glide ←'
      : `Glide ← across letters (${activeZone.displayText || '·'})`;
  } else {
    statusText = profile.isTajweedJudged
      ? wordCompleted
        ? 'Hold complete — glide on'
        : profile.shortHint
      : 'Smooth natural flow';
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40 mx-auto max-w-lg sm:top-auto sm:bottom-4"
    >
      <div
        className={`glide-live-hud px-3.5 py-2.5 backdrop-blur-md transition-colors sm:px-4 sm:py-3 ${
          isOverheld ? 'is-warning' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              dir="rtl"
              className={`${quranFontClass} shrink-0 text-2xl leading-none text-[var(--text-primary)]`}
            >
              {sanitizeArabicDisplay(isIndopak ? word.ti || word.t : word.t).trim()}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1">
                {zoneRuleInfo && activeZone ? (
                  <>
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: zoneRuleInfo.badgeBg,
                        color: zoneRuleInfo.colorVar,
                      }}
                    >
                      {zoneRuleInfo.label}
                    </span>
                    {activeZone.displayText ? (
                      <span
                        dir="rtl"
                        className={`${quranFontClass} rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-sm leading-none text-[var(--text-primary)]`}
                      >
                        {activeZone.displayText}
                      </span>
                    ) : null}
                  </>
                ) : rulesToShow.length > 0 ? (
                  rulesToShow.map((rk) => {
                    const info = getRuleInfo(rk);
                    return (
                      <span
                        key={rk}
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: info.badgeBg,
                          color: info.colorVar,
                        }}
                      >
                        {info.label}
                      </span>
                    );
                  })
                ) : (
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Letter-by-letter glide
                  </span>
                )}
              </div>
              <p
                className={`mt-0.5 truncate text-[11px] font-semibold ${
                  isOverheld
                    ? 'text-[var(--accent-rose)]'
                    : isQalqalahActive
                      ? 'text-[var(--tajweed-qalqalah)]'
                      : isTakhfeemActive
                        ? 'text-[var(--tajweed-takhfeem)]'
                        : isEmeraldReady
                          ? 'text-[var(--accent-emerald)]'
                          : 'text-[var(--text-secondary)]'
                }`}
              >
                {statusText}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            {targetCounts > 0 ? (
              <div className="flex items-center gap-1" aria-label={`Beat ${currentBeat} of ${targetCounts}`}>
                {Array.from({ length: targetCounts }, (_, idx) => {
                  const filled = idx < currentBeat;
                  return (
                    <span
                      key={idx}
                      className={`h-2 w-2 rounded-full transition-transform ${
                        filled
                          ? isOverheld
                            ? 'bg-[var(--accent-rose)]'
                            : isEmeraldReady
                              ? 'scale-110 bg-[var(--accent-emerald)]'
                              : 'bg-[var(--accent-amber)]'
                          : 'bg-[var(--border-strong)]'
                      }`}
                    />
                  );
                })}
              </div>
            ) : null}
            <span
              ref={pctRef}
              className="text-[11px] font-bold tabular-nums text-[var(--text-secondary)]"
            >
              {pct}%
            </span>
          </div>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
          <div
            ref={barRef}
            className={`h-full w-full origin-left rounded-full transition-colors will-change-transform ${
              isOverheld
                ? 'bg-[var(--accent-rose)]'
                : isQalqalahActive
                  ? 'bg-[var(--tajweed-qalqalah)]'
                  : isTakhfeemActive
                    ? 'bg-[var(--tajweed-takhfeem)]'
                    : isEmeraldReady
                      ? 'bg-[var(--accent-emerald)]'
                      : 'bg-[var(--accent-amber)]'
            }`}
            style={{ transform: `scaleX(${Math.min(1, Math.max(0, snap.progressRatio))})` }}
          />
        </div>
      </div>
    </div>
  );
}

export function TajweedGlideView({
  surah,
  initialPortionIndex = 0,
  focusAyahNumber = null,
  settings,
  activeReciter,
  isLoadingReciter,
  reciterError,
  playingKey,
  activeWordKey,
  isLoadingAudio,
  audioError,
  onReciterChange,
  onPaceChange,
  onDismissCalibration,
  onToggleSpotlightReveal,
  onAyahPracticed,
  onPlayWord,
  onPlayAyah,
  onStopAudio,
  subscribeAudioFrame,
  onInspectWord,
  onPortionChange,
}: TajweedGlideViewProps) {
  const [activePortionIdx, setActivePortionIdx] = useState(
    Math.min(initialPortionIndex, Math.max(0, surah.portions.length - 1))
  );
  const [portionScroll, setPortionScroll] = useState({ back: false, forward: false });
  const [calibrationModalOpen, setCalibrationModalOpen] = useState(
    () => !settings.calibrated && !settings.calibrationDismissed
  );
  const [justCalibrated, setJustCalibrated] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false
  );
  const ayahTextElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const portionStripRef = useRef<HTMLDivElement | null>(null);
  const optionsRef = useRef<HTMLDetailsElement | null>(null);
  const railFillRefs = useRef<Map<string, HTMLSpanElement>>(new Map());
  const lastFilledKeyRef = useRef<string | null>(null);
  const practiceByAyahRef = useRef<Record<number, AyahPracticeState>>({});
  const focusedFlagTimerRef = useRef<number | null>(null);
  const [focusedFlagKey, setFocusedFlagKey] = useState<string | null>(null);
  const [railLength, setRailLength] = useState<'compact' | 'full'>(() => {
    try {
      return typeof window !== 'undefined' &&
        window.localStorage.getItem(RAIL_LENGTH_STORAGE_KEY) === 'compact'
        ? 'compact'
        : 'full';
    } catch {
      return 'full';
    }
  });
  const [cleanAyahKeys, setCleanAyahKeys] = useState<string[]>(() => {
    try {
      if (typeof window === 'undefined') return [];
      const raw = window.localStorage.getItem(CLEAN_AYAHS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((v): v is string => typeof v === 'string')
        : [];
    } catch {
      return [];
    }
  });
  const [compactNudgeDismissed, setCompactNudgeDismissed] = useState(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        window.localStorage.getItem(COMPACT_NUDGE_STORAGE_KEY) === '1'
      );
    } catch {
      return false;
    }
  });
  const [visualLayoutByAyah, setVisualLayoutByAyah] = useState<
    Record<number, AyahVisualLayout>
  >({});

  const setRailLengthPersisted = useCallback((next: 'compact' | 'full') => {
    setRailLength(next);
    try {
      window.localStorage.setItem(RAIL_LENGTH_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const dismissCompactNudge = useCallback(() => {
    setCompactNudgeDismissed(true);
    try {
      window.localStorage.setItem(COMPACT_NUDGE_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleAyahPracticed = useCallback(
    (
      practicedSurahId: number,
      ayahNumber: number,
      cleanWords: number,
      totalWords: number
    ) => {
      onAyahPracticed(practicedSurahId, ayahNumber, cleanWords, totalWords);
      if (totalWords > 0 && cleanWords >= totalWords) {
        const key = `${practicedSurahId}:${ayahNumber}`;
        setCleanAyahKeys((prev) => {
          if (prev.includes(key)) return prev;
          const next = [...prev, key];
          try {
            window.localStorage.setItem(CLEAN_AYAHS_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      }
    },
    [onAyahPracticed]
  );

  const handleWordTap = useCallback(
    (word: WordData, ayahNumber: number) => {
      const wordKey = `${surah.id}:${ayahNumber}:${word.i}`;
      const ayahState = practiceByAyahRef.current[ayahNumber];
      const isFlagged = Boolean(
        ayahState?.flaggedWords.some((item) => item.wordKey === wordKey)
      );
      if (isFlagged) {
        onPlayWord(surah.audioUrl, word.a0, word.a1, wordKey);
        setFocusedFlagKey(wordKey);
        if (focusedFlagTimerRef.current !== null) {
          window.clearTimeout(focusedFlagTimerRef.current);
        }
        focusedFlagTimerRef.current = window.setTimeout(() => {
          setFocusedFlagKey((prev) => (prev === wordKey ? null : prev));
          focusedFlagTimerRef.current = null;
        }, 2000);
        const chipEl = document.getElementById(`flag-${wordKey}`);
        chipEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
      }
      onInspectWord(word, ayahNumber);
    },
    [onInspectWord, onPlayWord, surah.audioUrl, surah.id]
  );

  useEffect(() => {
    return () => {
      if (focusedFlagTimerRef.current !== null) {
        window.clearTimeout(focusedFlagTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsCompactViewport(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    setActivePortionIdx(
      Math.min(initialPortionIndex, Math.max(0, surah.portions.length - 1))
    );
  }, [initialPortionIndex, surah.id, surah.portions.length]);

  const updatePortionScroll = useCallback(() => {
    const strip = portionStripRef.current;
    if (!strip) return;
    const maxScrollLeft = Math.max(0, strip.scrollWidth - strip.clientWidth);
    const next = {
      back: strip.scrollLeft > 4,
      forward: strip.scrollLeft < maxScrollLeft - 4,
    };
    setPortionScroll((current) =>
      current.back === next.back && current.forward === next.forward ? current : next
    );
  }, []);

  useEffect(() => {
    const strip = portionStripRef.current;
    if (!strip) return;
    const frame = window.requestAnimationFrame(updatePortionScroll);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updatePortionScroll) : null;
    observer?.observe(strip);
    window.addEventListener('resize', updatePortionScroll);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', updatePortionScroll);
    };
  }, [activePortionIdx, surah.id, surah.portions.length, updatePortionScroll]);

  useEffect(() => {
    const closeOptions = (event: PointerEvent) => {
      const options = optionsRef.current;
      if (options?.open && !options.contains(event.target as Node)) {
        options.open = false;
      }
    };
    const closeOptionsOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && optionsRef.current?.open) {
        optionsRef.current.open = false;
      }
    };
    document.addEventListener('pointerdown', closeOptions);
    document.addEventListener('keydown', closeOptionsOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOptions);
      document.removeEventListener('keydown', closeOptionsOnEscape);
    };
  }, []);

  const scrollPortionStrip = (direction: -1 | 1) => {
    const strip = portionStripRef.current;
    if (!strip) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    strip.scrollBy({
      left: direction * Math.max(180, strip.clientWidth * 0.72),
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  const selectPortion = (idx: number) => {
    setActivePortionIdx(idx);
    onPortionChange?.(idx);
  };

  const currentPortion = surah.portions[activePortionIdx] ?? surah.portions[0];
  const portionAyahs = currentPortion
    ? surah.ayahs.filter(
        (a) => a.n >= currentPortion.startAyah && a.n <= currentPortion.endAyah
      )
    : surah.ayahs;

  useLayoutEffect(() => {
    let cancelled = false;

    const measureAllLines = () => {
      if (cancelled) return;
      const next: Record<number, AyahVisualLayout> = {};
      for (const [ayahNumber, el] of ayahTextElsRef.current.entries()) {
        const layout = measureVisualWordLayout(el);
        if (layout) {
          next[ayahNumber] = layout;
        }
      }

      setVisualLayoutByAyah((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(next);
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => {
            const numKey = Number(k);
            return prev[numKey]?.signature === next[numKey].signature;
          })
        ) {
          return prev;
        }
        return next;
      });
    };

    measureAllLines();
    const rafId = window.requestAnimationFrame(measureAllLines);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        measureAllLines();
      });
      for (const el of ayahTextElsRef.current.values()) {
        observer.observe(el);
      }
    } else {
      window.addEventListener('resize', measureAllLines);
    }

    document.fonts?.ready.then(() => {
      if (!cancelled) {
        measureAllLines();
      }
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (observer) {
        observer.disconnect();
      } else {
        window.removeEventListener('resize', measureAllLines);
      }
    };
  }, [
    surah.id,
    activePortionIdx,
    settings.script,
    settings.fontScale,
    settings.showTajweedColors,
    portionAyahs.length,
  ]);

  const {
    timingsByAyah,
    practiceByAyah,
    activeWordMeta,
    subscribeLiveProgress,
    calibrating,
    calActiveKey,
    calVisitedCount,
    calError,
    guideMode,
    guideAyahNumber,
    guideWordKey,
    guideZoneIndex,
    guideSegmentIndices,
    togglePacer,
    handleRailPointerDown,
    handleRailPointerMove,
    handleRailPointerEnd,
    handleTextPointerDown,
    handleTextPointerMove,
    handleTextPointerEnd,
    clearAyahPractice,
    handleCalibrationDown,
    handleCalibrationMove,
    handleCalibrationEnd,
  } = useTajweedGlide({
    surahId: surah.id,
    ayahs: portionAyahs,
    script: settings.script,
    reciter: activeReciter,
    paceMultiplier: settings.paceMultiplier,
    hapticsEnabled: settings.hapticsEnabled,
    onCalibrated: (mult) => {
      onPaceChange(mult, true);
      setJustCalibrated(true);
    },
    onAyahPracticed: handleAyahPracticed,
    onTapWord: handleWordTap,
    subscribeAudioFrame,
    onStopAudio,
  });

  const isGliding = activeWordMeta.activeWordKey !== null;
  practiceByAyahRef.current = practiceByAyah;

  useEffect(() => {
    return subscribeLiveProgress((next) => {
      if (
        lastFilledKeyRef.current &&
        (!next.active || next.wordKey !== lastFilledKeyRef.current)
      ) {
        const prevEl = railFillRefs.current.get(lastFilledKeyRef.current);
        if (prevEl) {
          prevEl.style.transform = 'scaleX(0)';
        }
        lastFilledKeyRef.current = null;
      }
      if (next.active && next.wordKey) {
        const el = railFillRefs.current.get(next.wordKey);
        if (el) {
          const progressRatio = Math.min(1, Math.max(0, next.progressRatio));
          el.style.transform = `scaleX(${progressRatio})`;
          lastFilledKeyRef.current = next.wordKey;
        }
      }
    });
  }, [subscribeLiveProgress]);

  useEffect(() => {
    if (!focusAyahNumber) return;
    const target = document.getElementById(
      `glide-ayah-${surah.id}-${focusAyahNumber}`
    );
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusAyahNumber, surah.id, activePortionIdx]);

  const isIndopak = settings.script === 'indopak';
  const quranFontClass = isIndopak ? 'font-quran-indopak' : 'font-quran-uthmani';
  const calibrationWords = isIndopak
    ? CALIBRATION_WORDS_INDOPAK
    : CALIBRATION_WORDS_UTHMANI;
  const isDemoPlaying =
    guideMode === 'pacer' && guideAyahNumber === portionAyahs[0]?.n;

  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-4 pb-[max(2.5rem,calc(env(safe-area-inset-bottom)+1.5rem))] sm:pb-28">
      <section aria-label="Glide studio controls" className="glide-studio-toolbar">
        <div className="glide-toolbar-left">
          <div className="qari-select-shell">
            <Mic className="pointer-events-none hidden h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald)] min-[380px]:block" />
            <select
              aria-label="Reciter"
              title={activeReciter.paceHint}
              value={activeReciter.id}
              onChange={(event) => onReciterChange(event.target.value as ReciterId)}
              className="qari-select"
            >
              {RECITERS.map((reciter) => (
                <option key={reciter.id} value={reciter.id} title={`${reciter.name} — ${reciter.style}`}>
                  {reciter.shortName}
                </option>
              ))}
            </select>
            {isLoadingReciter ? (
              <Loader2 className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 animate-spin text-[var(--accent-emerald)]" />
            ) : (
              <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[var(--accent-emerald)]" />
            )}
          </div>

          <div className="pace-segmented" role="group" aria-label="Glide pace">
            {PACE_PRESETS.map((preset) => {
              const active = Math.abs(settings.paceMultiplier - preset.val) < 0.04;
              return (
                <button
                  key={preset.val}
                  type="button"
                  title={preset.title}
                  aria-pressed={active}
                  onClick={() => onPaceChange(preset.val, false)}
                  className={active ? 'is-active' : ''}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="glide-toolbar-right">
          <details ref={optionsRef}>
            <summary aria-label="Glide options" className="toolbar-ghost">
              <Settings2 className="h-3.5 w-3.5" />
              <span className="hidden min-[380px]:inline">Options</span>
              <ChevronDown className="hidden h-3 w-3 min-[380px]:inline" />
            </summary>
            <div className="glide-options-popover">
              <div className="glide-option-row">
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">Spotlight</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Dim upcoming letters during guidance
                  </div>
                </div>
                <button
                  type="button"
                  aria-pressed={settings.spotlightReveal}
                  onClick={onToggleSpotlightReveal}
                  className={`glide-option-toggle ${settings.spotlightReveal ? 'is-active' : ''}`}
                >
                  {settings.spotlightReveal ? 'On' : 'Off'}
                </button>
              </div>

              <div className="glide-option-row">
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">Rail Size</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Short ayahs use a line-matched width
                  </div>
                </div>
                <div className="glide-option-segmented" role="group" aria-label="Rail size">
                  <button
                    type="button"
                    aria-pressed={railLength === 'compact'}
                    title="Lower-profile glide rail"
                    onClick={() => setRailLengthPersisted('compact')}
                    className={railLength === 'compact' ? 'is-active' : ''}
                  >
                    Compact
                  </button>
                  <button
                    type="button"
                    aria-pressed={railLength === 'full'}
                    title="Larger touch rail"
                    onClick={() => setRailLengthPersisted('full')}
                    className={railLength === 'full' ? 'is-active' : ''}
                  >
                    Full
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (optionsRef.current) optionsRef.current.open = false;
                  setJustCalibrated(false);
                  setCalibrationModalOpen(true);
                }}
                className="glide-option-action"
              >
                <Gauge className="h-3.5 w-3.5" />
                <span>{settings.calibrated ? 'Recalibrate Pace' : 'Calibrate Pace'}</span>
                <span className="ml-auto text-[10px] text-[var(--text-muted)]">10 sec</span>
              </button>

              <div className="border-t border-[var(--border-subtle)] pt-3">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Tajweed legend
                </div>
                <div className="glide-legend">
                  <span>
                    <span className="glide-legend-dot bg-[var(--tajweed-madd)]" />
                    Madd · 2 / 4–5 / 6 counts
                  </span>
                  <span>
                    <span className="glide-legend-dot bg-[var(--tajweed-ghunnah)]" />
                    Ghunnah / Ikhfa / Iqlab · 2 counts
                  </span>
                  <span>
                    <span className="glide-legend-dot bg-[var(--tajweed-izhar)]" />
                    Izhar Halqi · crisp, no hold
                  </span>
                  <span>
                    <span className="glide-legend-dot bg-[var(--tajweed-qalqalah)]" />
                    Qalqalah · bounce
                  </span>
                  <span>
                    <span className="glide-legend-dot bg-[var(--tajweed-takhfeem)]" />
                    Tafkheem · heavy, full-mouth
                  </span>
                </div>
              </div>
            </div>
          </details>

          <button
            type="button"
            aria-label={isDemoPlaying ? 'Stop demo' : 'Watch demo'}
            disabled={portionAyahs.length === 0}
            onClick={() => togglePacer(portionAyahs[0])}
            className="toolbar-demo"
          >
            {isDemoPlaying ? (
              <Square className="h-3 w-3 fill-current" />
            ) : (
              <Play className="h-3 w-3 fill-current" />
            )}
            <span className="hidden sm:inline">{isDemoPlaying ? 'Stop demo' : 'Watch demo'}</span>
          </button>
        </div>
      </section>

      {surah.portions.length > 1 ? (
        <section aria-label="Thematic portions" className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
            <span>Thematic Portions ({surah.portions.length})</span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label="Scroll portions backward"
                title="Previous portions"
                disabled={!portionScroll.back}
                onClick={() => scrollPortionStrip(-1)}
                className="portion-scroll-btn"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Scroll portions forward"
                title="Next portions"
                disabled={!portionScroll.forward}
                onClick={() => scrollPortionStrip(1)}
                className="portion-scroll-btn"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="portion-strip-wrap">
            <div ref={portionStripRef} onScroll={updatePortionScroll} className="portion-strip">
              {surah.portions.map((portion, idx) => (
                <button
                  key={portion.rukuNo}
                  type="button"
                  onClick={() => selectPortion(idx)}
                  className={`portion-pill ${idx === activePortionIdx ? 'is-active' : ''}`}
                >
                  Part {portion.rukuNo} ({portion.startAyah}–{portion.endAyah})
                </button>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {reciterError ? (
        <div className="rounded-2xl border border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent-amber)]">
          {reciterError}
        </div>
      ) : null}

      {audioError ? (
        <div className="rounded-2xl border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent-rose)]">
          {audioError}
        </div>
      ) : null}

      {/* Ayah Glide Cards */}
      <section className="space-y-4">
        {railLength === 'full' &&
        !compactNudgeDismissed &&
        cleanAyahKeys.length >= 3 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 p-3.5 text-xs shadow-xs sm:p-4">
            <div className="min-w-0 space-y-0.5">
              <div className="font-bold text-[var(--text-primary)]">
                3 ayahs clean! Prefer a lower-profile rail?
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Compact keeps the same line-matched rhythm track with a smaller touch area.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRailLengthPersisted('compact');
                  dismissCompactNudge();
                }}
                className="rounded-xl bg-[var(--accent-emerald)] px-3 py-1.5 text-[11px] font-bold text-[var(--accent-emerald-fg)] transition hover:opacity-90"
              >
                Use Compact
              </button>
              <button
                type="button"
                onClick={dismissCompactNudge}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Keep Full
              </button>
              <button
                type="button"
                onClick={dismissCompactNudge}
                aria-label="Dismiss compact rail suggestion"
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}

        {portionAyahs.map((ayah) => {
          const ayahState = practiceByAyah[ayah.n];
          const ayahEntries = timingsByAyah.get(ayah.n) ?? [];
          const ayahAudioKey = `ayah:${surah.id}:${ayah.n}`;
          const isPlayingThisAyah = playingKey === ayahAudioKey;
          const isPacingThisAyah = guideMode === 'pacer' && guideAyahNumber === ayah.n;
          const isGuidingThisAyah = guideAyahNumber === ayah.n;
          const isAnyGlidingOnAyah = activeWordMeta.ayahNumber === ayah.n;
          const isSpotlightAyah =
            settings.spotlightReveal && (isPlayingThisAyah || isPacingThisAyah);
          const activeGlideWordIndex = activeWordMeta.activeWordKey
            ? Number(activeWordMeta.activeWordKey.split(':')[2]) || 0
            : 0;
          const activeGuideWordKey =
            guideAyahNumber === ayah.n
              ? guideWordKey
              : isPlayingThisAyah && activeWordKey?.startsWith(`${surah.id}:${ayah.n}:`)
                ? activeWordKey
                : null;
          const activeGuideWordIndex = activeGuideWordKey
            ? Number(activeGuideWordKey.split(':')[2]) || 0
            : 0;

          const ayahLayout = visualLayoutByAyah[ayah.n];
          const rows = sliceEntriesByLineCounts(
            ayahEntries,
            ayahLayout?.counts,
            isCompactViewport ? 6 : 12
          );
          const tajweedSpotCount = ayahState?.tajweedTotal ?? 0;
          const steadyCount = ayahState
            ? tajweedSpotCount > 0
              ? ayahState.tajweedClean
              : ayahState.cleanCount
            : 0;
          const steadyTotal = ayahState
            ? tajweedSpotCount > 0
              ? tajweedSpotCount
              : ayahState.totalCount
            : 0;
          const isFullySteady = Boolean(
            ayahState?.visitedCount && steadyTotal > 0 && steadyCount === steadyTotal
          );

          const renderTextWord = (entry: WordTimingEntry) => {
            const { word, wordKey, profile } = entry;
            const isGlideActive = activeWordMeta.activeWordKey === wordKey;
            const isGuideActive = guideWordKey === wordKey;
            const isAudioActive =
              activeWordKey === wordKey ||
              (guideMode === 'qari' && isGuideActive);
            const isWordUnrecited =
              isSpotlightAyah && !isGlideActive && word.i > activeGuideWordIndex;
            const isWordUpcomingOnGlide =
              isAnyGlidingOnAyah && !isGlideActive && word.i > activeGlideWordIndex;
            const wordResult = ayahState?.resultsByWordKey[wordKey];
            const isMistake = Boolean(wordResult && wordResult.status !== 'clean');

            const activeZoneObj =
              isGlideActive && activeWordMeta.activeZoneIndex !== null
                ? entry.zones[activeWordMeta.activeZoneIndex]
                : isGuideActive && guideZoneIndex !== null
                  ? entry.zones[guideZoneIndex]
                  : undefined;
            const activeZoneIdx = isGlideActive
              ? activeWordMeta.activeZoneIndex
              : isGuideActive
                ? guideZoneIndex
                : null;
            const glideEmerald =
              !activeWordMeta.isOverheld &&
              (activeWordMeta.wordCompleted ||
                Boolean(activeZoneObj?.isTajweedZone && activeWordMeta.zoneReached));
            const isWordHighlighted = isGlideActive || isGuideActive || isAudioActive;
            const isOverheldForWord = isGlideActive && activeWordMeta.isOverheld;
            const allowMotion = settings.tajweedMotionEffects && !isOverheldForWord;
            const motionKind =
              isWordHighlighted && !isOverheldForWord
                ? getTajweedMotionKind(activeZoneObj?.rule) ??
                  (activeZoneIdx === null && profile.cue === 'qalqalah'
                    ? 'qalqalah'
                    : null)
                : null;
            const motionClass = !allowMotion
              ? ''
              : motionKind === 'qalqalah'
                ? 'zuq-qalqalah-vibrate'
                : motionKind === 'takhfeem'
                  ? 'zuq-takhfeem-swell'
                  : motionKind === 'madd'
                    ? 'zuq-madd-spread'
                    : motionKind === 'ghunnah'
                      ? 'zuq-ghunnah-spread'
                      : motionKind === 'izhar'
                        ? 'zuq-izhar-crisp'
                        : '';
            const holdMs = Math.max(
              450,
              Math.min(2800, activeZoneObj?.expectedMs ?? entry.expectedMs)
            );
            const holdStyle =
              allowMotion && (motionKind === 'madd' || motionKind === 'ghunnah')
                ? ({ '--zuq-hold-ms': `${holdMs}ms` } as CSSProperties)
                : undefined;
            const scaleFallback = motionClass ? '' : ' scale-[1.03]';

            let stateClass = '';
            if (isGlideActive) {
              stateClass = activeWordMeta.isOverheld
                ? 'bg-[var(--accent-rose-soft)] scale-[1.03]'
                : glideEmerald
                  ? `bg-[var(--accent-emerald-soft)]${scaleFallback}`
                  : `bg-[var(--accent-amber-soft)]${scaleFallback}`;
            } else if (isGuideActive || isAudioActive) {
              stateClass = isSpotlightAyah
                ? ''
                : isAnyGlidingOnAyah
                  ? 'bg-[var(--accent-gold)]/12'
                  : motionKind === 'qalqalah'
                    ? 'bg-[color-mix(in_srgb,var(--tajweed-qalqalah)_16%,transparent)]'
                    : motionKind === 'takhfeem'
                      ? 'bg-[color-mix(in_srgb,var(--tajweed-takhfeem)_16%,transparent)]'
                      : motionKind === 'madd'
                        ? 'bg-[color-mix(in_srgb,var(--tajweed-madd-permissible)_14%,transparent)]'
                        : motionKind === 'ghunnah'
                          ? 'bg-[color-mix(in_srgb,var(--tajweed-ghunnah)_14%,transparent)]'
                          : motionKind === 'izhar'
                            ? 'bg-[color-mix(in_srgb,var(--tajweed-izhar)_14%,transparent)]'
                            : 'bg-[var(--accent-emerald-soft)] scale-[1.03]';
            } else if (isMistake) {
              stateClass = 'zuq-mistake';
            } else if (wordResult?.status === 'clean') {
              stateClass = 'bg-[var(--accent-emerald-soft)]/70';
            }

            const activeSegments = isGlideActive
              ? activeWordMeta.activeSegmentIndices
              : isGuideActive
                ? guideSegmentIndices
                : undefined;
            const bounceZoneIdx =
              isGlideActive && activeWordMeta.qalqalahBounced
                ? activeZoneIdx
                : null;

            return (
              <span
                key={word.i}
                data-word-key={wordKey}
                style={holdStyle}
                className={`relative inline-flex cursor-pointer items-center rounded-xl px-1.5 py-0.5 transition-[background-color,transform,opacity] ${
                  isWordUnrecited ? 'zuq-unrecited ' : ''
                }${isWordUpcomingOnGlide ? 'zuq-upcoming ' : ''}${motionClass} ${stateClass}`}
              >
                <span
                  className={`whitespace-pre ${
                    isIndopak && endsWithIndopakWaqf(word.ti || word.t)
                      ? 'pe-[0.2em]'
                      : ''
                  }`}
                >
                  <ArabicWord
                    word={word}
                    script={settings.script}
                    showTajweedColors={settings.showTajweedColors}
                    zones={entry.zones}
                    activeZoneIndex={activeZoneIdx}
                    bounceZoneIndex={bounceZoneIdx}
                    activeSegmentIndices={activeSegments}
                    activeHighlightColor={activeZoneObj?.colorVar}
                    highlightPronunciation={isWordHighlighted}
                    dimUpcomingZones={
                      isSpotlightAyah && !isGlideActive && isGuideActive
                    }
                    showActiveBg={false}
                    suppressMotion={!allowMotion}
                  />
                </span>
              </span>
            );
          };

          const renderRailCell = (
            entry: WordTimingEntry,
            options?: { alignedStyle?: CSSProperties }
          ) => {
            const { word, wordKey, profile, expectedMs } = entry;
            const isGlideActive = activeWordMeta.activeWordKey === wordKey;
            const isGuideActive = guideWordKey === wordKey;
            const isAudioActive =
              activeWordKey === wordKey ||
              (guideMode === 'qari' && isGuideActive);
            const wordResult = ayahState?.resultsByWordKey[wordKey];
            const isMistake = Boolean(wordResult && wordResult.status !== 'clean');

            const activeZoneObj =
              isGlideActive && activeWordMeta.activeZoneIndex !== null
                ? entry.zones[activeWordMeta.activeZoneIndex]
                : isGuideActive && guideZoneIndex !== null
                  ? entry.zones[guideZoneIndex]
                  : undefined;
            const railEmerald =
              !activeWordMeta.isOverheld &&
              (activeWordMeta.wordCompleted ||
                Boolean(activeZoneObj?.isTajweedZone && activeWordMeta.zoneReached));
            const needsQalqalahFlick =
              isGlideActive &&
              !activeWordMeta.isOverheld &&
              !activeWordMeta.qalqalahBounced &&
              (Boolean(activeZoneObj?.requiresBounce) ||
                (activeWordMeta.activeZoneIndex === null && profile.cue === 'qalqalah'));
            const thumbDotColorClass = activeWordMeta.isOverheld
              ? 'bg-[var(--accent-rose)]'
              : needsQalqalahFlick || activeZoneObj?.requiresBounce
                ? 'bg-[var(--tajweed-qalqalah)]'
                : railEmerald
                  ? 'bg-[var(--accent-emerald)]'
                  : 'bg-[var(--accent-amber)]';

            const showLiveFill = isGlideActive || isGuideActive || isAudioActive;
            const liveFillBgClass = isGlideActive
              ? activeWordMeta.isOverheld
                ? 'bg-[var(--accent-rose)]/30'
                : railEmerald
                  ? 'bg-[var(--accent-emerald)]/30'
                  : 'bg-[var(--accent-amber)]/30'
              : isAnyGlidingOnAyah
                ? 'bg-[var(--accent-gold)]/25'
                : 'bg-[var(--accent-emerald)]/25';

            const activeSemanticZone =
              activeZoneObj &&
              (activeZoneObj.isTajweedZone || activeZoneObj.rule === 'takhfeem') &&
              !activeWordMeta.isOverheld &&
              !railEmerald
                ? activeZoneObj
                : null;
            const rhythmZones = entry.zones.filter(
              (zone) => zone.isTajweedZone || zone.rule === 'takhfeem'
            );
            const hasRhythmCue = profile.isTajweedJudged || rhythmZones.length > 0;
            const segmentClasses = [
              'rail-segment',
              options?.alignedStyle ? 'is-aligned' : '',
              hasRhythmCue ? 'has-rhythm' : '',
              wordResult?.status === 'clean' ? 'is-done' : '',
              isMistake ? 'is-mistake' : '',
              showLiveFill ? 'is-active' : '',
              isGlideActive && activeWordMeta.isOverheld ? 'is-overheld' : '',
              needsQalqalahFlick ? 'needs-bounce' : '',
              isGlideActive && railEmerald ? 'is-ready' : '',
              isGlideActive ? 'zuq-cell-enter' : '',
            ]
              .filter(Boolean)
              .join(' ');
            const segmentStyle = {
              ...(options?.alignedStyle ?? {
                flexGrow: Math.max(1, expectedMs),
                flexBasis: 0,
              }),
              '--rail-rule-color': profile.cueColorVar,
            } as CSSProperties;

            return (
              <div
                key={word.i}
                data-rail-word-key={wordKey}
                style={segmentStyle}
                className={segmentClasses}
              >
                {showLiveFill ? (
                  <span
                    ref={(el) => {
                      if (el) {
                        railFillRefs.current.set(wordKey, el);
                      } else {
                        railFillRefs.current.delete(wordKey);
                      }
                    }}
                    aria-hidden="true"
                    style={{ transform: 'scaleX(0)' }}
                    className={`pointer-events-none absolute inset-y-0 right-0 z-0 w-full origin-right transition-colors will-change-transform ${liveFillBgClass}`}
                  />
                ) : wordResult?.status === 'clean' ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 z-0 w-full bg-[var(--accent-emerald-soft)]/85"
                  />
                ) : null}

                {activeSemanticZone ? (
                  <span
                    aria-hidden="true"
                    style={{
                      right: `${activeSemanticZone.startFraction * 100}%`,
                      width: `${Math.max(
                        8,
                        (activeSemanticZone.endFraction - activeSemanticZone.startFraction) * 100
                      )}%`,
                      backgroundColor: activeSemanticZone.colorVar,
                    }}
                    className="pointer-events-none absolute inset-y-0 z-0 opacity-30"
                  />
                ) : null}

                {!showLiveFill && profile.isTajweedJudged && profile.targetCounts === 2 ? (
                  <span className="rail-beat-dots" aria-label="Hold 2 counts">
                    <span className="rail-beat-dot" />
                    <span className="rail-beat-dot" />
                  </span>
                ) : !showLiveFill && profile.isTajweedJudged && profile.countBadge ? (
                  <span className="rail-count seg-count" aria-label={profile.shortHint}>
                    {profile.countBadge.replace('-', '–')}
                  </span>
                ) : !showLiveFill && rhythmZones.length > 0 ? (
                  <span
                    className="rail-beat-dot"
                    style={{ backgroundColor: rhythmZones[0].colorVar }}
                    aria-hidden="true"
                  />
                ) : null}

                {isGlideActive ? (
                  <span
                    aria-hidden="true"
                    className={`rail-thumb ${thumbDotColorClass}`}
                  />
                ) : isGuideActive || isAudioActive ? (
                  <span
                    aria-hidden="true"
                    className={`rail-thumb ${
                      isAnyGlidingOnAyah
                        ? 'bg-[var(--accent-gold)]'
                        : 'bg-[var(--accent-emerald)]'
                    }`}
                  />
                ) : null}
              </div>
            );
          };

          return (
            <article
              key={ayah.n}
              id={`glide-ayah-${surah.id}-${ayah.n}`}
              className={`ayah-card ${
                focusAyahNumber === ayah.n ||
                isGuidingThisAyah ||
                isAnyGlidingOnAyah ||
                isPlayingThisAyah
                  ? 'is-reading'
                  : ''
              }`}
            >
              <div className="flex flex-nowrap items-center justify-between gap-2 pb-3">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span
                    className={`shrink-0 px-1 text-xs font-bold tabular-nums transition ${
                      focusAyahNumber === ayah.n || isGuidingThisAyah || isAnyGlidingOnAyah
                        ? 'text-[var(--accent-emerald)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {surah.id}:{ayah.n}
                  </span>
                  {ayahState && ayahState.visitedCount > 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                      {ayahState.flaggedWords.length > 0 ? (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
                          <span className="hidden text-[var(--accent-amber)] sm:inline">
                            {ayahState.flaggedWords.length} Tajweed to polish
                          </span>
                          <span className="text-[var(--accent-amber)] sm:hidden">
                            {ayahState.flaggedWords.length} to polish
                          </span>
                        </>
                      ) : isFullySteady ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                          <span className="text-[var(--accent-emerald)]">
                            {steadyCount}/{steadyTotal} {tajweedSpotCount > 0 ? 'Tajweed steady' : 'steady'}
                          </span>
                        </>
                      ) : (
                        <span className="text-[var(--text-muted)]">
                          {steadyCount}/{steadyTotal} {tajweedSpotCount > 0 ? 'Tajweed steady' : 'steady'}
                        </span>
                      )}
                    </span>
                  ) : null}
                  {isGuidingThisAyah ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-gold)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--accent-gold)]">
                      {guideMode === 'qari'
                        ? 'Qari synced · glide rail to shadow'
                        : 'Silent pacer · glide rail to shadow'}
                    </span>
                  ) : null}
                </div>

                <div className="ayah-actions">
                  <button
                    type="button"
                    onClick={() => togglePacer(ayah)}
                    title="Visual Shadow Pacer at the reciter's Tajweed rhythm"
                    className={`ayah-action-btn ${isPacingThisAyah ? 'is-active' : ''}`}
                  >
                    {isPacingThisAyah ? (
                      <Square className="h-3 w-3 fill-current" />
                    ) : (
                      <Play className="h-3 w-3 fill-current" />
                    )}
                    <span>{isPacingThisAyah ? 'Stop Pacer' : 'Pacer'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      isPlayingThisAyah
                        ? onStopAudio()
                        : onPlayAyah(surah.audioUrl, surah.id, ayah)
                    }
                    className={`ayah-action-btn ${isPlayingThisAyah ? 'is-active' : ''}`}
                  >
                    {isPlayingThisAyah && isLoadingAudio ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : isPlayingThisAyah ? (
                      <Square className="h-3 w-3 fill-current" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                    <span>{isPlayingThisAyah ? 'Stop' : 'Qari'}</span>
                  </button>

                  {ayahState ? (
                    <button
                      type="button"
                      onClick={() => clearAyahPractice(ayah.n)}
                      aria-label="Reset ayah practice"
                      className="ayah-action-btn ayah-action-icon"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {ayah.n === surah.ayahs[0]?.n ? (
                <p className="mb-2 inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <Hand className="h-3 w-3" />
                  Glide right → left on the rail as you recite.
                </p>
              ) : null}

              {/* Interleaved Arabic Lines + Dedicated 1D RTL Glide Rails */}
              <div className="relative mt-2 space-y-3">
                  {/* Hidden flat measuring copy (keeps line-wrap measurement stable without duplicate hit targets) */}
                  <div
                    ref={(el) => {
                      if (el) {
                        ayahTextElsRef.current.set(ayah.n, el);
                      } else {
                        ayahTextElsRef.current.delete(ayah.n);
                      }
                    }}
                    dir="rtl"
                    aria-hidden="true"
                    className={`glide-text-surface ${quranFontClass} ${GLIDE_FONT_SIZE_CLASS[settings.fontScale]} invisible pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-baseline gap-x-2 gap-y-2 py-2`}
                  >
                    {ayahEntries.map((entry) => (
                      <span
                        key={`measure-${entry.word.i}`}
                        data-measure-word={entry.wordKey}
                        className="relative inline-flex items-center rounded-xl px-1.5 py-0.5"
                      >
                        <span
                          className={`whitespace-pre ${
                            isIndopak && endsWithIndopakWaqf(entry.word.ti || entry.word.t)
                              ? 'pe-[0.2em]'
                              : ''
                          }`}
                        >
                          <ArabicWord
                            word={entry.word}
                            script={settings.script}
                            showTajweedColors={settings.showTajweedColors}
                            zones={entry.zones}
                          />
                        </span>
                      </span>
                    ))}
                    <AyahRosette number={ayah.n} />
                  </div>

                  {rows.map((rowEntries, rowIdx) => (
                    <div key={`line-pair-${ayah.n}-${rowIdx}`} className="glide-line-pair space-y-2">
                      <div
                        dir="rtl"
                        onPointerDown={handleTextPointerDown}
                        onPointerMove={handleTextPointerMove}
                        onPointerUp={handleTextPointerEnd}
                        onPointerCancel={handleTextPointerEnd}
                        className={`glide-text-surface ${quranFontClass} ${
                          settings.showTajweedColors ? 'tajweed-active' : ''
                        } ${
                          isSpotlightAyah ? 'zuq-spotlight-ayah' : ''
                        } flex flex-wrap items-baseline gap-x-2 gap-y-2 py-2 ${GLIDE_FONT_SIZE_CLASS[settings.fontScale]}`}
                      >
                        {rowEntries.map((entry) => renderTextWord(entry))}
                        {rowIdx === rows.length - 1 ? <AyahRosette number={ayah.n} /> : null}
                      </div>

                      {(() => {
                        const rowWordMetrics = ayahLayout
                          ? rowEntries
                              .map((entry) => ayahLayout.wordsByKey[entry.wordKey])
                              .filter((metric): metric is WordBoxMetric => Boolean(metric))
                          : [];
                        const canAlignExactly =
                          ayahLayout != null &&
                          rowWordMetrics.length === rowEntries.length &&
                          ayahLayout.containerWidth > 0;
                        const firstWordLeft =
                          rowWordMetrics.length > 0
                            ? Math.min(...rowWordMetrics.map((metric) => metric.left))
                            : 0;
                        const rowContentLeft = firstWordLeft;
                        const rowContentWidth = ayahLayout
                          ? Math.max(1, ayahLayout.containerWidth - rowContentLeft)
                          : 0;
                        const railAriaLabel =
                          rows.length > 1
                            ? `Tajweed glide rail for ayah ${ayah.n}, row ${rowIdx + 1}`
                            : `Tajweed glide rail for ayah ${ayah.n}`;
                        const railClass = `glide-surface tactile-rail ${
                          railLength === 'compact' ? 'is-compact' : ''
                        }`;

                        return canAlignExactly ? (
                          <div
                            dir="rtl"
                            aria-label={railAriaLabel}
                            onPointerDown={handleRailPointerDown}
                            onPointerMove={handleRailPointerMove}
                            onPointerUp={handleRailPointerEnd}
                            onPointerCancel={handleRailPointerEnd}
                            className={railClass}
                            style={{ width: `${rowContentWidth}px` }}
                          >
                            {rowEntries.map((entry) => {
                              const metric = ayahLayout.wordsByKey[entry.wordKey];
                              return renderRailCell(entry, {
                                alignedStyle: {
                                  left: `${Math.max(1, metric.left - rowContentLeft)}px`,
                                  width: `${Math.max(24, metric.width)}px`,
                                },
                              });
                            })}
                          </div>
                        ) : (
                          <div
                            dir="rtl"
                            aria-label={railAriaLabel}
                            onPointerDown={handleRailPointerDown}
                            onPointerMove={handleRailPointerMove}
                            onPointerUp={handleRailPointerEnd}
                            onPointerCancel={handleRailPointerEnd}
                            className={railClass}
                          >
                            {rowEntries.map((entry) => renderRailCell(entry))}
                          </div>
                        );
                      })()}
                    </div>
                  ))}
              </div>

              <p className="mt-3 border-t border-[var(--border-subtle)] pt-3 text-sm leading-relaxed text-[var(--text-primary)] sm:text-[15px]">
                {ayah.ro}
              </p>

              {/* Review Bar for Flagged Tajweed Words */}
              {!isGliding && ayahState && ayahState.flaggedWords.length > 0 ? (
                <div className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-rose)]">
                    Tap a red word to hear {activeReciter.shortName} and see the mistake
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ayahState.flaggedWords.map((item) => {
                      const primaryMissed = item.missedZones?.[0];
                      const rulesList = item.rules.length > 0 ? item.rules : item.word.r;
                      const ruleLabels = rulesList
                        .slice(0, 2)
                        .map((rk) => getRuleInfo(rk).label)
                        .join(' + ');
                      const isPlayingWord = playingKey === item.wordKey;
                      const isFocusedChip = focusedFlagKey === item.wordKey;

                      return (
                        <div
                          key={item.wordKey}
                          id={`flag-${item.wordKey}`}
                          className={`inline-flex items-center gap-1 rounded-xl border bg-[var(--bg-surface)] p-1 pr-1.5 transition ${
                            isFocusedChip
                              ? 'border-[var(--accent-rose)] ring-2 ring-[var(--accent-rose)] shadow-sm'
                              : 'border-[var(--border-subtle)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onPlayWord(
                                surah.audioUrl,
                                item.word.a0,
                                item.word.a1,
                                item.wordKey
                              )
                            }
                            className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                          >
                            <Volume2
                              className={`h-3.5 w-3.5 ${
                                isPlayingWord
                                  ? 'text-[var(--accent-emerald)]'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            />
                            <span className={`${quranFontClass} text-lg`}>
                              {sanitizeArabicDisplay(
                                isIndopak ? item.word.ti || item.word.t : item.word.t
                              ).trim()}
                            </span>
                            <span className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                              {primaryMissed ? (
                                primaryMissed.issue === 'qalqalah_bounce' ? (
                                  <>
                                    Add a light upward Qalqalah bounce on{' '}
                                    <span dir="rtl" className={`arabic-chip-token ${quranFontClass} text-sm text-[var(--text-primary)]`}>
                                      {primaryMissed.text}
                                    </span>
                                  </>
                                ) : primaryMissed.issue === 'izhar_overheld' ? (
                                  <>
                                    Keep{' '}
                                    <span dir="rtl" className={`arabic-chip-token ${quranFontClass} text-sm text-[var(--text-primary)]`}>
                                      {primaryMissed.text}
                                    </span>{' '}
                                    crisp — move on without a nasal hold
                                  </>
                                ) : primaryMissed.issue === 'overheld' ? (
                                  <>
                                    {getTimingCoachingCue(
                                      primaryMissed.actualMs,
                                      primaryMissed.expectedMs,
                                      primaryMissed.targetCounts,
                                      'overheld'
                                    )}{' '}
                                    on{' '}
                                    <span dir="rtl" className={`arabic-chip-token ${quranFontClass} text-sm text-[var(--text-primary)]`}>
                                      {primaryMissed.text}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    {getTimingCoachingCue(
                                      primaryMissed.actualMs,
                                      primaryMissed.expectedMs,
                                      primaryMissed.targetCounts,
                                      'rushed'
                                    )}{' '}
                                    on{' '}
                                    <span dir="rtl" className={`arabic-chip-token ${quranFontClass} text-sm text-[var(--text-primary)]`}>
                                      {primaryMissed.text}
                                    </span>{' '}
                                    · hold {getRuleInfo(primaryMissed.rule).label} longer
                                  </>
                                )
                              ) : (
                                <>
                                  {ruleLabels || 'Tajweed hold'} ·{' '}
                                  {getTimingCoachingCue(
                                    item.actualMs,
                                    item.expectedMs,
                                    item.targetCounts,
                                    item.status === 'rushed' ? 'rushed' : 'overheld'
                                  )}
                                  {item.targetCounts > 0
                                    ? ` · aim for ${item.targetCounts} counts`
                                    : ''}
                                </>
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onInspectWord(item.word, ayah.n)}
                            aria-label="Open cluster drill for word"
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-emerald-soft)] px-2 py-1 text-[10px] font-bold text-[var(--accent-emerald)] hover:opacity-90"
                          >
                            <Info className="h-3 w-3" />
                            <span>Drill</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </article>
          );
        })}
      </section>

      {/* Fixed Floating Coaching Pill (zero layout shift, isolated 60fps updates) */}
      <GlideLivePill
        script={settings.script}
        subscribeLiveProgress={subscribeLiveProgress}
      />

      <GlideCalibrationModal
        open={calibrationModalOpen}
        onClose={() => {
          setCalibrationModalOpen(false);
          setJustCalibrated(false);
        }}
        onSkip={() => {
          setCalibrationModalOpen(false);
          setJustCalibrated(false);
          onDismissCalibration();
        }}
        script={settings.script}
        activeReciter={activeReciter}
        calibrationWords={calibrationWords}
        calibrating={calibrating}
        calActiveKey={calActiveKey}
        calVisitedCount={calVisitedCount}
        calError={calError}
        calibrated={settings.calibrated}
        justCalibrated={justCalibrated}
        paceMultiplier={settings.paceMultiplier}
        onPointerDown={handleCalibrationDown}
        onPointerMove={handleCalibrationMove}
        onPointerUp={handleCalibrationEnd}
      />
    </main>
  );
}
