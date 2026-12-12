import { useEffect, useState } from 'react';
import { Check, Copy, Download, Loader2, Share2 } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import {
  renderReflectionCard,
  shareReflectionCard,
  type CardFormat,
  type CardTheme,
  type ReflectionCardPayload,
  type RenderedReflectionCard,
} from '../utils/reflectionCard';

interface ShareCardDialogProps {
  payload: ReflectionCardPayload | null;
  onClose: () => void;
}

export function ShareCardDialog({ payload, onClose }: ShareCardDialogProps) {
  const [format, setFormat] = useState<CardFormat>('story');
  const [theme, setTheme] = useState<CardTheme>('emerald');
  const [rendered, setRendered] = useState<RenderedReflectionCard | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!payload) {
      setRendered(null);
      setRenderError(null);
      setShareStatus(null);
      return;
    }

    let cancelled = false;
    setRendering(true);
    setRenderError(null);
    setShareStatus(null);

    void renderReflectionCard(payload, { format, theme })
      .then((res) => {
        if (!cancelled) {
          setRendered(res);
          setRendering(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRenderError('Card preview generate nahi ho saka.');
          setRendering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [payload, format, theme]);

  const handleShare = async () => {
    if (!payload || !rendered) return;
    setShareStatus(null);
    const title =
      payload.kind === 'ayah'
        ? `Surah ${payload.surahName} (${payload.surahId}:${payload.ayahNumber}) — Zaad ul Quran`
        : `${payload.roman} — Zaad ul Quran`;
    const text =
      payload.kind === 'ayah'
        ? `${payload.romanText} (${payload.surahName} ${payload.surahId}:${payload.ayahNumber})`
        : `${payload.roman}: ${payload.simpleRo}`;

    const outcome = await shareReflectionCard({
      blob: rendered.blob,
      filename: rendered.filename,
      title,
      text,
      url: payload.deepLinkUrl,
    });

    if (outcome === 'downloaded') {
      setShareStatus('PNG downloaded & link copied — ready for WhatsApp Status or Stories!');
    } else if (outcome === 'shared') {
      setShareStatus('Shared successfully!');
    }
  };

  const handleDownload = () => {
    if (!rendered) return;
    const link = document.createElement('a');
    link.href = rendered.dataUrl;
    link.download = rendered.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setShareStatus('Card PNG saved to device.');
  };

  const handleCopyLink = async () => {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload.deepLinkUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <ModalDialog
      open={Boolean(payload)}
      onClose={onClose}
      title="WhatsApp & Story Card"
      subtitle="Share Arabic, Roman Urdu & direct deep link"
    >
      <div className="space-y-4">
        {/* Format & Theme Pickers */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setFormat('story')}
              className={`rounded-lg px-3 py-1.5 transition ${
                format === 'story'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Status 9:16
            </button>
            <button
              type="button"
              onClick={() => setFormat('post')}
              className={`rounded-lg px-3 py-1.5 transition ${
                format === 'post'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Card 4:5
            </button>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTheme('emerald')}
              className={`rounded-lg px-3 py-1.5 transition ${
                theme === 'emerald'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Emerald Night
            </button>
            <button
              type="button"
              onClick={() => setTheme('parchment')}
              className={`rounded-lg px-3 py-1.5 transition ${
                theme === 'parchment'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Warm Parchment
            </button>
          </div>
        </div>

        {/* Live Card Preview */}
        <div className="flex items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
          {rendering ? (
            <div className="flex h-64 items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-emerald)]" />
              <span>Rendering reflection card...</span>
            </div>
          ) : renderError ? (
            <p className="py-10 text-xs text-[var(--accent-rose)]">{renderError}</p>
          ) : rendered ? (
            <img
              src={rendered.dataUrl}
              alt="Shareable Quran reflection card preview"
              className="max-h-[48vh] w-auto rounded-xl shadow-md"
            />
          ) : null}
        </div>

        {shareStatus ? (
          <p className="rounded-xl bg-[var(--accent-emerald-soft)] px-3 py-2 text-center text-xs font-semibold text-[var(--accent-emerald)]">
            {shareStatus}
          </p>
        ) : null}

        {/* Actions */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={!rendered || rendering}
            onClick={() => void handleShare()}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent-emerald)] px-4 py-2.5 text-xs font-bold text-[var(--accent-emerald-fg)] transition hover:opacity-95 disabled:opacity-50"
          >
            <Share2 className="h-4 w-4" />
            <span>Share to WhatsApp / Stories</span>
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={!rendered || rendering}
              onClick={handleDownload}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>PNG</span>
            </button>

            <button
              type="button"
              disabled={!payload}
              onClick={() => void handleCopyLink()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-50"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                  <span className="text-[var(--accent-emerald)]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
