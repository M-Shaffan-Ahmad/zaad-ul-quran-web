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
  Gauge,
  Hand,
  Info,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { ArabicWord } from './ArabicWord';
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

const GLIDE_COACH_STORAGE_KEY = 'zuq-glide-coach-v1';
const RAIL_LENGTH_STORAGE_KEY = 'zuq-rail-length-v1';
const CLEAN_AYAHS_STORAGE_KEY = 'zuq-glide-clean-ayahs-v1';
const COMPACT_NUDGE_STORAGE_KEY = 'zuq-compact-rail-nudge-v1';

const PACE_PRESETS = [
  { label: '0.75× Slower', val: 0.75 },
  { label: '1.0× Match Qari', val: 1.0 },
  { label: '1.25× Faster', val: 1.25 },
];

const GLIDE_FONT_SIZE_CLASS: Record<SettingsState['fontScale'], string> = {
  sm: 'text-[26px] leading-[2.15] sm:text-[30px]',
  md: 'text-[32px] leading-[2.2] sm:text-[36px]',
  lg: 'text-[38px] leading-[2.3] sm:text-[42px]',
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
      statusText = `${zoneRuleInfo?.label ?? 'Hold'} complete — glide ← across word`;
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
        className={`rounded-2xl border bg-[var(--bg-elevated)]/95 px-3.5 py-2.5 shadow-lg backdrop-blur-md transition-colors sm:px-4 sm:py-3 ${
          isOverheld
            ? 'border-[var(--accent-rose)]'
            : isQalqalahActive
              ? 'border-[var(--tajweed-qalqalah)]'
              : isTakhfeemActive
                ? 'border-[var(--tajweed-takhfeem)]'
                : isEmeraldReady
                  ? 'border-[var(--accent-emerald)]'
                  : 'border-[var(--border-strong)]'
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
  const [mobileSetupOpen, setMobileSetupOpen] = useState(false);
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
  const railFillRefs = useRef<Map<string, HTMLSpanElement>>(new Map());
  const lastFilledKeyRef = useRef<string | null>(null);
  const practiceByAyahRef = useRef<Record<number, AyahPracticeState>>({});
  const focusedFlagTimerRef = useRef<number | null>(null);
  const [focusedFlagKey, setFocusedFlagKey] = useState<string | null>(null);
  const [coachDismissed, setCoachDismissed] = useState(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        window.localStorage.getItem(GLIDE_COACH_STORAGE_KEY) === '1'
      );
    } catch {
      return false;
    }
  });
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

  const toggleRailLength = useCallback(() => {
    setRailLength((prev) => {
      const next = prev === 'compact' ? 'full' : 'compact';
      try {
        window.localStorage.setItem(RAIL_LENGTH_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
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

  const dismissCoach = useCallback(() => {
    setCoachDismissed(true);
    try {
      window.localStorage.setItem(GLIDE_COACH_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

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
  const paceLabel =
    Math.abs(settings.paceMultiplier - 1.0) < 0.03
      ? '1.0× Match Qari'
      : `${settings.paceMultiplier.toFixed(2)}× Pace`;

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-5 pb-[max(2.5rem,calc(env(safe-area-inset-bottom)+1.5rem))] sm:pb-28">
      {/* Reciter & Pace Sync Card */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-xs sm:p-5">
        <div className="flex items-center justify-between gap-2 sm:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]">
              <Hand className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <span className="truncate">{activeReciter.shortName}</span>
                <span className="text-[var(--text-muted)]">·</span>
                <span className="shrink-0 text-[var(--accent-emerald)]">{paceLabel}</span>
                {isLoadingReciter ? (
                  <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[var(--accent-emerald)]" />
                ) : null}
              </div>
              <p className="truncate text-[11px] text-[var(--text-muted)]">
                Glide rail under each ayah · Tap word to drill
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-expanded={mobileSetupOpen}
            onClick={() => setMobileSetupOpen((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
          >
            <span>{mobileSetupOpen ? 'Hide' : 'Setup'}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform ${
                mobileSetupOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        <div
          className={
            mobileSetupOpen
              ? 'mt-3.5 border-t border-[var(--border-subtle)] pt-3.5 sm:mt-0 sm:border-t-0 sm:pt-0'
              : 'hidden sm:block'
          }
        >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-emerald-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-emerald)]">
              <Hand className="h-3.5 w-3.5" />
              <span>Silent Finger-Glide Tajweed Coach</span>
            </div>
            <h2 className="text-base font-extrabold text-[var(--text-primary)] sm:text-lg">
              Neeche wale rail par ungli phero — upar Quran saaf padho.
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-[var(--text-secondary)]">
              Slide right-to-left along the{' '}
              <strong className="text-[var(--text-primary)]">glide rail</strong> under any
              ayah
              <span className="hidden md:inline"> (or directly across a line)</span> while
              your eyes stay unobstructed on the text. Hold Tajweed beats cleanly until
              the bar turns emerald.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs">
            <Gauge className="h-4 w-4 text-[var(--accent-emerald)]" />
            <div>
              <div className="font-bold text-[var(--text-primary)]">
                Synced to {activeReciter.shortName}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {paceLabel}
                {settings.calibrated ? ' · Calibrated' : ''}
              </div>
            </div>
          </div>
        </div>

        {/* Reciter Picker */}
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <Mic className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
              <span>Reciter (aligns audio &amp; glide speed):</span>
            </span>
            {isLoadingReciter ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-emerald)]">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Syncing timings...</span>
              </span>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">
                {activeReciter.paceHint}
              </span>
            )}
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {RECITERS.map((rec) => {
              const selected = rec.id === activeReciter.id;
              return (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => onReciterChange(rec.id)}
                  className={`shrink-0 rounded-xl border px-3 py-2 text-left transition ${
                    selected
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="text-xs font-bold">{rec.shortName}</div>
                  <div className="text-[10px] opacity-80">{rec.style}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Speed Alignment Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-[var(--text-secondary)]">
            Pace alignment:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {PACE_PRESETS.map((preset) => {
              const active = Math.abs(settings.paceMultiplier - preset.val) < 0.04;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onPaceChange(preset.val, false)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onToggleSpotlightReveal}
              aria-pressed={settings.spotlightReveal}
              title="Dim upcoming unrecited letters to grey during Qari & Pacer playback"
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                settings.spotlightReveal
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Spotlight: {settings.spotlightReveal ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={toggleRailLength}
              aria-pressed={railLength === 'compact'}
              title="Aligned places each cell directly under its word; Compact uses a short mini-map swipe"
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                railLength === 'compact'
                  ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Rail: {railLength === 'compact' ? 'Compact' : 'Aligned'}
            </button>
            <button
              type="button"
              onClick={() => {
                setJustCalibrated(false);
                setCalibrationModalOpen(true);
              }}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                settings.calibrated
                  ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                  : 'border-[var(--accent-emerald)]/50 bg-[var(--bg-surface)] text-[var(--accent-emerald)] hover:bg-[var(--accent-emerald-soft)]'
              }`}
            >
              <Gauge className="h-3 w-3" />
              <span>{settings.calibrated ? 'Recalibrate (10s)' : 'Calibrate Pace (10s)'}</span>
            </button>
          </div>
        </div>

        {/* Rule Legend */}
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tajweed-madd)]" />
            Madd (Hold 2 / 4–5 / 6 · don&apos;t over-stretch)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tajweed-ghunnah)]" />
            Ghunnah / Ikhfa / Iqlab (Hold 2 counts)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tajweed-izhar)]" />
            Izhar Halqi (Crisp · NO hold)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tajweed-qalqalah)]" />
            Qalqalah (Pop + vibrate bounce)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tajweed-takhfeem)]" />
            Tafkheem (Fat · heavy full-mouth)
          </span>
        </div>
        </div>
      </section>

      {/* Portion Switcher for multi-portion Surahs */}
      {surah.portions.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {surah.portions.map((portion, idx) => (
            <button
              key={portion.rukuNo}
              type="button"
              onClick={() => {
                setActivePortionIdx(idx);
                onPortionChange?.(idx);
              }}
              className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                idx === activePortionIdx
                  ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              Part {portion.rukuNo} ({portion.startAyah}–{portion.endAyah})
            </button>
          ))}
        </div>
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
        {!coachDismissed && portionAyahs[0] ? (
          <div className="rounded-2xl border border-[var(--accent-emerald)]/35 bg-[var(--accent-emerald-soft)]/55 p-3.5 text-xs shadow-xs sm:p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 font-bold text-[var(--accent-emerald)]">
                  <Hand className="h-3.5 w-3.5" />
                  <span>How to glide naturally</span>
                </div>
                <ol className="space-y-1 text-[var(--text-primary)]">
                  <li>1. Recite aloud as normal.</li>
                  <li>
                    {railLength === 'full'
                      ? '2. Slide your thumb right→left on the bar directly under each word.'
                      : '2. Make a short swipe right→left on the mini-map bar under the line you\u2019re reading.'}
                  </li>
                  <li>
                    3. Slow down on coloured dots, and the bar turns green when the hold
                    is right.
                  </li>
                </ol>
              </div>
              <button
                type="button"
                onClick={dismissCoach}
                aria-label="Dismiss glide tips"
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => togglePacer(portionAyahs[0])}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3 py-1.5 text-[11px] font-bold text-white transition hover:opacity-90"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Watch demo</span>
              </button>
              <button
                type="button"
                onClick={dismissCoach}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Got it
              </button>
            </div>
          </div>
        ) : null}

        {railLength === 'full' &&
        !compactNudgeDismissed &&
        cleanAyahKeys.length >= 3 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 p-3.5 text-xs shadow-xs sm:p-4">
            <div className="min-w-0 space-y-0.5">
              <div className="font-bold text-[var(--text-primary)]">
                3 ayahs clean! Try the compact rail for shorter swipes?
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Each cell shows a mini word label so you can glide in one short stroke.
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
                Switch to Compact
              </button>
              <button
                type="button"
                onClick={dismissCompactNudge}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Keep Aligned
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
                className={`relative inline-flex cursor-pointer items-center rounded-xl px-2 py-0.5 transition-[background-color,transform,opacity] ${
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
                    showActiveBg={isGlideActive}
                    suppressMotion={!allowMotion}
                  />
                </span>
                {profile.isTajweedJudged ? (
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0.5 left-1/2 h-1 w-4 -translate-x-1/2 rounded-full ${
                      isWordUnrecited ? 'opacity-35' : 'opacity-75'
                    }`}
                    style={{
                      backgroundColor: isWordUnrecited
                        ? 'var(--text-unrecited)'
                        : profile.cueColorVar,
                    }}
                  />
                ) : null}
              </span>
            );
          };

          const renderRailCell = (
            entry: WordTimingEntry,
            options?: { isCompact?: boolean; alignedStyle?: CSSProperties }
          ) => {
            const { word, wordKey, profile, expectedMs } = entry;
            const isCompactCell = Boolean(options?.isCompact);
            const isAlignedCell = Boolean(options?.alignedStyle);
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
                Boolean(
                  activeZoneObj?.isTajweedZone && activeWordMeta.zoneReached
                ));
            const needsQalqalahFlick =
              isGlideActive &&
              !activeWordMeta.isOverheld &&
              !activeWordMeta.qalqalahBounced &&
              (Boolean(activeZoneObj?.requiresBounce) ||
                (activeWordMeta.activeZoneIndex === null &&
                  profile.cue === 'qalqalah'));
            const thumbDotColorClass = activeWordMeta.isOverheld
              ? 'bg-[var(--accent-rose)]'
              : needsQalqalahFlick || activeZoneObj?.requiresBounce
                ? 'bg-[var(--tajweed-qalqalah)]'
                : railEmerald
                  ? 'bg-[var(--accent-emerald)]'
                  : 'bg-[var(--accent-amber)]';

            let bgClass = 'bg-[var(--bg-surface)] border-[var(--border-subtle)]';
            if (isGlideActive) {
              bgClass = activeWordMeta.isOverheld
                ? 'bg-[var(--bg-surface)] border-[var(--accent-rose)] ring-1 ring-[var(--accent-rose)]'
                : needsQalqalahFlick
                  ? 'bg-[var(--bg-surface)] border-[var(--tajweed-qalqalah)] ring-2 ring-[var(--tajweed-qalqalah)]'
                  : railEmerald
                    ? 'bg-[var(--bg-surface)] border-[var(--accent-emerald)] ring-1 ring-[var(--accent-emerald)]'
                    : 'bg-[var(--bg-surface)] border-[var(--accent-amber)] ring-1 ring-[var(--accent-amber)]';
            } else if (isGuideActive || isAudioActive) {
              bgClass = isAnyGlidingOnAyah
                ? 'bg-[var(--bg-surface)] border-[var(--accent-gold)] ring-1 ring-dashed ring-[var(--accent-gold)]'
                : 'bg-[var(--bg-surface)] border-[var(--accent-emerald)] ring-1 ring-[var(--accent-emerald)]';
            } else if (isMistake) {
              bgClass = 'bg-[var(--accent-rose-soft)]/55 border-[var(--accent-rose)]';
            } else if (wordResult?.status === 'clean') {
              bgClass = 'bg-[var(--bg-surface)] border-[var(--accent-emerald)]/45';
            }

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

            return (
              <div
                key={word.i}
                data-rail-word-key={wordKey}
                style={
                  options?.alignedStyle ?? {
                    flexGrow: Math.max(1, expectedMs),
                    flexBasis: 0,
                  }
                }
                className={`${
                  isAlignedCell ? 'absolute inset-y-1' : 'relative'
                } flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl border px-0.5 transition-colors ${
                  isGlideActive ? 'zuq-cell-enter ' : ''
                }${bgClass}`}
              >
                {/* Progressive Ink-Fill Layer (RTL right -> left) */}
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

                {/* Active Tajweed Zone Rule-Coloured Fill Segment */}
                {activeSemanticZone ? (
                  <span
                    aria-hidden="true"
                    style={{
                      right: `${activeSemanticZone.startFraction * 100}%`,
                      width: `${Math.max(
                        8,
                        (activeSemanticZone.endFraction -
                          activeSemanticZone.startFraction) *
                          100
                      )}%`,
                      backgroundColor: activeSemanticZone.colorVar,
                    }}
                    className="pointer-events-none absolute inset-y-0 z-0 opacity-30"
                  />
                ) : null}

                {/* Top-Edge Tajweed Zone Preview Dots */}
                {entry.zones.length > 1 ? (
                  <div className="pointer-events-none absolute inset-x-1 top-1 z-10 flex items-center gap-0.5">
                    {entry.zones.map((z) => {
                      const isGuideZoneActive =
                        isGuideActive && guideZoneIndex === z.zoneIndex;
                      const isUserZoneActive =
                        isGlideActive && activeWordMeta.activeZoneIndex === z.zoneIndex;
                      const isShadowGhostZone =
                        isAnyGlidingOnAyah && isGuideZoneActive;
                      const isZoneActive =
                        isUserZoneActive || (!isGlideActive && isGuideZoneActive);
                      const isZonePop =
                        isGlideActive &&
                        activeWordMeta.activeZoneIndex === z.zoneIndex &&
                        activeWordMeta.qalqalahBounced &&
                        z.requiresBounce;
                      const isZoneQalqalah = isZoneActive && z.rule === 'qalaqah';
                      const hasSemanticColor =
                        z.isTajweedZone || z.rule === 'takhfeem';
                      return (
                        <span
                          key={z.zoneKey}
                          style={{
                            flexGrow: Math.max(0.25, z.weight),
                            flexBasis: 0,
                          }}
                          className="relative flex items-center justify-center"
                        >
                          {hasSemanticColor ? (
                            <span
                              style={{ backgroundColor: z.colorVar }}
                              className={`h-2 w-2 rounded-full transition-[transform,opacity] ${
                                isZonePop || isZoneQalqalah
                                  ? 'zuq-qalqalah-vibrate '
                                  : ''
                              }${
                                isZoneActive
                                  ? 'scale-125 ring-1 ring-white/85'
                                  : isShadowGhostZone
                                    ? 'ring-1 ring-[var(--accent-gold)]'
                                    : 'scale-75 opacity-85'
                              }`}
                            />
                          ) : null}
                          {isUserZoneActive ? (
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute top-3.5 left-1/2 z-10 h-3 w-3 -translate-x-1/2 rounded-full ${thumbDotColorClass} ring-2 ring-[var(--bg-surface)] shadow-xs`}
                            />
                          ) : isShadowGhostZone ? (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-3.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[var(--accent-gold)] ring-2 ring-[var(--bg-surface)] shadow-xs"
                            />
                          ) : null}
                        </span>
                      );
                    })}
                  </div>
                ) : profile.isTajweedJudged ? (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: profile.cueColorVar }}
                    className={`pointer-events-none absolute top-1 left-1/2 z-10 h-2 w-2 -translate-x-1/2 rounded-full transition-[transform,opacity] ${
                      isGlideActive || isGuideActive || isAudioActive
                        ? 'scale-125 ring-1 ring-white/85'
                        : 'scale-75 opacity-85'
                    }`}
                  />
                ) : null}

                {/* Mini-map word label (Compact mode) + Count Badge / Neutral Idle Pip */}
                {isCompactCell ? (
                  <>
                    <span
                      dir="rtl"
                      aria-hidden="true"
                      className={`${quranFontClass} pointer-events-none relative z-10 mt-1 max-w-full truncate px-0.5 text-[11px] leading-tight select-none transition-colors ${
                        isGlideActive || isGuideActive || isAudioActive
                          ? 'font-semibold text-[var(--text-primary)]'
                          : isMistake
                            ? 'text-[var(--accent-rose)]/85'
                            : 'text-[var(--text-muted)]/70'
                      }`}
                    >
                      {sanitizeArabicDisplay(
                        isIndopak ? word.ti || word.t : word.t
                      ).trim()}
                    </span>
                    {profile.isTajweedJudged && profile.countBadge ? (
                      <span
                        className="relative z-10 truncate font-sans text-[8px] leading-none font-extrabold"
                        style={{ color: profile.cueColorVar }}
                      >
                        {profile.countBadge}
                      </span>
                    ) : null}
                  </>
                ) : profile.isTajweedJudged && profile.countBadge ? (
                  <span
                    className="relative z-10 mt-2 truncate font-sans text-[9px] leading-none font-extrabold"
                    style={{ color: profile.cueColorVar }}
                  >
                    {profile.countBadge}
                  </span>
                ) : !isGlideActive && !isGuideActive && !isAudioActive ? (
                  <span className="relative z-10 h-1 w-2 rounded-full bg-[var(--border-strong)]/40" />
                ) : null}

                {entry.zones.length <= 1 && isGlideActive ? (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute left-1/2 top-1/2 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${thumbDotColorClass} ring-2 ring-[var(--bg-surface)] shadow-xs`}
                  />
                ) : entry.zones.length <= 1 &&
                  isAnyGlidingOnAyah &&
                  (isGuideActive || isAudioActive) ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent-gold)] ring-2 ring-[var(--bg-surface)] shadow-xs"
                  />
                ) : null}
              </div>
            );
          };

          return (
            <article
              key={ayah.n}
              id={`glide-ayah-${surah.id}-${ayah.n}`}
              className={`rounded-3xl border bg-[var(--bg-surface)] p-4 shadow-xs transition sm:p-6 ${
                focusAyahNumber === ayah.n
                  ? 'border-[var(--accent-emerald)]'
                  : 'border-[var(--border-subtle)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-bold text-[var(--text-secondary)]">
                    {surah.id}:{ayah.n}
                  </span>
                  {ayahState && ayahState.visitedCount > 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                      {ayahState.flaggedWords.length === 0 ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                          <span className="text-[var(--accent-emerald)]">
                            {ayahState.tajweedTotal > 0
                              ? `${ayahState.tajweedClean}/${ayahState.tajweedTotal} Tajweed steady`
                              : `${ayahState.visitedCount}/${ayahState.totalCount} steady`}
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
                          <span className="text-[var(--accent-amber)]">
                            {ayahState.flaggedWords.length} Tajweed to polish
                          </span>
                        </>
                      )}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Glide rail below
                    </span>
                  )}
                  {isGuidingThisAyah ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-gold)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--accent-gold)]">
                      {guideMode === 'qari'
                        ? 'Qari synced · glide rail to shadow'
                        : 'Silent pacer · glide rail to shadow'}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => togglePacer(ayah)}
                    title="Visual Shadow Pacer at the reciter's Tajweed rhythm"
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                      isPacingThisAyah
                        ? 'bg-[var(--accent-gold)] text-white'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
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
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                      isPlayingThisAyah
                        ? 'bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)]'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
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
                      className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Interleaved Arabic Lines + Dedicated 1D RTL Glide Rails */}
              <div className="mt-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-4 sm:px-5">
                <div className="relative space-y-2.5">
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
                    className={`glide-text-surface ${quranFontClass} ${GLIDE_FONT_SIZE_CLASS[settings.fontScale]} invisible pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center gap-x-2 gap-y-3`}
                  >
                    {ayahEntries.map((entry) => (
                      <span
                        key={`measure-${entry.word.i}`}
                        data-measure-word={entry.wordKey}
                        className="relative inline-flex items-center rounded-xl px-2 py-0.5"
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
                            showTajweedColors={false}
                          />
                        </span>
                      </span>
                    ))}
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-strong)] font-sans text-xs font-bold">
                      {ayah.n}
                    </span>
                  </div>

                  {rows.map((rowEntries, rowIdx) => (
                    <div key={`line-pair-${ayah.n}-${rowIdx}`} className="space-y-2">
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
                        } flex flex-wrap items-center gap-x-2 gap-y-3 ${GLIDE_FONT_SIZE_CLASS[settings.fontScale]}`}
                      >
                        {rowEntries.map((entry) => renderTextWord(entry))}
                        {rowIdx === rows.length - 1 ? (
                          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-strong)] font-sans text-xs font-bold text-[var(--text-secondary)]">
                            {ayah.n}
                          </span>
                        ) : null}
                      </div>

                      {(() => {
                        const rowWordMetrics =
                          railLength === 'full' && ayahLayout
                            ? rowEntries
                                .map((e) => ayahLayout.wordsByKey[e.wordKey])
                                .filter((m): m is WordBoxMetric => Boolean(m))
                            : [];
                        const canAlignExactly =
                          railLength === 'full' &&
                          ayahLayout != null &&
                          rowWordMetrics.length === rowEntries.length &&
                          ayahLayout.containerWidth > 0;

                        const baseCap = isCompactViewport ? 260 : 340;
                        const maxCap = Math.max(baseCap, rowEntries.length * 30);
                        const perWord = isCompactViewport ? 38 : 44;
                        const compactWidthPx = Math.min(
                          maxCap,
                          Math.max(150, rowEntries.length * perWord)
                        );

                        const railAriaLabel =
                          rows.length > 1
                            ? `Tajweed glide rail for ayah ${ayah.n}, row ${rowIdx + 1}`
                            : `Tajweed glide rail for ayah ${ayah.n}`;

                        return (
                          <div className="space-y-1">
                            {rows.length > 1 ? (
                              <div className="flex justify-end px-1 text-[10px] font-semibold text-[var(--text-muted)]">
                                <span>
                                  Line {rowIdx + 1} of {rows.length}
                                </span>
                              </div>
                            ) : null}
                            {canAlignExactly ? (
                              (() => {
                                const rowMinLeft = Math.min(
                                  ...rowWordMetrics.map((m) => m.left)
                                );
                                const rowMaxRight = Math.max(
                                  ...rowWordMetrics.map((m) => m.left + m.width)
                                );
                                const trackLeft = Math.max(0, rowMinLeft - 6);
                                const trackRight = Math.min(
                                  ayahLayout.containerWidth,
                                  rowMaxRight + 6
                                );
                                const trackWidth = Math.max(
                                  40,
                                  trackRight - trackLeft
                                );
                                return (
                                  <div className="relative h-14 w-full sm:h-12">
                                    <div
                                      dir="rtl"
                                      style={{
                                        left: `${trackLeft}px`,
                                        width: `${trackWidth}px`,
                                      }}
                                      aria-label={railAriaLabel}
                                      onPointerDown={handleRailPointerDown}
                                      onPointerMove={handleRailPointerMove}
                                      onPointerUp={handleRailPointerEnd}
                                      onPointerCancel={handleRailPointerEnd}
                                      className="glide-surface absolute inset-y-0 cursor-ew-resize rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]"
                                    >
                                      {rowEntries.map((entry) => {
                                        const m =
                                          ayahLayout.wordsByKey[entry.wordKey];
                                        return renderRailCell(entry, {
                                          alignedStyle: {
                                            left: `${Math.max(
                                              1,
                                              m.left - trackLeft - 1
                                            )}px`,
                                            width: `${Math.max(24, m.width)}px`,
                                          },
                                        });
                                      })}
                                    </div>
                                  </div>
                                );
                              })()
                            ) : railLength === 'full' ? (
                              <div
                                dir="rtl"
                                aria-label={railAriaLabel}
                                onPointerDown={handleRailPointerDown}
                                onPointerMove={handleRailPointerMove}
                                onPointerUp={handleRailPointerEnd}
                                onPointerCancel={handleRailPointerEnd}
                                className="glide-surface flex h-14 w-full cursor-ew-resize items-stretch gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-1.5 sm:h-12"
                              >
                                {rowEntries.map((entry) => renderRailCell(entry))}
                              </div>
                            ) : (
                              <div dir="rtl" className="flex justify-start">
                                <div
                                  dir="rtl"
                                  style={{
                                    width: `min(100%, ${compactWidthPx}px)`,
                                  }}
                                  aria-label={railAriaLabel}
                                  onPointerDown={handleRailPointerDown}
                                  onPointerMove={handleRailPointerMove}
                                  onPointerUp={handleRailPointerEnd}
                                  onPointerCancel={handleRailPointerEnd}
                                  className="glide-surface flex h-14 cursor-ew-resize items-stretch gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-1.5 sm:h-12"
                                >
                                  {rowEntries.map((entry) =>
                                    renderRailCell(entry, { isCompact: true })
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  ))}
                </div>
                <p className="mt-2.5 text-center text-[10px] text-[var(--text-muted)]">
                  Slide ← under each line as you recite · Tap a red word to replay
                </p>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {ayah.ro}
              </p>

              {/* Review Bar for Flagged Tajweed Words */}
              {ayahState && ayahState.flaggedWords.length > 0 ? (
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
                            <span className="text-[11px] text-[var(--text-secondary)]">
                              {primaryMissed ? (
                                primaryMissed.issue === 'qalqalah_bounce' ? (
                                  <>
                                    Missed Qalqalah ↑ bounce on{' '}
                                    <span dir="rtl" className={`${quranFontClass} text-sm text-[var(--text-primary)]`}>
                                      {primaryMissed.text}
                                    </span>
                                  </>
                                ) : primaryMissed.issue === 'izhar_overheld' ? (
                                  <>
                                    Izhar Halqi on{' '}
                                    <span dir="rtl" className={`${quranFontClass} text-sm text-[var(--text-primary)]`}>
                                      {primaryMissed.text}
                                    </span>{' '}
                                    — NO Ghunnah hold! ({primaryMissed.actualMs}ms)
                                  </>
                                ) : primaryMissed.issue === 'overheld' ? (
                                  <>
                                    Over-stretched on{' '}
                                    <span dir="rtl" className={`${quranFontClass} text-sm text-[var(--text-primary)]`}>
                                      {primaryMissed.text}
                                    </span>{' '}
                                    ({primaryMissed.actualMs}ms · max{' '}
                                    {primaryMissed.maxPassMs ?? item.maxPassMs ?? item.expectedMs}ms)
                                  </>
                                ) : (
                                  <>
                                    Too short · {getRuleInfo(primaryMissed.rule).label} on{' '}
                                    <span dir="rtl" className={`${quranFontClass} text-sm text-[var(--text-primary)]`}>
                                      {primaryMissed.text}
                                    </span>{' '}
                                    ({primaryMissed.actualMs}ms / {primaryMissed.expectedMs}ms)
                                  </>
                                )
                              ) : (
                                <>
                                  {ruleLabels || 'Tajweed hold'}
                                  {item.targetCounts > 0
                                    ? ` (${item.targetCounts} counts · ${item.actualMs}ms / ${item.expectedMs}ms)`
                                    : ` (${item.actualMs}ms / ${item.expectedMs}ms)`}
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
