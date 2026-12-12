import type { PointerEvent as ReactPointerEvent } from 'react';
import { CheckCircle2, Gauge, Hand, Sparkles, X } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import type { ReciterInfo } from '../data/reciters';
import type { QuranScript } from '../types/quran';

interface CalibrationWord {
  key: string;
  arabic: string;
}

interface GlideCalibrationModalProps {
  open: boolean;
  onClose: () => void;
  onSkip: () => void;
  script: QuranScript;
  activeReciter: ReciterInfo;
  calibrationWords: CalibrationWord[];
  calibrating: boolean;
  calActiveKey: string | null;
  calVisitedCount: number;
  calError: string | null;
  calibrated: boolean;
  justCalibrated: boolean;
  paceMultiplier: number;
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
}

export function GlideCalibrationModal({
  open,
  onClose,
  onSkip,
  script,
  activeReciter,
  calibrationWords,
  calibrating,
  calActiveKey,
  calVisitedCount,
  calError,
  calibrated,
  justCalibrated,
  paceMultiplier,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: GlideCalibrationModalProps) {
  const quranFontClass =
    script === 'indopak' ? 'font-quran-indopak' : 'font-quran-uthmani';

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="10-Second Glide Calibration"
      hideDefaultHeader
      ariaLabel="10-Second Interactive Glide Calibration"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-emerald-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-emerald)]">
              <Sparkles className="h-3 w-3" />
              <span>10-Second Pace Calibration</span>
            </span>
            <h2 className="text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
              Apni natural reading speed set karein
            </h2>
          </div>

          <button
            type="button"
            onClick={onSkip}
            aria-label="Close calibration"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Start your thumb or cursor on{' '}
          <strong className="text-[var(--text-primary)]">بِسْمِ</strong> and glide right-to-left
          across all 4 words while reciting silently in your heart. The Tajweed rail will tune
          automatically around <strong className="text-[var(--text-primary)]">{activeReciter.shortName}</strong>.
        </p>

        <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <Gauge className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
            <span>Target Qari: {activeReciter.shortName}</span>
          </div>
          <div className="flex items-center gap-1" aria-label={`Step ${calVisitedCount} of 4`}>
            {[1, 2, 3, 4].map((step) => (
              <span
                key={step}
                className={`h-2 w-5 rounded-full transition-colors ${
                  calVisitedCount >= step
                    ? 'bg-[var(--accent-emerald)]'
                    : 'bg-[var(--border-strong)]'
                }`}
              />
            ))}
          </div>
        </div>

        <div
          dir="rtl"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className={`glide-surface ${quranFontClass} flex cursor-ew-resize items-center justify-between gap-2 rounded-2xl border-2 border-dashed border-[var(--accent-emerald)]/50 bg-[var(--bg-surface)] px-4 py-5 text-3xl shadow-xs sm:px-6 sm:text-4xl`}
        >
          {calibrationWords.map((cw) => {
            const active = calActiveKey === cw.key;
            return (
              <span
                key={cw.key}
                data-cal-key={cw.key}
                className={`rounded-xl px-2.5 py-1.5 transition ${
                  active
                    ? 'scale-105 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] ring-2 ring-[var(--accent-emerald)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                {cw.arabic}
              </span>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-1.5 text-center text-xs">
          <Hand className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
          <span
            className={
              calError
                ? 'font-semibold text-[var(--accent-rose)]'
                : 'font-medium text-[var(--text-secondary)]'
            }
          >
            {calibrating
              ? `Gliding R → L · ${calVisitedCount}/4 words detected — keep going!`
              : calError
                ? calError
                : '← Slide smoothly from right to left across Bismillah'}
          </span>
        </div>

        {justCalibrated || calibrated ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--accent-emerald)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Pace synced to {paceMultiplier.toFixed(2)}× ({activeReciter.shortName})
              </span>
            </div>
            {justCalibrated ? (
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 rounded-xl bg-[var(--accent-emerald)] px-3.5 py-2 text-xs font-bold text-[var(--accent-emerald-fg)] transition hover:opacity-95"
              >
                Start Gliding
              </button>
            ) : null}
          </div>
        ) : null}

        {!justCalibrated ? (
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onSkip}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
            >
              Skip — use {activeReciter.shortName} pace
            </button>
          </div>
        ) : null}
      </div>
    </ModalDialog>
  );
}
