import { Loader2, Share2, Volume2 } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { ArabicWord } from './ArabicWord';
import { WordClusterDrill } from './WordClusterDrill';
import type { ReciterInfo } from '../data/reciters';
import { getRuleInfo } from '../data/tajweedRules';
import type { QuranScript, WordData } from '../types/quran';

interface WordInspectorDialogProps {
  open: boolean;
  onClose: () => void;
  word: WordData | null;
  prevWord?: WordData;
  nextWord?: WordData;
  script: QuranScript;
  surahId: number;
  ayahNumber: number;
  audioUrl: string;
  reciter: ReciterInfo;
  paceMultiplier: number;
  showTajweedColors: boolean;
  tajweedMotionEffects?: boolean;
  playingKey: string | null;
  isLoadingAudio: boolean;
  onPlayWord: (audioUrl: string, startMs: number, endMs: number, wordKey: string) => void;
  onShareWord?: () => void;
}

export function WordInspectorDialog({
  open,
  onClose,
  word,
  prevWord,
  nextWord,
  script,
  surahId,
  ayahNumber,
  audioUrl,
  reciter,
  paceMultiplier,
  showTajweedColors,
  tajweedMotionEffects = true,
  playingKey,
  isLoadingAudio,
  onPlayWord,
  onShareWord,
}: WordInspectorDialogProps) {
  if (!word) {
    return (
      <ModalDialog open={open} onClose={onClose} title="Word Details">
        <div />
      </ModalDialog>
    );
  }

  const wordKey = `${surahId}:${ayahNumber}:${word.i}`;
  const isPlayingThis = playingKey === wordKey;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Word Breakdown & Tajweed"
      subtitle={`Surah ${surahId} · Ayah ${ayahNumber} · Word ${word.i}`}
    >
      <div className="space-y-4">
        <div className="flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-5 text-center">
          <div
            dir="rtl"
            className={`${
              script === 'indopak' ? 'font-quran-indopak' : 'font-quran-uthmani'
            } tajweed-active whitespace-pre text-4xl leading-relaxed`}
          >
            <ArabicWord word={word} script={script} showTajweedColors />
          </div>
          <p className="mt-2 text-base font-bold text-[var(--accent-emerald)]">
            {word.ro || '—'}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">{word.en || '—'}</p>

          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPlayWord(audioUrl, word.a0, word.a1, wordKey)}
              disabled={!audioUrl || word.a0 < 0}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-emerald)] px-4 py-2 text-xs font-semibold text-[var(--accent-emerald-fg)] transition hover:opacity-95 disabled:opacity-50"
            >
              {isPlayingThis && isLoadingAudio ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              <span>{isPlayingThis ? 'Playing Qari Audio...' : `Listen (${reciter.shortName})`}</span>
            </button>

            {onShareWord ? (
              <button
                type="button"
                onClick={onShareWord}
                aria-label="Share word reflection card"
                title="Share WhatsApp / Story card"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent-emerald)] hover:text-[var(--accent-emerald)]"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </button>
            ) : null}
          </div>
        </div>

        <WordClusterDrill
          word={word}
          prevWord={prevWord}
          nextWord={nextWord}
          script={script}
          reciter={reciter}
          paceMultiplier={paceMultiplier}
          showTajweedColors={showTajweedColors}
          tajweedMotionEffects={tajweedMotionEffects}
        />

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Tajweed Rules in This Word
          </h3>
          {word.r.length === 0 ? (
            <p className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 text-xs text-[var(--text-secondary)]">
              Is lafz mein koi khaas hold ya heavy Tajweed rule nahi hai—saaf makhraj ke saath natural pace mein padhein.
            </p>
          ) : (
            <div className="mt-2 space-y-2.5">
              {word.r.map((ruleKey) => {
                const info = getRuleInfo(ruleKey);
                return (
                  <div
                    key={ruleKey}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: info.colorVar }}
                        />
                        <span className="text-xs font-bold text-[var(--text-primary)]">
                          {info.label}
                        </span>
                        <span className="font-quran text-sm text-[var(--text-secondary)]">
                          {info.arabicName}
                        </span>
                      </div>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{ backgroundColor: info.badgeBg, color: info.colorVar }}
                      >
                        {info.countsHint}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {info.tipRo}
                    </p>
                    {info.gestureHint ? (
                      <p className="mt-2 rounded-lg bg-[var(--bg-surface-muted)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                        Glide Tip: {info.gestureHint}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
