import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookText,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Hand,
  Languages,
  Loader2,
  Share2,
  Square,
  Volume2,
} from 'lucide-react';
import { ArabicWord } from './ArabicWord';
import { AyahRosette } from './AyahRosette';
import { InlineGlossaryText } from './InlineGlossaryText';
import { FEATURED_PORTIONS } from '../data/featuredPortions';
import type { ReciterInfo } from '../data/reciters';
import type { GlossaryEntry } from '../data/romanGlossary';
import { useAudioLetterGuide } from '../hooks/useAudioLetterGuide';
import type { AudioFrameSnapshot } from '../hooks/useQuranAudio';
import type {
  AyahData,
  ProgressState,
  SettingsState,
  SurahData,
  SurahMeta,
  WordData,
} from '../types/quran';
import { endsWithIndopakWaqf, getTajweedMotionKind } from '../utils/tajweedTiming';

interface ReadModeViewProps {
  surah: SurahData;
  initialPortionIndex?: number;
  focusAyahNumber?: number | null;
  settings: SettingsState;
  activeReciter: ReciterInfo;
  progress: ProgressState;
  enMap: Record<string, string> | null;
  urMap: Record<string, string> | null;
  loadingEn: boolean;
  playingKey: string | null;
  isPlayingPortion: boolean;
  activeWordKey: string | null;
  isLoadingAudio: boolean;
  audioError: string | null;
  autoAdvance: boolean;
  onRequestEnglish: () => void;
  onMarkPortionComplete: (surahId: number, rukuNo: number, totalPortions: number) => void;
  onRecordReadPosition: (surahId: number, portionIndex: number, ayahNumber: number) => void;
  onPlayAyah: (audioUrl: string, surahId: number, ayah: AyahData) => void;
  onPlayPortion: (
    audioUrl: string,
    surahId: number,
    ayahs: AyahData[],
    startIndex?: number
  ) => void;
  onStopAudio: () => void;
  subscribeAudioFrame?: (cb: (frame: AudioFrameSnapshot) => void) => () => void;
  onInspectWord: (word: WordData, ayahNumber: number) => void;
  onSelectGlossary: (entry: GlossaryEntry, matchedWord: string) => void;
  onJumpToTajweed: (portionIndex: number, ayahNumber?: number) => void;
  onPortionChange?: (portionIndex: number) => void;
  onShareAyah?: (ayah: AyahData) => void;
  onOpenTafsir?: (ayah: AyahData) => void;
  bookmarkedAyahs?: Record<string, string>;
  onToggleBookmarkAyah?: (surahId: number, ayahNumber: number) => void;
  nextSurah?: SurahMeta | null;
  onOpenNextSurah?: () => void;
  onActiveAyahChange?: (ayahNumber: number) => void;
}

const FONT_SIZE_CLASS: Record<SettingsState['fontScale'], string> = {
  sm: 'reader-arabic-sm',
  md: 'reader-arabic-md',
  lg: 'reader-arabic-lg',
};

export function ReadModeView({
  surah,
  initialPortionIndex = 0,
  focusAyahNumber = null,
  settings,
  activeReciter,
  progress,
  enMap,
  urMap,
  loadingEn,
  playingKey,
  isPlayingPortion,
  activeWordKey,
  isLoadingAudio,
  audioError,
  autoAdvance,
  onRequestEnglish,
  onMarkPortionComplete,
  onRecordReadPosition,
  onPlayAyah,
  onPlayPortion,
  onStopAudio,
  subscribeAudioFrame,
  onInspectWord,
  onSelectGlossary,
  onJumpToTajweed,
  onPortionChange,
  onShareAyah,
  onOpenTafsir,
  bookmarkedAyahs,
  onToggleBookmarkAyah,
  nextSurah = null,
  onOpenNextSurah,
  onActiveAyahChange,
}: ReadModeViewProps) {
  const [activePortionIdx, setActivePortionIdx] = useState(
    Math.min(initialPortionIndex, Math.max(0, surah.portions.length - 1))
  );
  const [expandedAltAyahs, setExpandedAltAyahs] = useState<Record<number, boolean>>({});
  const [themeContextOpen, setThemeContextOpen] = useState(false);
  const [portionScroll, setPortionScroll] = useState({ back: false, forward: false });

  const portionStripRef = useRef<HTMLDivElement | null>(null);
  const ayahRefs = useRef<Map<number, HTMLElement>>(new Map());
  const suppressScrollSpyUntilRef = useRef<number>(0);
  const hasUserScrolledRef = useRef(false);
  const lastRecordedRef = useRef<string>('');
  const lastReadRef = useRef(progress.lastRead);
  lastReadRef.current = progress.lastRead;

  const resolveInitialSelectedAyah = useCallback(
    (portionIdx: number, focusAyah: number | null): number | null => {
      const portion = surah.portions[portionIdx] ?? surah.portions[0];
      if (!portion) return surah.ayahs[0]?.n ?? null;
      if (
        focusAyah !== null &&
        focusAyah >= portion.startAyah &&
        focusAyah <= portion.endAyah
      ) {
        return focusAyah;
      }
      const saved = lastReadRef.current;
      if (
        saved &&
        saved.surahId === surah.id &&
        saved.portionIndex === portionIdx &&
        saved.ayahNumber >= portion.startAyah &&
        saved.ayahNumber <= portion.endAyah
      ) {
        return saved.ayahNumber;
      }
      return portion.startAyah;
    },
    [surah.ayahs, surah.id, surah.portions]
  );

  const [selectedAyahNumber, setSelectedAyahNumber] = useState<number | null>(() =>
    resolveInitialSelectedAyah(
      Math.min(initialPortionIndex, Math.max(0, surah.portions.length - 1)),
      focusAyahNumber
    )
  );
  const selectedAyahRef = useRef<number | null>(selectedAyahNumber);
  selectedAyahRef.current = selectedAyahNumber;

  useEffect(() => {
    setActivePortionIdx(Math.min(initialPortionIndex, Math.max(0, surah.portions.length - 1)));
  }, [initialPortionIndex, surah.id, surah.portions.length]);

  useEffect(() => {
    setExpandedAltAyahs({});
  }, [surah.id]);

  useEffect(() => {
    hasUserScrolledRef.current = false;
    setSelectedAyahNumber(resolveInitialSelectedAyah(activePortionIdx, focusAyahNumber));
  }, [activePortionIdx, focusAyahNumber, resolveInitialSelectedAyah]);

  useEffect(() => {
    if (!focusAyahNumber) return;
    const el = document.getElementById(`read-ayah-${surah.id}-${focusAyahNumber}`);
    if (!el) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    suppressScrollSpyUntilRef.current = performance.now() + (prefersReduced ? 150 : 850);
    setSelectedAyahNumber(focusAyahNumber);
    el.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [focusAyahNumber, surah.id, activePortionIdx]);

  const selectPortion = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(surah.portions.length - 1, nextIdx));
    suppressScrollSpyUntilRef.current = performance.now() + 450;
    setActivePortionIdx(clamped);
    onPortionChange?.(clamped);
    if (typeof window !== 'undefined') {
      const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  };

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

  const scrollPortionStrip = (direction: -1 | 1) => {
    const strip = portionStripRef.current;
    if (!strip) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    strip.scrollBy({
      left: direction * Math.max(180, strip.clientWidth * 0.72),
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  const toggleAltAyah = (ayahNumber: number) => {
    setExpandedAltAyahs((prev) => {
      const nextOpen = !prev[ayahNumber];
      if (nextOpen && !enMap) {
        onRequestEnglish();
      }
      return { ...prev, [ayahNumber]: nextOpen };
    });
  };

  const currentPortion = surah.portions[activePortionIdx] ?? surah.portions[0];
  const nextPortion = surah.portions[activePortionIdx + 1] ?? null;
  const portionAyahs = currentPortion
    ? surah.ayahs.filter(
        (a) => a.n >= currentPortion.startAyah && a.n <= currentPortion.endAyah
      )
    : surah.ayahs;

  const {
    timingsByAyah,
    audioAyahNumber,
    audioWordKey,
    audioZoneIndex,
    audioZoneDurationMs,
    audioCurrentBeat,
    audioTargetCounts,
  } = useAudioLetterGuide({
    surahId: surah.id,
    ayahs: portionAyahs,
    script: settings.script,
    reciter: activeReciter,
    paceMultiplier: settings.paceMultiplier,
    subscribeAudioFrame,
  });

  const isPlayingCurrentPortion =
    isPlayingPortion &&
    portionAyahs.some((a) => playingKey === `ayah:${surah.id}:${a.n}`);

  useEffect(() => {
    if (!isPlayingPortion || !playingKey) return;
    const prefix = `ayah:${surah.id}:`;
    if (!playingKey.startsWith(prefix)) return;
    const ayahNum = Number(playingKey.slice(prefix.length));
    if (!Number.isFinite(ayahNum)) return;
    const el = document.getElementById(`read-ayah-${surah.id}-${ayahNum}`);
    if (!el) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    suppressScrollSpyUntilRef.current = performance.now() + (prefersReduced ? 150 : 850);
    setSelectedAyahNumber(ayahNum);
    el.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [isPlayingPortion, playingKey, surah.id]);

  // Scroll-spy: select the ayah currently in the user's reading focal band
  useEffect(() => {
    if (typeof window === 'undefined' || portionAyahs.length === 0) return;

    let rafId: number | null = null;

    const updateActiveAyahFromScroll = () => {
      rafId = null;
      if (performance.now() < suppressScrollSpyUntilRef.current) return;
      hasUserScrolledRef.current = true;

      let bestAyah: number | null = null;

      if (window.scrollY <= 24) {
        bestAyah = portionAyahs[0]?.n ?? null;
      } else if (
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 24
      ) {
        bestAyah = portionAyahs[portionAyahs.length - 1]?.n ?? null;
      } else {
        const focalY = window.innerHeight * 0.35;
        let bestDist = Number.POSITIVE_INFINITY;

        for (const ayah of portionAyahs) {
          const el = ayahRefs.current.get(ayah.n);
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (rect.top <= focalY && rect.bottom >= focalY) {
            bestAyah = ayah.n;
            break;
          }
          const dist =
            focalY < rect.top ? rect.top - focalY : focalY - rect.bottom;
          if (dist < bestDist) {
            bestDist = dist;
            bestAyah = ayah.n;
          }
        }
      }

      if (bestAyah !== null && bestAyah !== selectedAyahRef.current) {
        setSelectedAyahNumber(bestAyah);
      }
    };

    const onScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateActiveAyahFromScroll);
    };

    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [portionAyahs]);

  // Persist the selected ayah (debounced with flush on unmount/change)
  useEffect(() => {
    if (!currentPortion || selectedAyahNumber === null) return;
    if (
      selectedAyahNumber < currentPortion.startAyah ||
      selectedAyahNumber > currentPortion.endAyah
    ) {
      return;
    }

    const recordKey = `${surah.id}:${activePortionIdx}:${selectedAyahNumber}`;
    if (recordKey === lastRecordedRef.current) return;

    let flushed = false;
    const flush = () => {
      if (flushed) return;
      flushed = true;
      lastRecordedRef.current = recordKey;
      onRecordReadPosition(surah.id, activePortionIdx, selectedAyahNumber);
      onActiveAyahChange?.(selectedAyahNumber);
    };

    const timer = window.setTimeout(flush, 200);
    return () => {
      window.clearTimeout(timer);
      flush();
    };
  }, [
    activePortionIdx,
    currentPortion,
    onActiveAyahChange,
    onRecordReadPosition,
    selectedAyahNumber,
    surah.id,
  ]);

  const featuredInfo = currentPortion
    ? FEATURED_PORTIONS[`${surah.id}:${currentPortion.rukuNo}`]
    : undefined;
  const isMultiPortion = surah.portions.length > 1;
  const portionTitle = isMultiPortion ? featuredInfo?.titleRo : undefined;
  const isPortionDone = currentPortion
    ? Boolean(progress.completedPortions[`${surah.id}:${currentPortion.rukuNo}`])
    : false;

  // Auto-mark portion/surah read when scrolling/tapping reaches the final ayah
  useEffect(() => {
    if (!currentPortion || isPortionDone) return;
    if (!hasUserScrolledRef.current) return;
    if (selectedAyahNumber === currentPortion.endAyah) {
      onMarkPortionComplete(surah.id, currentPortion.rukuNo, surah.portions.length);
    }
  }, [
    currentPortion,
    isPortionDone,
    onMarkPortionComplete,
    selectedAyahNumber,
    surah.id,
    surah.portions.length,
  ]);

  // Auto-mark short surahs/portions that fit completely inside the viewport
  useEffect(() => {
    if (!currentPortion || isPortionDone || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      if (document.documentElement.scrollHeight <= window.innerHeight + 48) {
        onMarkPortionComplete(surah.id, currentPortion.rukuNo, surah.portions.length);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [currentPortion, isPortionDone, onMarkPortionComplete, surah.id, surah.portions.length]);

  const isIndopak = settings.script === 'indopak';
  const quranFontClass = isIndopak ? 'font-quran-indopak' : 'font-quran-uthmani';

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-5 pb-[max(5rem,calc(env(safe-area-inset-bottom)+2.5rem))]">
      {/* Bismillah */}
      {surah.bismillahPre ? (
        <div className="bismillah-block">
          <p dir="rtl" className={`${quranFontClass} bismillah-arabic`}>
            {isIndopak
              ? 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ'
              : 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'}
          </p>
          <p className="bismillah-translation">
            Allah ke naam se jo be had rahm waala, nihaayat mehrbaan hai.
          </p>
        </div>
      ) : null}

      {/* Thematic Portion Switcher (for multi-portion Surahs) */}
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
              {surah.portions.map((portion, idx) => {
                const done = Boolean(progress.completedPortions[`${surah.id}:${portion.rukuNo}`]);
                const active = idx === activePortionIdx;
                const portionInfo = FEATURED_PORTIONS[`${surah.id}:${portion.rukuNo}`];
                const pillTitle = portionInfo?.titleRo;
                return (
                  <button
                    key={portion.rukuNo}
                    type="button"
                    title={
                      pillTitle
                        ? `Part ${portion.rukuNo} (Ayahs ${portion.startAyah}–${portion.endAyah}) — ${pillTitle}`
                        : undefined
                    }
                    onClick={() => selectPortion(idx)}
                    className={`portion-pill ${active ? 'is-active' : ''}`}
                  >
                    {done ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : null}
                    <span>
                      {pillTitle
                        ? `Part ${portion.rukuNo} · ${pillTitle}`
                        : `Part ${portion.rukuNo} (${portion.startAyah}–${portion.endAyah})`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {/* Current Thematic Portion Intro */}
      {currentPortion ? (
        <section className="border-b border-[var(--border-subtle)] px-1 pb-6 pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
              {isMultiPortion
                ? `Portion ${currentPortion.rukuNo} of ${surah.portions.length} · Ayahs ${currentPortion.startAyah}–${currentPortion.endAyah}`
                : `Ayahs ${currentPortion.startAyah}–${currentPortion.endAyah}`}
            </span>
            {isPortionDone ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-emerald)]/75">
                <CheckCircle2 className="h-3 w-3" />
                Read
              </span>
            ) : null}
          </div>

          {portionTitle ? (
            <h2 className="mt-1.5 max-w-3xl text-base font-semibold tracking-[-0.01em] text-[var(--text-primary)] sm:text-lg">
              {portionTitle}
            </h2>
          ) : null}
          <p
            className={`${portionTitle ? 'mt-1.5' : 'mt-2'} max-w-3xl text-sm leading-relaxed text-[var(--text-secondary)]`}
          >
            {featuredInfo ? featuredInfo.summaryRo : currentPortion.summaryEn}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
            <button
              type="button"
              onClick={() =>
                isPlayingCurrentPortion
                  ? onStopAudio()
                  : onPlayPortion(surah.audioUrl, surah.id, portionAyahs, 0)
              }
              disabled={portionAyahs.length === 0}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[var(--accent-emerald)] px-4 py-2.5 text-xs font-bold text-[var(--accent-emerald-fg)] shadow-[0_8px_22px_rgba(12,41,33,0.14)] transition hover:brightness-105 disabled:opacity-50"
            >
              {isPlayingCurrentPortion && isLoadingAudio ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlayingCurrentPortion ? (
                <Square className="h-3 w-3 fill-current" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
              <span>{isPlayingCurrentPortion ? 'Stop Portion' : 'Play Portion'}</span>
            </button>

            {featuredInfo || currentPortion.summaryUr ? (
              <button
                type="button"
                aria-expanded={themeContextOpen}
                aria-controls="portion-theme-context"
                onClick={() => setThemeContextOpen((open) => !open)}
                className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1.5 text-xs font-semibold text-[var(--text-muted)] transition hover:text-[var(--accent-emerald)]"
              >
                <span>English / Urdu theme context</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${themeContextOpen ? 'rotate-180' : ''}`}
                />
              </button>
            ) : null}
          </div>

          {themeContextOpen && (featuredInfo || currentPortion.summaryUr) ? (
            <div
              id="portion-theme-context"
              className="mt-3 max-w-3xl space-y-2 rounded-2xl bg-[color-mix(in_srgb,var(--bg-surface-muted)_65%,transparent)] px-4 py-3 text-xs text-[var(--text-secondary)]"
            >
              <p className="leading-relaxed">{currentPortion.summaryEn}</p>
              {currentPortion.summaryUr ? (
                <p dir="rtl" className="font-urdu text-sm leading-loose text-[var(--text-primary)]">
                  {currentPortion.summaryUr}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {audioError ? (
        <div className="rounded-2xl border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent-rose)]">
          {audioError}
        </div>
      ) : null}

      {/* Ayah List */}
      <section className="space-y-4">
        {portionAyahs.map((ayah, ayahIdx) => {
          const ayahAudioKey = `ayah:${surah.id}:${ayah.n}`;
          const isPlayingThisAyah = playingKey === ayahAudioKey;
          const isSelectedAyah = selectedAyahNumber === ayah.n;
          const isHighlightedCard = isPlayingThisAyah || isSelectedAyah;
          const isAltExpanded = Boolean(expandedAltAyahs[ayah.n]);
          const showSecondary = settings.showBothTranslations || isAltExpanded;
          const enText = enMap?.[String(ayah.n)] ?? '';
          const urText = urMap?.[String(ayah.n)] ?? ayah.ur ?? '';
          const isBookmarked = Boolean(bookmarkedAyahs?.[`${surah.id}:${ayah.n}`]);

          return (
            <article
              key={ayah.n}
              ref={(node) => {
                if (node) {
                  ayahRefs.current.set(ayah.n, node);
                } else {
                  ayahRefs.current.delete(ayah.n);
                }
              }}
              id={`read-ayah-${surah.id}-${ayah.n}`}
              aria-current={isSelectedAyah ? 'location' : undefined}
              onClick={() => {
                hasUserScrolledRef.current = true;
                setSelectedAyahNumber(ayah.n);
              }}
              className={`ayah-card ${isHighlightedCard ? 'is-reading' : ''}`}
            >
              {/* Ayah Toolbar */}
              <div className="flex items-center justify-between gap-2 pb-3">
                <span
                  className={`shrink-0 px-1 text-xs font-bold tabular-nums transition ${
                    isSelectedAyah ? 'text-[var(--accent-emerald)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {surah.id}:{ayah.n}
                </span>

                <div className="ayah-actions">
                  {onOpenTafsir ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenTafsir(ayah);
                      }}
                      title="Read Tafsir Ibn Kathir for this ayah"
                      className="ayah-action-btn"
                    >
                      <BookText className="h-3.5 w-3.5" />
                      <span className="ayah-action-tafsir-label">Tafsir</span>
                    </button>
                  ) : null}

                  {!settings.showBothTranslations ? (
                    <button
                      type="button"
                      onClick={() => toggleAltAyah(ayah.n)}
                      aria-expanded={isAltExpanded}
                      title={
                        settings.primaryTranslation === 'roman'
                          ? 'View Saheeh International English for this ayah'
                          : 'View Roman Urdu for this ayah'
                      }
                      className={`ayah-action-btn ${isAltExpanded ? 'is-active' : ''}`}
                    >
                      <Languages className="h-3.5 w-3.5" />
                      <span>{settings.primaryTranslation === 'roman' ? 'EN' : 'Roman'}</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() =>
                      isPlayingThisAyah
                        ? onStopAudio()
                        : autoAdvance
                          ? onPlayPortion(surah.audioUrl, surah.id, portionAyahs, ayahIdx)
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
                    <span>{isPlayingThisAyah ? 'Stop' : 'Listen'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onJumpToTajweed(activePortionIdx, ayah.n)}
                    title="Practice this ayah with Finger-Glide Tajweed"
                    className="ayah-action-btn"
                  >
                    <Hand className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Glide</span>
                  </button>

                  {onToggleBookmarkAyah ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleBookmarkAyah(surah.id, ayah.n);
                      }}
                      aria-pressed={isBookmarked}
                      aria-label={
                        isBookmarked
                          ? `Remove bookmark for ayah ${surah.id}:${ayah.n}`
                          : `Bookmark ayah ${surah.id}:${ayah.n}`
                      }
                      title={isBookmarked ? 'Bookmarked (synced with Quran ID when signed in)' : 'Bookmark ayah'}
                      className={`ayah-action-btn ayah-action-icon ${isBookmarked ? 'is-active' : ''}`}
                    >
                      <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
                    </button>
                  ) : null}

                  {onShareAyah ? (
                    <button
                      type="button"
                      onClick={() => onShareAyah(ayah)}
                      aria-label={`Share ayah ${surah.id}:${ayah.n} card`}
                      title="Share WhatsApp / Story card"
                      className="ayah-action-btn ayah-action-icon"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Arabic Text (Tap any word to inspect WBW + Tajweed + Audio) */}
              {(() => {
                const isSpotlightAyah =
                  settings.spotlightReveal &&
                  (isPlayingThisAyah || audioAyahNumber === ayah.n);
                const resolvedActiveWordKey =
                  audioAyahNumber === ayah.n && audioWordKey
                    ? audioWordKey
                    : activeWordKey;
                const activeReadWordIndex =
                  (isPlayingThisAyah || audioAyahNumber === ayah.n) &&
                  resolvedActiveWordKey?.startsWith(`${surah.id}:${ayah.n}:`)
                    ? Number(resolvedActiveWordKey.split(':')[2]) || 0
                    : 0;
                const ayahEntries = timingsByAyah.get(ayah.n);

                return (
                  <div
                    dir="rtl"
                    className={`${quranFontClass} reader-arabic flex flex-wrap items-baseline gap-x-2 gap-y-2 py-2 ${
                      settings.showTajweedColors ? 'tajweed-active' : ''
                    } ${isSpotlightAyah ? 'zuq-spotlight-ayah' : ''} ${FONT_SIZE_CLASS[settings.fontScale]}`}
                  >
                    {(ayahEntries ?? []).map((entry) => {
                      const { word, wordKey, zones } = entry;
                      const isHighlighted =
                        audioWordKey === wordKey || activeWordKey === wordKey;
                      const activeZoneIdx =
                        audioWordKey === wordKey ? audioZoneIndex : null;
                      const activeZoneObj =
                        activeZoneIdx !== null ? zones[activeZoneIdx] : undefined;
                      const isWordUnrecited =
                        isSpotlightAyah && word.i > activeReadWordIndex;
                      const motionKind = isHighlighted
                        ? getTajweedMotionKind(activeZoneObj?.rule)
                        : null;
                      const motionClass = !settings.tajweedMotionEffects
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
                        420,
                        Math.min(
                          2800,
                          audioZoneDurationMs || activeZoneObj?.expectedMs || 700
                        )
                      );
                      const holdStyle =
                        settings.tajweedMotionEffects &&
                        (motionKind === 'madd' || motionKind === 'ghunnah')
                          ? ({ '--zuq-hold-ms': `${holdMs}ms` } as CSSProperties)
                          : undefined;

                      let highlightBgClass = '';
                      if (isHighlighted && !isSpotlightAyah) {
                        if (motionKind === 'qalqalah') {
                          highlightBgClass =
                            'bg-[color-mix(in_srgb,var(--tajweed-qalqalah)_16%,transparent)]';
                        } else if (motionKind === 'takhfeem') {
                          highlightBgClass =
                            'bg-[color-mix(in_srgb,var(--tajweed-takhfeem)_16%,transparent)]';
                        } else if (motionKind === 'madd') {
                          highlightBgClass =
                            'bg-[color-mix(in_srgb,var(--tajweed-madd-permissible)_14%,transparent)]';
                        } else if (motionKind === 'ghunnah') {
                          highlightBgClass =
                            'bg-[color-mix(in_srgb,var(--tajweed-ghunnah)_14%,transparent)]';
                        } else if (motionKind === 'izhar') {
                          highlightBgClass =
                            'bg-[color-mix(in_srgb,var(--tajweed-izhar)_14%,transparent)]';
                        } else {
                          highlightBgClass = 'bg-[var(--accent-emerald-soft)]';
                        }
                      }

                      return (
                        <button
                          key={word.i}
                          type="button"
                          onClick={() => onInspectWord(word, ayah.n)}
                          style={holdStyle}
                          className={`group relative inline-flex flex-col items-center rounded-xl px-1.5 py-0.5 transition-[background-color,transform] ${
                            isWordUnrecited ? 'zuq-unrecited ' : ''
                          }${
                            isHighlighted
                              ? `${motionClass} ${highlightBgClass}`.trim()
                              : 'hover:bg-[var(--bg-surface-muted)]'
                          }`}
                        >
                          {isHighlighted &&
                          audioWordKey === wordKey &&
                          audioTargetCounts >= 2 &&
                          audioCurrentBeat > 0 ? (
                            <span
                              dir="ltr"
                              aria-hidden="true"
                              className="pointer-events-none absolute -top-5 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/95 px-1.5 py-0.5 font-sans text-[10px] leading-none font-extrabold whitespace-nowrap shadow-xs"
                              style={{
                                color:
                                  activeZoneObj?.colorVar ??
                                  'var(--tajweed-madd-permissible)',
                              }}
                            >
                              <span className="inline-flex items-center gap-0.5">
                                {Array.from({ length: audioTargetCounts }, (_, idx) => (
                                  <span
                                    key={idx}
                                    className="h-1.5 w-1.5 rounded-full transition-opacity"
                                    style={{
                                      backgroundColor:
                                        activeZoneObj?.colorVar ??
                                        'var(--tajweed-madd-permissible)',
                                      opacity: idx < audioCurrentBeat ? 1 : 0.25,
                                    }}
                                  />
                                ))}
                              </span>
                              {audioTargetCounts >= 4 ? (
                                <span className="tabular-nums">
                                  {audioCurrentBeat}/{audioTargetCounts}
                                </span>
                              ) : null}
                            </span>
                          ) : null}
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
                              zones={zones}
                              activeZoneIndex={activeZoneIdx}
                              activeHighlightColor={activeZoneObj?.colorVar}
                              highlightPronunciation={isHighlighted}
                              dimUpcomingZones={isSpotlightAyah && isHighlighted}
                              showActiveBg={false}
                              suppressMotion={!settings.tajweedMotionEffects}
                            />
                          </span>
                          {settings.showWbwInline && word.ro ? (
                            <span
                              dir="ltr"
                              className="mt-1 font-sans text-[10px] leading-tight font-medium text-[var(--text-secondary)]"
                            >
                              {word.ro}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                    <AyahRosette number={ayah.n} />
                  </div>
                );
              })()}

              {/* Primary & Optional On-Demand Translation */}
              <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
                {settings.primaryTranslation === 'roman' ? (
                  <p className="text-sm leading-relaxed text-[var(--text-primary)] sm:text-[15px]">
                    <InlineGlossaryText text={ayah.ro} onSelectEntry={onSelectGlossary} />
                  </p>
                ) : enText ? (
                  <p className="text-sm leading-relaxed text-[var(--text-primary)] sm:text-[15px]">
                    {enText}
                  </p>
                ) : (
                  <div className="h-5 w-3/4 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
                )}

                {showSecondary ? (
                  <div className="mt-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--bg-surface-muted)_65%,transparent)] px-3.5 py-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      {settings.primaryTranslation === 'roman'
                        ? 'Saheeh International'
                        : 'Roman Urdu · Hafiz Abdus Salam Bhutvi'}
                    </div>
                    {settings.primaryTranslation === 'roman' ? (
                      loadingEn && !enText ? (
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          Loading English translation...
                        </p>
                      ) : (
                        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                          {enText}
                        </p>
                      )
                    ) : (
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                        <InlineGlossaryText text={ayah.ro} onSelectEntry={onSelectGlossary} />
                      </p>
                    )}
                  </div>
                ) : null}

                {settings.showUrduScript && urText ? (
                  <p
                    dir="rtl"
                    className="font-urdu mt-2.5 text-base leading-loose text-[var(--text-secondary)]"
                  >
                    {urText}
                  </p>
                ) : null}
              </div>
            </article>
          );
        })}
      </section>

      {/* Portion Navigation Bar (for multi-portion surahs) */}
      {currentPortion && surah.portions.length > 1 ? (
        <section className="mt-7 flex flex-col items-stretch justify-between gap-4 border-t border-[var(--border-subtle)] px-1 pt-5 sm:flex-row sm:items-center">
          <div className="inline-flex items-center gap-2 text-[13px] font-medium sm:text-sm">
            {isPortionDone ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--accent-emerald)]">
                <CheckCircle2 className="h-4 w-4" />
                <span>Portion {currentPortion.rukuNo} Read</span>
              </span>
            ) : (
              <span className="text-[var(--text-secondary)]">
                Ayah {selectedAyahNumber ?? currentPortion.startAyah} of {currentPortion.endAyah}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-3">
            {activePortionIdx > 0 ? (
              <button
                type="button"
                onClick={() => selectPortion(activePortionIdx - 1)}
                className="rounded-full px-3 py-2 text-[13px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                ← Prev Portion
              </button>
            ) : null}
            <button
              type="button"
              disabled={!nextPortion}
              onClick={() => {
                onMarkPortionComplete(surah.id, currentPortion.rukuNo, surah.portions.length);
                selectPortion(activePortionIdx + 1);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--accent-emerald)] px-[18px] py-2.5 text-[13px] font-semibold text-[var(--accent-emerald-fg)] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_4px_12px_rgba(14,107,80,0.18)] transition hover:-translate-y-px hover:brightness-90 disabled:transform-none disabled:opacity-40"
            >
              <span>
                {nextPortion
                  ? `Next: Part ${nextPortion.rukuNo} (${nextPortion.startAyah}–${nextPortion.endAyah})`
                  : 'Next Portion'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      ) : null}

      {/* Next Surah Header (always visible at the end of a surah) */}
      {currentPortion && activePortionIdx >= surah.portions.length - 1 ? (
        nextSurah && onOpenNextSurah ? (
          <button
            type="button"
            onClick={() => {
              onMarkPortionComplete(surah.id, currentPortion.rukuNo, surah.portions.length);
              onOpenNextSurah();
            }}
            className="group w-full overflow-hidden rounded-3xl border border-[var(--accent-emerald)]/60 bg-[var(--bg-surface)] text-left shadow-xs transition hover:border-[var(--accent-emerald)] hover:shadow-md"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--accent-emerald-soft)_45%,var(--bg-surface))] px-5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-emerald)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-emerald-fg)]">
                  Next Surah
                </span>
                {isPortionDone ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-emerald-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-emerald)]">
                    <CheckCircle2 className="h-3 w-3" />
                    Surah Completed
                  </span>
                ) : null}
              </div>
              <span className="text-[11px] font-semibold text-[var(--accent-emerald)]">
                Tap to continue reading
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 p-5">
              <div className="flex min-w-0 items-center gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-emerald-soft)] text-sm font-extrabold text-[var(--accent-emerald)]">
                  {nextSurah.id}
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-extrabold text-[var(--text-primary)] group-hover:text-[var(--accent-emerald)] sm:text-lg">
                    Surah {nextSurah.nameSimple}
                  </h3>
                  <p className="truncate text-xs text-[var(--text-secondary)]">
                    {nextSurah.translationName} · {nextSurah.versesCount} Ayahs ·{' '}
                    {nextSurah.portionsCount}{' '}
                    {nextSurah.portionsCount === 1 ? 'portion' : 'portions'}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                <span className="font-quran text-2xl text-[var(--accent-emerald)] sm:text-3xl">
                  {nextSurah.nameArabic}
                </span>
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)] transition group-hover:translate-x-0.5">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </div>
          </button>
        ) : !nextSurah ? (
          <div className="rounded-3xl border border-[var(--accent-emerald)]/50 bg-[var(--accent-emerald-soft)]/50 p-5 text-center">
            <p className="text-sm font-extrabold text-[var(--text-primary)]">
              Surah {surah.nameSimple} Completed
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Mubarak! You have reached the end of the Quran (Surah An-Nas).
            </p>
          </div>
        ) : null
      ) : null}

      {settings.primaryTranslation === 'roman' ? (
        <p className="pt-2 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
          Roman Urdu &amp; Urdu translation: Hafiz Abdus Salam Bhutvi · English translation: Saheeh
          International
        </p>
      ) : null}
    </main>
  );
}
