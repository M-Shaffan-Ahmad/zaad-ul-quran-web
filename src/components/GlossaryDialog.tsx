import { useEffect, useMemo, useState } from 'react';
import { Bookmark, BookmarkCheck, Share2, Sparkles, X } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { getUrduForWord, PATTERN_URDU, type GlossaryEntry } from '../data/romanGlossary';
import type { SavedWordItem } from '../types/quran';

interface GlossaryDialogProps {
  open: boolean;
  onClose: () => void;
  entry: GlossaryEntry | null;
  matchedWord?: string;
  savedWords: Record<string, SavedWordItem>;
  onToggleSave: (item: Omit<SavedWordItem, 'savedAt'>) => void;
  onSelectVariant: (variantWord: string) => void;
  onShareWord?: (payload: {
    roman: string;
    urdu: string;
    english: string;
    simpleRo: string;
    nuance: string;
  }) => void;
}

export function GlossaryDialog({
  open,
  onClose,
  entry,
  matchedWord,
  savedWords,
  onToggleSave,
  onSelectVariant,
  onShareWord,
}: GlossaryDialogProps) {
  // Preserve last content briefly while bottom-sheet exit animation finishes
  const [cached, setCached] = useState<{ entry: GlossaryEntry; matchedWord?: string } | null>(
    entry ? { entry, matchedWord } : null
  );

  useEffect(() => {
    if (entry) {
      setCached({ entry, matchedWord });
    }
  }, [entry, matchedWord]);

  const activeEntry = entry ?? cached?.entry ?? null;
  const activeMatched = entry ? matchedWord : cached?.matchedWord;

  const displayRoman = activeMatched || activeEntry?.term || '';
  const displayUrdu = activeEntry ? getUrduForWord(activeEntry, activeMatched) : '';
  const wordKey = (activeMatched || activeEntry?.id || '').toLowerCase();
  const isSaved = Boolean(wordKey && savedWords[wordKey]);

  const wordFamily = useMemo(() => {
    if (!activeEntry) return [];
    const seenUrdu = new Set<string>([displayUrdu]);
    const items: Array<{ pattern: string; urdu: string }> = [];

    for (const pattern of activeEntry.patterns) {
      const urdu = PATTERN_URDU[pattern.toLowerCase()];
      if (!urdu || seenUrdu.has(urdu)) continue;
      seenUrdu.add(urdu);
      items.push({ pattern, urdu });
    }
    return items;
  }, [activeEntry, displayUrdu]);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={displayRoman || 'Word Meaning'}
      hideDefaultHeader
      ariaLabel={displayRoman || 'Word Meaning'}
    >
      {activeEntry ? (
        <div className="space-y-4">
          {/* Top Action Strip */}
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-emerald-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-emerald)]">
              <Sparkles className="h-3 w-3" />
              <span>Quranic Word</span>
            </span>

            <div className="flex items-center gap-2">
              {onShareWord ? (
                <button
                  type="button"
                  onClick={() =>
                    onShareWord({
                      roman: displayRoman,
                      urdu: displayUrdu,
                      english: activeEntry.english,
                      simpleRo: activeEntry.simpleRo,
                      nuance: activeEntry.nuance,
                    })
                  }
                  aria-label={`Share ${displayRoman} card`}
                  title="Share WhatsApp / Story card"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--accent-emerald)] hover:text-[var(--accent-emerald)]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                </button>
              ) : null}

              <button
                type="button"
                onClick={() =>
                  onToggleSave({
                    key: wordKey,
                    roman: displayRoman,
                    urdu: displayUrdu,
                    simpleRo: activeEntry.simpleRo,
                    english: activeEntry.english,
                    entryId: activeEntry.id,
                  })
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  isSaved
                    ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="h-3.5 w-3.5" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="h-3.5 w-3.5" />
                    <span>Save word</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Nastaliq Editorial Hero */}
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-gradient-to-br from-[var(--accent-emerald-soft)] via-[var(--bg-surface)] to-[color-mix(in_srgb,var(--accent-gold-soft)_55%,transparent)] px-4 py-4">
            <div className="min-w-0 space-y-1.5">
              <h2 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
                {displayRoman}
              </h2>
              <span className="inline-block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                {activeEntry.english}
              </span>
            </div>

            <div
              dir="rtl"
              className="font-urdu shrink-0 text-3xl leading-[2.1] font-bold text-[var(--accent-emerald)] sm:text-4xl"
            >
              {displayUrdu}
            </div>
          </div>

          {/* Asaan Matlab */}
          <div className="px-0.5">
            <p className="text-[15px] leading-relaxed font-medium text-[var(--text-primary)]">
              {activeEntry.simpleRo}
            </p>
          </div>

          {/* Warm Reflection Strip */}
          <div className="rounded-r-xl border-l-[3px] border-[var(--accent-gold)] bg-[color-mix(in_srgb,var(--accent-gold-soft)_55%,transparent)] px-3.5 py-2.5">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {activeEntry.nuance}
            </p>
          </div>

          {/* Word Family Chips */}
          {wordFamily.length > 0 ? (
            <div className="border-t border-[var(--border-subtle)] pt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Word Family
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {wordFamily.map((item) => (
                  <button
                    key={item.pattern}
                    type="button"
                    onClick={() => onSelectVariant(item.pattern)}
                    className="inline-flex items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs transition hover:border-[var(--accent-emerald)] hover:bg-[var(--accent-emerald-soft)]"
                  >
                    <span
                      dir="rtl"
                      className="font-urdu text-sm leading-[2.1] text-[var(--accent-emerald)]"
                    >
                      {item.urdu}
                    </span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {item.pattern}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </ModalDialog>
  );
}
