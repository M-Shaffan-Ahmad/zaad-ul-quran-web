import { useEffect, useState } from 'react';
import { BookOpen, RefreshCw } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import type { AyahData, QuranScript } from '../types/quran';
import {
  fetchIbnKathirTafsir,
  QfApiError,
  sanitizeQfHtml,
  type IbnKathirTafsirData,
} from '../utils/quranFoundationApi';
import { sanitizeArabicDisplay } from '../utils/tajweedTiming';

interface TafsirDialogProps {
  open: boolean;
  onClose: () => void;
  surahId: number;
  surahName: string;
  ayah: AyahData | null;
  script: QuranScript;
}

export function TafsirDialog({
  open,
  onClose,
  surahId,
  surahName,
  ayah,
  script,
}: TafsirDialogProps) {
  const [data, setData] = useState<IbnKathirTafsirData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!open || !ayah) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void fetchIbnKathirTafsir(surahId, ayah.n, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        const code = err instanceof QfApiError ? err.code : 'QF_ERROR';
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to load Tafsir Ibn Kathir right now.';
        setError({ code, message });
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [open, surahId, ayah, reloadTick]);

  const arabicPreview = ayah
    ? ayah.w
        .map((w) =>
          sanitizeArabicDisplay(script === 'indopak' ? w.ti || w.t : w.t).trim()
        )
        .join(' ')
    : '';

  const safeHtml = data?.text ? sanitizeQfHtml(data.text) : '';

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={ayah ? `Tafsir Ibn Kathir · ${surahName} ${surahId}:${ayah.n}` : 'Tafsir Ibn Kathir'}
      subtitle="Abridged commentary via Quran Foundation Content API"
    >
      <div className="space-y-4">
        {ayah ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5">
            <p
              dir="rtl"
              className={`${
                script === 'indopak' ? 'font-quran-indopak' : 'font-quran-uthmani'
              } text-xl leading-[2.1] text-[var(--text-primary)]`}
            >
              {arabicPreview}
            </p>
            {ayah.ro ? (
              <p className="mt-2 border-t border-[var(--border-subtle)] pt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                {ayah.ro}
              </p>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-2.5 py-2" aria-label="Loading Tafsir Ibn Kathir">
            <div className="h-4 w-3/4 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-4 w-full animate-pulse rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-4 w-11/12 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
          </div>
        ) : error ? (
          <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4">
            <p className="text-xs font-semibold text-[var(--accent-rose)]">{error.message}</p>
            {error.code === 'QF_NOT_CONFIGURED' ? (
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Set <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5">QF_CLIENT_ID</code>{' '}
                and <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5">QF_CLIENT_SECRET</code>{' '}
                in your deployment environment to enable live Tafsir Ibn Kathir.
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
        ) : safeHtml ? (
          <div
            className="space-y-3 text-sm leading-relaxed text-[var(--text-primary)] [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--accent-emerald)] [&_blockquote]:pl-3 [&_blockquote]:italic [&_h2]:mt-3 [&_h2]:text-sm [&_h2]:font-bold [&_h3]:mt-2.5 [&_h3]:text-sm [&_h3]:font-bold [&_p]:leading-relaxed [&_p]:text-[var(--text-secondary)]"
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            No Tafsir Ibn Kathir entry was returned for this ayah.
          </p>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
            <span>{data?.resourceName || 'Tafsir Ibn Kathir (Abridged)'}</span>
          </span>
          <span>Powered by Quran Foundation Content API</span>
        </div>
      </div>
    </ModalDialog>
  );
}
