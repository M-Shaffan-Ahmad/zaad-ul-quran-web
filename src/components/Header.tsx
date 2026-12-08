import { ArrowLeft, BookOpen, Hand, SlidersHorizontal } from 'lucide-react';
import type { SurahMeta } from '../types/quran';

export type ActiveTab = 'read' | 'tajweed';

interface HeaderProps {
  currentSurah: SurahMeta | null;
  activeTab: ActiveTab;
  onBackHome: () => void;
  onTabChange: (tab: ActiveTab) => void;
  onOpenSettings: () => void;
}

export function Header({
  currentSurah,
  activeTab,
  onBackHome,
  onTabChange,
  onOpenSettings,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--bg-page)_88%,transparent)] backdrop-blur-md">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3">
        {currentSurah ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Back to Surahs"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                  {currentSurah.id}. {currentSurah.nameSimple}
                </span>
                <span className="font-quran hidden text-base text-[var(--accent-emerald)] sm:inline">
                  {currentSurah.nameArabic}
                </span>
              </div>
              <p className="truncate text-xs text-[var(--text-secondary)]">
                {currentSurah.translationName} · {currentSurah.versesCount} Ayahs
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-emerald)] text-sm font-extrabold text-[var(--accent-emerald-fg)] shadow-sm">
              ز
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                  Zaad ul Quran
                </span>
                <span className="font-quran text-sm text-[var(--accent-emerald)]">زاد القرآن</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Understand Quran · Roman Urdu
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          {currentSurah ? (
            <div
              role="tablist"
              aria-label="Reading mode"
              className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'read'}
                onClick={() => onTabChange('read')}
                className={`inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'read'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Read</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'tajweed'}
                onClick={() => onTabChange('tajweed')}
                className={`inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'tajweed'
                    ? 'bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Hand className="h-3.5 w-3.5" />
                <span>Tajweed Glide</span>
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open reading settings"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
