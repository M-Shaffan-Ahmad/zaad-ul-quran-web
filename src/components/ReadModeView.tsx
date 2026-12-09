import { useEffect, useState, type CSSProperties } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Circle,
  Hand,
  Languages,
  Loader2,
  Square,
  Volume2,
} from 'lucide-react';
import { ArabicWord } from './ArabicWord';
import { InlineGlossaryText } from './InlineGlossaryText';
import { FEATURED_PORTIONS } from '../data/featuredPortions';
import type { ReciterInfo } from '../data/reciters';
import type { GlossaryEntry } from '../data/romanGlossary';
import { useAudioLetterGuide } from '../hooks/useAudioLetterGuide';
import type { AudioFrameSnapshot } from '../hooks/useQuranAudio';
import type {
  AyahData,
  ProgressState,
  QuranScript,
  SettingsState,
  SurahData,
  WordData,
} from '../types/quran';
import { getTajweedMotionKind } from '../utils/tajweedTiming';

interface ReadModeViewProps {
  surah: SurahData;
  initialPortionIndex?: number;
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
  onScriptChange: (script: QuranScript) => void;
  onRequestEnglish: () => void;
  onTogglePortionComplete: (surahId: number, rukuNo: number, totalPortions: number) => void;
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
}

const FONT_SIZE_CLASS: Record<SettingsState['fontScale'], string> = {
  sm: 'text-[26px] leading-[2.15]',
  md: 'text-[32px] leading-[2.25]',
  lg: 'text-[38px] leading-[2.35]',
};

export function ReadModeView({
  surah,
  initialPortionIndex = 0,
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
  onScriptChange,
  onRequestEnglish,
  onTogglePortionComplete,
  onRecordReadPosition,
  onPlayAyah,
  onPlayPortion,
  onStopAudio,
  subscribeAudioFrame,
  onInspectWord,
  onSelectGlossary,
  onJumpToTajweed,
}: ReadModeViewProps) {
  const [activePortionIdx, setActivePortionIdx] = useState(
    Math.min(initialPortionIndex, Math.max(0, surah.portions.length - 1))
  );
  const [expandedAltAyahs, setExpandedAltAyahs] = useState<Record<number, boolean>>({});
  const [autoAdvance, setAutoAdvance] = useState(false);

  useEffect(() => {
    setActivePortionIdx(Math.min(initialPortionIndex, Math.max(0, surah.portions.length - 1)));
  }, [initialPortionIndex, surah.id, surah.portions.length]);

  useEffect(() => {
    setExpandedAltAyahs({});
  }, [surah.id]);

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
    el.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [isPlayingPortion, playingKey, surah.id]);

  useEffect(() => {
    if (currentPortion) {
      onRecordReadPosition(surah.id, activePortionIdx, currentPortion.startAyah);
    }
  }, [activePortionIdx, currentPortion, onRecordReadPosition, surah.id]);

  const featuredInfo = currentPortion
    ? FEATURED_PORTIONS[`${surah.id}:${currentPortion.rukuNo}`]
    : undefined;
  const isPortionDone = currentPortion
    ? Boolean(progress.completedPortions[`${surah.id}:${currentPortion.rukuNo}`])
    : false;

  const isIndopak = settings.script === 'indopak';
  const quranFontClass = isIndopak ? 'font-quran-indopak' : 'font-quran-uthmani';

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-5 pb-[max(5rem,calc(env(safe-area-inset-bottom)+2.5rem))]">
      {/* Script Switcher + Bismillah Banner */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">
          Script: <strong className="text-[var(--text-primary)]">{isIndopak ? 'IndoPak' : 'Uthmani'}</strong>
        </span>
        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => onScriptChange('indopak')}
            className={`rounded-lg px-2.5 py-1 transition ${
              isIndopak
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            IndoPak
          </button>
          <button
            type="button"
            onClick={() => onScriptChange('uthmani')}
            className={`rounded-lg px-2.5 py-1 transition ${
              !isIndopak
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Uthmani
          </button>
        </div>
      </div>

      {/* Bismillah Banner */}
      {surah.bismillahPre ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-center">
          <p dir="rtl" className={`${quranFontClass} text-2xl text-[var(--text-primary)] sm:text-3xl`}>
            {isIndopak
              ? 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ'
              : 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Allah ke naam se jo be had rahm waala, nihaayat mehrbaan hai.
          </p>
        </div>
      ) : null}

      {/* Thematic Portion Switcher (for multi-portion Surahs) */}
      {surah.portions.length > 1 ? (
        <section aria-label="Thematic portions" className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
            <span>Thematic Portions ({surah.portions.length})</span>
            <span>Tap a portion to focus</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {surah.portions.map((portion, idx) => {
              const done = Boolean(progress.completedPortions[`${surah.id}:${portion.rukuNo}`]);
              const active = idx === activePortionIdx;
              return (
                <button
                  key={portion.rukuNo}
                  type="button"
                  onClick={() => setActivePortionIdx(idx)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                  <span>
                    Part {portion.rukuNo} ({portion.startAyah}–{portion.endAyah})
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Current Thematic Portion Card */}
      {currentPortion ? (
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--accent-gold-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-gold)]">
                  Portion {currentPortion.rukuNo} of {surah.portions.length} · Ayahs{' '}
                  {currentPortion.startAyah}–{currentPortion.endAyah}
                </span>
                {isPortionDone ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-emerald-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-emerald)]">
                    <CheckCircle2 className="h-3 w-3" />
                    Read
                  </span>
                ) : null}
              </div>

              <h2 className="text-base font-extrabold text-[var(--text-primary)] sm:text-lg">
                {featuredInfo
                  ? featuredInfo.titleRo
                  : `${surah.nameSimple} — Section ${currentPortion.rukuNo}`}
              </h2>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                {featuredInfo ? featuredInfo.summaryRo : currentPortion.summaryEn}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  isPlayingCurrentPortion
                    ? onStopAudio()
                    : onPlayPortion(surah.audioUrl, surah.id, portionAyahs, 0)
                }
                disabled={portionAyahs.length === 0}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                  isPlayingCurrentPortion
                    ? 'bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)] hover:border-[var(--accent-emerald)]'
                }`}
              >
                {isPlayingCurrentPortion && isLoadingAudio ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isPlayingCurrentPortion ? (
                  <Square className="h-3 w-3 fill-current" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                )}
                <span>{isPlayingCurrentPortion ? 'Stop Portion' : 'Play Portion'}</span>
              </button>

              <button
                type="button"
                aria-pressed={autoAdvance}
                onClick={() => setAutoAdvance((v) => !v)}
                title="When enabled, pressing Listen on any ayah continues automatically through the rest of the portion"
                className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  autoAdvance
                    ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>Auto-next: {autoAdvance ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => onJumpToTajweed(activePortionIdx, currentPortion.startAyah)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs font-bold text-[var(--text-primary)] transition hover:border-[var(--accent-emerald)]"
              >
                <Hand className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                <span>Practice Tajweed</span>
              </button>
            </div>
          </div>

          {featuredInfo || currentPortion.summaryUr ? (
            <details className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-secondary)]">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                <ChevronDown className="h-3.5 w-3.5" />
                <span>English / Urdu theme context</span>
              </summary>
              <div className="mt-2 space-y-2 rounded-xl bg-[var(--bg-surface-muted)] p-3">
                <p className="leading-relaxed">{currentPortion.summaryEn}</p>
                {currentPortion.summaryUr ? (
                  <p dir="rtl" className="font-urdu text-sm leading-loose text-[var(--text-primary)]">
                    {currentPortion.summaryUr}
                  </p>
                ) : null}
              </div>
            </details>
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
          const isAltExpanded = Boolean(expandedAltAyahs[ayah.n]);
          const showSecondary = settings.showBothTranslations || isAltExpanded;
          const enText = enMap?.[String(ayah.n)] ?? '';
          const urText = urMap?.[String(ayah.n)] ?? ayah.ur ?? '';

          return (
            <article
              key={ayah.n}
              id={`read-ayah-${surah.id}-${ayah.n}`}
              className={`rounded-3xl border bg-[var(--bg-surface)] p-4 shadow-xs transition sm:p-6 ${
                isPlayingThisAyah
                  ? 'border-[var(--accent-emerald)]/60'
                  : 'border-[var(--border-subtle)]'
              }`}
            >
              {/* Ayah Toolbar */}
              <div className="flex items-center justify-between gap-2 pb-3">
                <span className="inline-flex items-center rounded-lg bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-bold text-[var(--text-secondary)]">
                  {surah.id}:{ayah.n}
                </span>

                <div className="flex items-center gap-1.5">
                  {!settings.showBothTranslations ? (
                    <button
                      type="button"
                      onClick={() => toggleAltAyah(ayah.n)}
                      aria-expanded={isAltExpanded}
                      title={
                        settings.primaryTranslation === 'roman'
                          ? 'View Sahih International English for this ayah'
                          : 'View Roman Urdu for this ayah'
                      }
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                        isAltExpanded
                          ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Languages className="h-3.5 w-3.5" />
                      <span>
                        {settings.primaryTranslation === 'roman'
                          ? isAltExpanded
                            ? 'Hide EN'
                            : 'EN'
                          : isAltExpanded
                            ? 'Hide Roman'
                            : 'Roman'}
                      </span>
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
                    <span>{isPlayingThisAyah ? 'Stop' : 'Listen'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onJumpToTajweed(activePortionIdx, ayah.n)}
                    title="Practice this ayah with Finger-Glide Tajweed"
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent-emerald)] hover:text-[var(--text-primary)]"
                  >
                    <Hand className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                    <span className="hidden sm:inline">Glide</span>
                  </button>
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
                    className={`${quranFontClass} flex flex-wrap items-baseline gap-x-2 gap-y-2 py-2 ${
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
                          <span className="whitespace-nowrap">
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
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-strong)] font-sans text-xs font-bold text-[var(--text-secondary)]">
                      {ayah.n}
                    </span>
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
                        ? 'Sahih International'
                        : 'Roman Urdu'}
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

      {/* Portion Completion & Next Portion Bar */}
      {currentPortion ? (
        <section className="flex flex-col items-stretch justify-between gap-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() =>
              onTogglePortionComplete(surah.id, currentPortion.rukuNo, surah.portions.length)
            }
            className={`inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-xs font-bold transition sm:text-sm ${
              isPortionDone
                ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] ring-1 ring-[var(--accent-emerald)]'
                : 'bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)] shadow-xs hover:opacity-95'
            }`}
          >
            {isPortionDone ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>Portion {currentPortion.rukuNo} Completed</span>
              </>
            ) : (
              <>
                <Circle className="h-4 w-4" />
                <span>Mark Portion {currentPortion.rukuNo} Read</span>
              </>
            )}
          </button>

          {surah.portions.length > 1 ? (
            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <button
                type="button"
                disabled={activePortionIdx === 0}
                onClick={() => setActivePortionIdx((i) => Math.max(0, i - 1))}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
              >
                Prev Portion
              </button>
              <button
                type="button"
                disabled={activePortionIdx >= surah.portions.length - 1}
                onClick={() =>
                  setActivePortionIdx((i) => Math.min(surah.portions.length - 1, i + 1))
                }
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
              >
                Next Portion
              </button>
            </div>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
