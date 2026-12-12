import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Hand, SlidersHorizontal } from 'lucide-react';
import type { SurahMeta } from '../types/quran';

export type ActiveTab = 'read' | 'tajweed';

interface HeaderProps {
  currentSurah: SurahMeta | null;
  activeTab: ActiveTab;
  onBackHome: () => void;
  onTabChange: (tab: ActiveTab) => void;
  onOpenSettings: () => void;
  onBrowseSurahs: () => void;
  onPreviewGlide: () => void;
  onOpenWordBank: () => void;
  savedWordsCount: number;
}

export function Header({
  currentSurah,
  activeTab,
  onBackHome,
  onTabChange,
  onOpenSettings,
  onBrowseSurahs,
  onPreviewGlide,
  onOpenWordBank,
  savedWordsCount,
}: HeaderProps) {
  const [hidden, setHidden] = useState(false);
  const lastScrollYRef = useRef(0);
  const accumDeltaRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    setHidden(false);
    lastScrollYRef.current = typeof window !== 'undefined' ? Math.max(0, window.scrollY) : 0;
    accumDeltaRef.current = 0;
  }, [currentSurah?.id, activeTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    lastScrollYRef.current = Math.max(0, window.scrollY);

    const handleScroll = () => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const currentY = Math.max(0, window.scrollY);

        if (currentY <= 56) {
          setHidden(false);
          lastScrollYRef.current = currentY;
          accumDeltaRef.current = 0;
          return;
        }

        const maxScroll = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight
        );
        if (maxScroll > 0 && currentY >= maxScroll - 8) {
          lastScrollYRef.current = currentY;
          return;
        }

        const delta = currentY - lastScrollYRef.current;
        lastScrollYRef.current = currentY;
        if (Math.abs(delta) < 1) return;

        if (
          (delta > 0 && accumDeltaRef.current < 0) ||
          (delta < 0 && accumDeltaRef.current > 0)
        ) {
          accumDeltaRef.current = delta;
        } else {
          accumDeltaRef.current += delta;
        }

        if (accumDeltaRef.current >= 14 && currentY > 72) {
          setHidden(true);
          accumDeltaRef.current = 0;
        } else if (accumDeltaRef.current <= -8) {
          setHidden(false);
          accumDeltaRef.current = 0;
        }
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  return (
    <header
      onFocusCapture={() => setHidden(false)}
      className={`navbar sticky top-0 z-40 transition-transform duration-200 ease-out will-change-transform motion-reduce:transition-none ${
        hidden && currentSurah ? '-translate-y-full' : 'translate-y-0'
      }`}
    >
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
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
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-emerald)] text-sm font-extrabold text-[var(--accent-emerald-fg)] shadow-sm">
              ز
            </div>
            <div className="hidden min-w-0 items-baseline gap-2 sm:flex">
              <span className="truncate text-[15px] font-extrabold tracking-[-0.01em] text-[var(--text-primary)]">
                Zaad ul Quran
              </span>
              <span className="font-surah shrink-0 text-base text-[var(--accent-emerald)]">
                زاد القرآن
              </span>
            </div>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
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
                aria-label="Read mode"
                title="Read mode"
                onClick={() => onTabChange('read')}
                className={`inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-[10px] text-xs font-semibold transition sm:h-auto sm:w-auto sm:px-2.5 sm:py-1.5 ${
                  activeTab === 'read'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BookOpen className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Read</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'tajweed'}
                aria-label="Tajweed Glide mode"
                title="Tajweed Glide mode"
                onClick={() => onTabChange('tajweed')}
                className={`inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-[10px] text-xs font-semibold transition sm:h-auto sm:w-auto sm:px-2.5 sm:py-1.5 ${
                  activeTab === 'tajweed'
                    ? 'bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Hand className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Tajweed Glide</span>
              </button>
            </div>
          ) : (
            <nav aria-label="Home navigation" className="flex items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={onBrowseSurahs}
                className="rounded-lg px-2 py-2 text-[11px] font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] sm:px-2.5 sm:text-xs"
              >
                Surahs
              </button>
              <button
                type="button"
                onClick={onPreviewGlide}
                className="rounded-lg px-2 py-2 text-[11px] font-semibold whitespace-nowrap text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] sm:px-2.5 sm:text-xs"
              >
                Silent Glide
              </button>
              <button
                type="button"
                onClick={onOpenWordBank}
                aria-label={`Open Word Bank${savedWordsCount ? `, ${savedWordsCount} saved words` : ''}`}
                className="rounded-lg px-2 py-2 text-[11px] font-semibold whitespace-nowrap text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] sm:px-2.5 sm:text-xs"
              >
                Word Bank
                {savedWordsCount > 0 ? (
                  <span className="hidden sm:inline"> · {savedWordsCount}</span>
                ) : null}
              </button>
            </nav>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open reading settings"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
