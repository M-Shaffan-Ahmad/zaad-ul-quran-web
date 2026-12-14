import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Hand, Info, SlidersHorizontal } from 'lucide-react';
import type { QuranScript, SurahMeta } from '../types/quran';

export type ActiveTab = 'read' | 'tajweed';

interface HeaderProps {
  currentSurah: SurahMeta | null;
  activeTab: ActiveTab;
  script: QuranScript;
  onScriptChange: (script: QuranScript) => void;
  onBackHome: () => void;
  onTabChange: (tab: ActiveTab) => void;
  onOpenSettings: () => void;
  onOpenSurahInfo?: () => void;
  onBrowseSurahs: () => void;
  onPreviewGlide: () => void;
  onOpenWordBank: () => void;
  savedWordsCount: number;
  quranIdUser?: { name?: string; email?: string } | null;
}

export function Header({
  currentSurah,
  activeTab,
  script,
  onScriptChange,
  onBackHome,
  onTabChange,
  onOpenSettings,
  onOpenSurahInfo,
  onBrowseSurahs,
  onPreviewGlide,
  onOpenWordBank,
  savedWordsCount,
  quranIdUser = null,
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
      <div className="header-inner">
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
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                  {currentSurah.id}. {currentSurah.nameSimple}
                </span>
                {onOpenSurahInfo ? (
                  <button
                    type="button"
                    onClick={onOpenSurahInfo}
                    aria-label={`About Surah ${currentSurah.nameSimple}`}
                    title="Surah info"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--accent-emerald-soft)] hover:text-[var(--accent-emerald)]"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                <span className="font-quran hidden text-base text-[var(--accent-emerald)] sm:inline">
                  {currentSurah.nameArabic}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="hidden truncate text-[10px] leading-4 text-[var(--text-secondary)] sm:inline">
                  {currentSurah.translationName} · {currentSurah.versesCount} Ayahs
                </span>
                <span
                  aria-hidden="true"
                  className="hidden h-3 w-px shrink-0 bg-[var(--border-subtle)] sm:block"
                />
                <div
                  role="group"
                  aria-label="Quran script"
                  className="flex shrink-0 items-center gap-0.5 text-[10px] leading-4"
                >
                  <button
                    type="button"
                    aria-pressed={script === 'indopak'}
                    onClick={() => onScriptChange('indopak')}
                    className={`rounded-md px-1 py-0.5 transition ${
                      script === 'indopak'
                        ? 'font-semibold text-[var(--accent-emerald)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--accent-emerald-soft)] hover:text-[var(--accent-emerald)]'
                    }`}
                  >
                    IndoPak
                  </button>
                  <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
                  <button
                    type="button"
                    aria-pressed={script === 'uthmani'}
                    onClick={() => onScriptChange('uthmani')}
                    className={`rounded-md px-1 py-0.5 transition ${
                      script === 'uthmani'
                        ? 'font-semibold text-[var(--accent-emerald)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--accent-emerald-soft)] hover:text-[var(--accent-emerald)]'
                    }`}
                  >
                    Uthmani
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <a
            href="/"
            className="brand-wordmark"
            aria-label="Zaad ul Quran home"
            onClick={(event) => {
              event.preventDefault();
              onBackHome();
            }}
          >
            <img
              src="/icons/favicon.svg"
              alt=""
              width="40"
              height="40"
              className="brand-mark"
            />
            <span className="brand-en">Zaad ul Quran</span>
          </a>
        )}

        <div className={currentSurah ? 'flex shrink-0 items-center gap-1 sm:gap-2' : 'header-nav'}>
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
            <nav aria-label="Home navigation" className="home-nav-links">
              <button
                type="button"
                onClick={onBrowseSurahs}
                aria-current="page"
                className="nav-link is-active"
              >
                Surahs
              </button>
              <button
                type="button"
                onClick={onPreviewGlide}
                className="nav-link"
              >
                Silent Glide
              </button>
              <button
                type="button"
                onClick={onOpenWordBank}
                aria-label={`Open Word Bank${savedWordsCount ? `, ${savedWordsCount} saved words` : ''}`}
                className="nav-link"
              >
                Word Bank
                {savedWordsCount > 0 ? (
                  <span className="hidden sm:inline"> · {savedWordsCount}</span>
                ) : null}
              </button>
            </nav>
          )}

          {!currentSurah ? <span className="nav-divider" aria-hidden="true" /> : null}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={
              quranIdUser
                ? `Reading settings (Signed in as ${quranIdUser.name || quranIdUser.email || 'Quran ID'})`
                : 'Reading settings'
            }
            className="icon-btn relative"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {quranIdUser ? (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--accent-emerald)] ring-2 ring-[var(--bg-surface)]"
              />
            ) : null}
          </button>
        </div>
      </div>
    </header>
  );
}
