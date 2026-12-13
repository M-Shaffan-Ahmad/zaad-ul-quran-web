import { useEffect, useState } from 'react';
import { BookOpen, RefreshCw } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import type { SurahMeta } from '../types/quran';
import {
  fetchChapterInfo,
  QfApiError,
  sanitizeQfHtml,
  type SurahChapterInfoData,
} from '../utils/quranFoundationApi';

interface SurahInfoDialogProps {
  open: boolean;
  onClose: () => void;
  surah: SurahMeta;
}

export function SurahInfoDialog({ open, onClose, surah }: SurahInfoDialogProps) {
  const [info, setInfo] = useState<SurahChapterInfoData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void fetchChapterInfo(surah.id, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setInfo(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        const code = err instanceof QfApiError ? err.code : 'QF_ERROR';
        const message =
          err instanceof Error ? err.message : 'Unable to load Surah background.';
        setError({ code, message });
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [open, surah.id, reloadTick]);

  const safeHtml = info?.text ? sanitizeQfHtml(info.text) : '';
  const revelationLabel =
    surah.revelationPlace.toLowerCase() === 'madinah' ? 'Madani' : 'Makki';

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Surah ${surah.nameSimple} (${surah.id})`}
      subtitle={`${surah.translationName} · Revelation context & themes`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-[var(--accent-emerald-soft)] px-2.5 py-0.5 font-bold text-[var(--accent-emerald)]">
              {revelationLabel}
            </span>
            <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 font-semibold text-[var(--text-secondary)]">
              {surah.versesCount} Ayahs
            </span>
            <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 font-semibold text-[var(--text-secondary)]">
              {surah.portionsCount} {surah.portionsCount === 1 ? 'Portion' : 'Portions'}
            </span>
          </div>
          <span className="font-quran text-2xl text-[var(--accent-emerald)]" dir="rtl">
            {surah.nameArabic}
          </span>
        </div>

        {loading ? (
          <div className="space-y-2.5 py-2" aria-label="Loading Surah background">
            <div className="h-4 w-5/6 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-4 w-full animate-pulse rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-4 w-11/12 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-4 w-3/4 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
          </div>
        ) : error ? (
          <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4">
            <p className="text-xs font-semibold text-[var(--accent-rose)]">{error.message}</p>
            {error.code === 'QF_NOT_CONFIGURED' ? (
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Set <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5">QF_CLIENT_ID</code>{' '}
                and <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5">QF_CLIENT_SECRET</code>{' '}
                in your deployment environment to enable live Surah background info.
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-emerald)]"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {info?.shortText ? (
              <p className="rounded-2xl border border-[var(--accent-emerald)]/30 bg-[var(--accent-emerald-soft)]/35 p-3.5 text-xs leading-relaxed font-medium text-[var(--text-primary)] sm:text-sm">
                {info.shortText}
              </p>
            ) : null}

            {safeHtml ? (
              <div
                className="space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm [&_h2]:mt-3 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:text-[var(--text-primary)] [&_h3]:mt-2.5 [&_h3]:text-xs [&_h3]:font-bold [&_h3]:text-[var(--text-primary)] [&_p]:leading-relaxed"
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            ) : null}

            {info?.sourceName ? (
              <p className="text-[11px] italic text-[var(--text-muted)]">
                Source: {info.sourceName}
              </p>
            ) : null}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
            <span>Chapter {surah.id} Info</span>
          </span>
          <span>Powered by Quran Foundation Content API</span>
        </div>
      </div>
    </ModalDialog>
  );
}
