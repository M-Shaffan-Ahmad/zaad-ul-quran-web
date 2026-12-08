import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Hand,
  Info,
  Loader2,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { ArabicWord } from './ArabicWord';
import { getRuleInfo } from '../data/tajweedRules';
import { useTajweedGlide } from '../hooks/useTajweedGlide';
import type {
  AyahData,
  SettingsState,
  SurahData,
  TajweedCue,
  WordData,
} from '../types/quran';

interface TajweedGlideViewProps {
  surah: SurahData;
  initialPortionIndex?: number;
  focusAyahNumber?: number | null;
  settings: SettingsState;
  playingKey: string | null;
  activeWordKey: string | null;
  isLoadingAudio: boolean;
  audioError: string | null;
  onCalibrated: (msPerWeight: number) => void;
  onAyahPracticed: (surahId: number, ayahNumber: number, cleanWords: number, totalWords: number) => void;
  onPlayWord: (audioUrl: string, startMs: number, endMs: number, wordKey: string) => void;
  onPlayAyah: (audioUrl: string, surahId: number, ayah: AyahData) => void;
  onStopAudio: () => void;
  onInspectWord: (word: WordData, ayahNumber: number) => void;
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

function cueBannerText(cue: TajweedCue, iqlabMet: boolean): string {
  switch (cue) {
    case 'iqlab':
      return iqlabMet
        ? 'Iqlab gesture detected! Hold Meem sound cleanly'
        : 'Iqlab — dip ↑↓ or circle slightly & hold 2 counts';
    case 'madd_long':
      return 'Long Madd — slow your glide & hold 4–6 counts';
    case 'ghunnah':
      return 'Ghunnah / Nasal — steady hold ~2 counts';
    case 'qalqalah':
      return 'Qalqalah — crisp echo bounce';
    case 'madd':
      return 'Madd Asli — gentle 2-count stretch';
    default:
      return 'Glide smoothly at your natural silent reading pace';
  }
}

function speedLabel(msPerWeight: number): string {
  if (msPerWeight >= 210) return 'Slow & Reflective';
  if (msPerWeight <= 130) return 'Brisk Pace';
  return 'Balanced Pace';
}

export function TajweedGlideView({
  surah,
  initialPortionIndex = 0,
  focusAyahNumber = null,
  settings,
  playingKey,
  activeWordKey,
  isLoadingAudio,
  audioError,
  onCalibrated,
  onAyahPracticed,
  onPlayWord,
  onPlayAyah,
  onStopAudio,
  onInspectWord,
}: TajweedGlideViewProps) {
  const [activePortionIdx, setActivePortionIdx] = useState(
    Math.min(initialPortionIndex, Math.max(0, surah.portions.length - 1))
  );

  useEffect(() => {
    setActivePortionIdx(Math.min(initialPortionIndex, Math.max(0, surah.portions.length - 1)));
  }, [initialPortionIndex, surah.id, surah.portions.length]);

  const currentPortion = surah.portions[activePortionIdx] ?? surah.portions[0];
  const portionAyahs = currentPortion
    ? surah.ayahs.filter(
        (a) => a.n >= currentPortion.startAyah && a.n <= currentPortion.endAyah
      )
    : surah.ayahs;

  const {
    practiceByAyah,
    hud,
    calibrating,
    calActiveKey,
    calVisitedCount,
    handleAyahPointerDown,
    handleAyahPointerMove,
    handleAyahPointerEnd,
    clearAyahPractice,
    handleCalibrationDown,
    handleCalibrationMove,
    handleCalibrationEnd,
  } = useTajweedGlide({
    surahId: surah.id,
    ayahs: portionAyahs,
    msPerWeight: settings.msPerWeight,
    onCalibrated,
    onAyahPracticed,
  });

  useEffect(() => {
    if (!focusAyahNumber) return;
    const target = document.getElementById(`glide-ayah-${surah.id}-${focusAyahNumber}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusAyahNumber, surah.id, activePortionIdx]);

  const isIndopak = settings.script === 'indopak';
  const quranFontClass = isIndopak ? 'font-quran-indopak' : 'font-quran-uthmani';
  const calibrationWords = isIndopak ? CALIBRATION_WORDS_INDOPAK : CALIBRATION_WORDS_UTHMANI;

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-5 pb-20">
      {/* Intro & Calibration Card */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-emerald-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-emerald)]">
              <Hand className="h-3.5 w-3.5" />
              <span>Silent Finger-Glide Tajweed Coach</span>
            </div>
            <h2 className="text-base font-extrabold text-[var(--text-primary)] sm:text-lg">
              Dil mein padho, ungli phero — Tajweed mistakes khud highlight hongi.
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-[var(--text-secondary)]">
              No mic or reading aloud needed. Slide your thumb/cursor right-to-left over any ayah.
              If you rush a <strong className="text-[var(--text-primary)]">Madd</strong> or{' '}
              <strong className="text-[var(--text-primary)]">Ghunnah</strong>, or skip the{' '}
              <strong className="text-[var(--tajweed-iqlab)]">Iqlab ↑↓ dip/circle</strong>, we flag
              the word so you can tap &amp; listen to Al-Husary (Muallim).
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs">
            <Gauge className="h-4 w-4 text-[var(--accent-emerald)]" />
            <div>
              <div className="font-bold text-[var(--text-primary)]">
                {speedLabel(settings.msPerWeight)}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {settings.msPerWeight} ms/unit · {settings.calibrated ? 'Calibrated' : 'Default'}
              </div>
            </div>
          </div>
        </div>

        {/* 5-second Calibration Strip */}
        <div className="mt-4 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-muted)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              Step 1 · Calibrate your silent speed (glide R→L across Bismillah):
            </span>
            <div className="flex items-center gap-1.5">
              {[
                { label: 'Slow', val: 230 },
                { label: 'Balanced', val: 165 },
                { label: 'Fast', val: 120 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onCalibrated(preset.val)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                    Math.abs(settings.msPerWeight - preset.val) < 20
                      ? 'bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div
            dir="rtl"
            onPointerDown={handleCalibrationDown}
            onPointerMove={handleCalibrationMove}
            onPointerUp={handleCalibrationEnd}
            onPointerCancel={handleCalibrationEnd}
            className={`glide-surface ${quranFontClass} mt-3 flex cursor-ew-resize flex-wrap items-center justify-center gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-3xl select-none`}
          >
            {calibrationWords.map((cw) => (
              <span
                key={cw.key}
                data-cal-key={cw.key}
                className={`rounded-xl px-2.5 py-1 transition ${
                  calActiveKey === cw.key
                    ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] ring-2 ring-[var(--accent-emerald)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                {cw.arabic}
              </span>
            ))}
          </div>
          <p className="mt-2 text-center text-[11px] text-[var(--text-muted)]">
            {calibrating
              ? `Reading pace detected (${calVisitedCount}/4 words)... release after last word`
              : 'Touch & drag right-to-left over all 4 words to auto-tune your personal speed.'}
          </p>
        </div>

        {/* Rule Legend */}
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tajweed-madd)]" />
            Madd (Hold 4–6 counts)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tajweed-ghunnah)]" />
            Ghunnah / Ikhfa (Hold 2 counts)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tajweed-iqlab)]" />
            Iqlab (Dip ↑↓ or small circle)
          </span>
        </div>
      </section>

      {/* Portion Switcher for multi-portion Surahs */}
      {surah.portions.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {surah.portions.map((portion, idx) => (
            <button
              key={portion.rukuNo}
              type="button"
              onClick={() => setActivePortionIdx(idx)}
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

      {/* Live Sticky HUD while gliding */}
      {hud.activeWordKey ? (
        <div className="sticky top-[62px] z-20 rounded-2xl border border-[var(--accent-emerald)] bg-[var(--bg-elevated)] px-4 py-2.5 shadow-md">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className={`${quranFontClass} text-2xl text-[var(--text-primary)]`}>
                {(() => {
                  const found = portionAyahs
                    .find((a) => a.n === hud.ayahNumber)
                    ?.w.find((w) => `${surah.id}:${hud.ayahNumber}:${w.i}` === hud.activeWordKey);
                  return found ? (isIndopak ? found.ti || found.t : found.t) : hud.wordText;
                })()}
              </span>
              <span className="truncate text-xs font-bold text-[var(--accent-emerald)]">
                {cueBannerText(hud.liveCue, hud.iqlabGestureMet)}
              </span>
            </div>
            <span className="shrink-0 text-[11px] font-bold text-[var(--text-secondary)]">
              {Math.min(100, Math.round(hud.progressRatio * 100))}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
            <div
              className="h-full rounded-full bg-[var(--accent-emerald)] transition-all duration-75"
              style={{ width: `${Math.min(100, Math.round(hud.progressRatio * 100))}%` }}
            />
          </div>
        </div>
      ) : null}

      {audioError ? (
        <div className="rounded-2xl border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent-rose)]">
          {audioError}
        </div>
      ) : null}

      {/* Ayah Glide Cards */}
      <section className="space-y-4">
        {portionAyahs.map((ayah) => {
          const ayahState = practiceByAyah[ayah.n];
          const ayahAudioKey = `ayah:${surah.id}:${ayah.n}`;
          const isPlayingThisAyah = playingKey === ayahAudioKey;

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
              <div className="flex items-center justify-between gap-2 pb-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-bold text-[var(--text-secondary)]">
                    {surah.id}:{ayah.n}
                  </span>
                  {ayahState ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                      {ayahState.flaggedWords.length === 0 ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                          <span className="text-[var(--accent-emerald)]">
                            {ayahState.cleanCount}/{ayahState.totalCount} steady
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
                          <span className="text-[var(--accent-amber)]">
                            {ayahState.flaggedWords.length} word
                            {ayahState.flaggedWords.length > 1 ? 's' : ''} rushed
                          </span>
                        </>
                      )}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Slide finger right → left across words
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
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

              {/* Glide Interactive Surface */}
              <div
                dir="rtl"
                onPointerDown={handleAyahPointerDown}
                onPointerMove={handleAyahPointerMove}
                onPointerUp={handleAyahPointerEnd}
                onPointerCancel={handleAyahPointerEnd}
                className={`glide-surface ${quranFontClass} tajweed-active mt-1 flex cursor-ew-resize flex-wrap items-center gap-x-2 gap-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-4 text-[33px] leading-[2.2] sm:px-5 sm:text-[38px]`}
              >
                {ayah.w.map((word) => {
                  const wordKey = `${surah.id}:${ayah.n}:${word.i}`;
                  const isGlideActive = hud.activeWordKey === wordKey;
                  const isAudioActive = activeWordKey === wordKey;
                  const wordResult = ayahState?.resultsByWordKey[wordKey];

                  let stateClass = '';
                  if (isGlideActive || isAudioActive) {
                    stateClass =
                      'bg-[var(--accent-emerald-soft)] ring-2 ring-[var(--accent-emerald)] scale-[1.03]';
                  } else if (wordResult?.status === 'rushed') {
                    stateClass =
                      'bg-[var(--accent-amber-soft)] ring-1 ring-[var(--accent-amber)]';
                  } else if (wordResult?.status === 'iqlab_gesture') {
                    stateClass =
                      'bg-[color-mix(in_srgb,var(--tajweed-iqlab)_16%,transparent)] ring-1 ring-dashed ring-[var(--tajweed-iqlab)]';
                  } else if (wordResult?.status === 'clean') {
                    stateClass = 'bg-[var(--accent-emerald-soft)]/70';
                  }

                  return (
                    <span
                      key={word.i}
                      data-word-key={wordKey}
                      className={`relative inline-flex items-center rounded-xl px-2 py-0.5 transition ${stateClass}`}
                    >
                      <ArabicWord
                        word={word}
                        script={settings.script}
                        showTajweedColors={settings.showTajweedColors}
                      />
                      {word.g === 'iqlab' ? (
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-0.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[var(--tajweed-iqlab)]"
                        />
                      ) : null}
                    </span>
                  );
                })}
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-strong)] font-sans text-xs font-bold text-[var(--text-secondary)]">
                  {ayah.n}
                </span>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {ayah.ro}
              </p>

              {/* Review Bar for Flagged Words */}
              {ayahState && ayahState.flaggedWords.length > 0 ? (
                <div className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-amber)]">
                    Tap a flagged word to listen &amp; fix Tajweed
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ayahState.flaggedWords.map((item) => {
                      const primaryRule = item.word.r[0]
                        ? getRuleInfo(item.word.r[0]).label
                        : 'Pacing';
                      const isPlayingWord = playingKey === item.wordKey;

                      return (
                        <div
                          key={item.wordKey}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 pr-2"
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
                              {isIndopak ? item.word.ti || item.word.t : item.word.t}
                            </span>
                            <span className="text-[11px] text-[var(--text-secondary)]">
                              {item.status === 'iqlab_gesture'
                                ? 'Iqlab (dip ↑↓ + hold)'
                                : `${primaryRule} (${item.actualMs}ms / ${item.expectedMs}ms)`}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onInspectWord(item.word, ayah.n)}
                            aria-label="Inspect word Tajweed rule"
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                          >
                            <Info className="h-3.5 w-3.5" />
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
    </main>
  );
}
