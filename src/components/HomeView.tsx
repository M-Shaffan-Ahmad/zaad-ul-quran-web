import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  Flame,
  Hand,
  Search,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { HomeGlidePreview } from './HomeGlidePreview';
import { ModalDialog } from './ModalDialog';
import type { ProgressState, QuranScript, SavedWordItem, SurahMeta } from '../types/quran';

type FilterKind = 'featured' | 'all' | 'juz_amma' | 'completed';

interface HomeViewProps {
  surahs: SurahMeta[];
  progress: ProgressState;
  shouldPromptBackup: boolean;
  isOffline: boolean;
  script: QuranScript;
  onOpenSurah: (
    surahId: number,
    mode?: 'read' | 'tajweed',
    portionIndex?: number,
    ayahNumber?: number
  ) => void;
  onToggleSaveWord: (item: Omit<SavedWordItem, 'savedAt'>) => void;
  wordBankOpen: boolean;
  onWordBankOpenChange: (open: boolean) => void;
  onOpenBackupSettings: () => void;
}

export function HomeView({
  surahs,
  progress,
  shouldPromptBackup,
  isOffline,
  script,
  onOpenSurah,
  onToggleSaveWord,
  wordBankOpen,
  onWordBankOpenChange,
  onOpenBackupSettings,
}: HomeViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKind>('featured');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        wordBankOpen
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, [wordBankOpen]);

  const stats = useMemo(() => {
    const completedSurahs = Object.keys(progress.completedSurahs).length;
    const completedPortions = Object.keys(progress.completedPortions).length;
    const totalPortions = surahs.reduce((sum, s) => sum + s.portionsCount, 0) || 558;
    const tajweedAyahsPracticed = Object.keys(progress.tajweedPracticedAyahs).length;

    return {
      completedSurahs,
      completedPortions,
      totalPortions,
      tajweedAyahsPracticed,
    };
  }, [progress, surahs]);

  const surahDonePortions = useMemo(() => {
    const map: Record<number, number> = {};
    for (const key of Object.keys(progress.completedPortions)) {
      const [sid] = key.split(':').map(Number);
      if (sid) map[sid] = (map[sid] ?? 0) + 1;
    }
    return map;
  }, [progress.completedPortions]);

  const filteredSurahs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return surahs.filter((s) => {
      if (filter === 'featured' && !s.featured) return false;
      if (filter === 'juz_amma' && s.id < 78) return false;
      if (filter === 'completed' && !progress.completedSurahs[s.id]) return false;

      if (!q) return true;
      return (
        String(s.id) === q ||
        s.nameSimple.toLowerCase().includes(q) ||
        s.translationName.toLowerCase().includes(q) ||
        s.nameArabic.includes(q)
      );
    });
  }, [filter, progress.completedSurahs, query, surahs]);

  const lastReadSurah = useMemo(() => {
    if (!progress.lastRead) return null;
    return surahs.find((s) => s.id === progress.lastRead?.surahId) ?? null;
  }, [progress.lastRead, surahs]);

  const savedWordsList = useMemo(() => {
    return Object.values(progress.savedWords).sort((a, b) => b.savedAt - a.savedAt);
  }, [progress.savedWords]);

  const filterPills: { key: FilterKind; label: string }[] = [
    { key: 'featured', label: 'Featured' },
    { key: 'all', label: 'All 114' },
    { key: 'juz_amma', label: 'Juz Amma' },
    { key: 'completed', label: `Completed${stats.completedSurahs ? ` (${stats.completedSurahs})` : ''}` },
  ];
  const activeFilterIndex = filterPills.findIndex((pill) => pill.key === filter);
  const hasCompletedPortion = stats.completedPortions > 0;

  return (
    <main className="home-shell">
      <section aria-labelledby="home-hero-title" className="home-hero relative">
        <div className="mx-auto grid max-w-[1180px] gap-4 px-4 sm:gap-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(400px,1fr)] lg:items-center lg:gap-12">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="text-[10px] font-bold tracking-[0.12em] text-[var(--accent-emerald)] uppercase opacity-[0.72]">
                Roman Urdu | English | Silent Tajweed
              </div>
              {isOffline ? (
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent-amber)]">
                  <WifiOff className="h-3.5 w-3.5" />
                  <span>Offline Mode</span>
                </div>
              ) : null}
            </div>
            <h1 id="home-hero-title" className="hero-title mt-5 max-w-[15ch]">
              A Quran translation you won’t skip.
            </h1>
            <p className="mt-5 max-w-lg text-sm leading-7 text-[var(--text-secondary)]">
              Most people skip translations because they’re slow to read or hard to follow.
              Understand every ayah in clean Roman Urdu (Hafiz Abdus Salam Bhutvi) or Saheeh
              International English—with instant explanations for difficult words, short thematic
              portions, and Silent Glide Tajweed.
            </p>

            <div className="hero-actions mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
              {lastReadSurah && progress.lastRead ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenSurah(
                      lastReadSurah.id,
                      'read',
                      progress.lastRead?.portionIndex ?? 0,
                      progress.lastRead?.ayahNumber
                    )
                  }
                  className="hero-primary-action inline-flex items-center gap-2 rounded-full bg-[var(--accent-emerald)] px-5 py-3 text-sm font-bold text-[var(--accent-emerald-fg)] transition-opacity hover:opacity-95"
                >
                  <BookOpenCheck className="h-4 w-4" />
                  <span>Continue {lastReadSurah.nameSimple}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenSurah(67, 'read', 0)}
                  className="hero-primary-action inline-flex items-center gap-2 rounded-full bg-[var(--accent-emerald)] px-5 py-3 text-sm font-bold text-[var(--accent-emerald-fg)] transition-opacity hover:opacity-95"
                >
                  <BookOpenCheck className="h-4 w-4" />
                  <span>Start with Al-Mulk</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  lastReadSurah && progress.lastRead
                    ? onOpenSurah(
                        lastReadSurah.id,
                        'tajweed',
                        progress.lastRead.portionIndex,
                        progress.lastRead.ayahNumber
                      )
                    : onOpenSurah(94, 'tajweed', 0, 5)
                }
                className="inline-flex items-center gap-2 rounded-lg px-1 py-3 text-sm font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-emerald)]"
              >
                <Hand className="h-4 w-4" />
                <span>Try Silent Glide</span>
              </button>
            </div>
          </div>

          <HomeGlidePreview
            script={script}
            onOpenFullPractice={() => onOpenSurah(94, 'tajweed', 0, 5)}
          />
        </div>
      </section>

      <div className="mx-auto mt-8 max-w-[1180px] space-y-8 px-4 pb-14 sm:px-6">
          {hasCompletedPortion ? (
          <section
            aria-label="Your reading journey"
            className="border-y border-[var(--border-subtle)]/70 py-3"
          >
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-medium text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-gold)]">
                <Flame className="h-3.5 w-3.5" />
                {progress.streakDays} {progress.streakDays === 1 ? 'day' : 'days'} in a row
              </span>
              <span>{stats.completedPortions} / {stats.totalPortions} portions read</span>
              <span>{stats.completedSurahs} Surahs completed</span>
              <span>{stats.tajweedAyahsPracticed} Tajweed ayahs practiced</span>
              {shouldPromptBackup ? (
                <button
                  type="button"
                  onClick={onOpenBackupSettings}
                  aria-label="Open backup settings"
                  title="Open Settings to download or restore a backup file"
                  className="mt-1 inline-flex items-center text-[11px] font-semibold text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent-emerald)] sm:mt-0 sm:ml-auto"
                >
                  Back up progress
                </button>
              ) : null}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
              Complete portions, practice Tajweed, or save words on consecutive days to build your
              streak.
            </p>
          </section>
        ) : null}

        <ModalDialog
          open={wordBankOpen}
          onClose={() => onWordBankOpenChange(false)}
          title="My Saved Word Bank"
          subtitle={`${savedWordsList.length} Quranic ${savedWordsList.length === 1 ? 'word' : 'words'} bookmarked`}
        >
          {savedWordsList.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 text-center text-xs leading-relaxed text-[var(--text-secondary)]">
              Tap any highlighted Roman Urdu word while reading and press{' '}
              <strong className="text-[var(--text-primary)]">Save word</strong> to build your
              personal Quran vocabulary list.
            </p>
          ) : (
            <div className="space-y-2.5">
              {savedWordsList.map((item) => (
                <div
                  key={item.key}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        {item.roman}
                      </span>
                      <span dir="rtl" className="font-urdu text-lg text-[var(--accent-emerald)]">
                        {item.urdu}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.simpleRo}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleSaveWord(item)}
                    aria-label={`Remove ${item.roman} from saved words`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </ModalDialog>

        <section id="surah-library" aria-label="Surah library" className="scroll-mt-24 space-y-4">
          <div className="surah-toolbar flex flex-col rounded-[18px] p-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Surah, meaning, or #..."
                aria-label="Search Surahs"
                className="h-11 w-full rounded-xl border border-transparent bg-transparent py-2.5 pr-3 pl-10 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none sm:text-sm"
              />
            </div>

            <span className="surah-toolbar-divider hidden sm:block" aria-hidden="true" />
            <div className="filter-track relative mt-1 w-full sm:mt-0 sm:w-auto sm:min-w-[350px]" role="group" aria-label="Filter Surahs">
              <div className="pointer-events-none absolute inset-1" aria-hidden="true">
                <span
                  className="home-filter-indicator block h-full rounded-full bg-[var(--accent-emerald)]"
                  style={{ transform: `translate3d(calc(${activeFilterIndex} * (100% + 2px)), 0, 0)` }}
                />
              </div>
              {filterPills.map((pill) => {
                const active = filter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(pill.key)}
                    className={`relative z-[1] flex-1 rounded-full px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'text-[var(--accent-emerald-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Surah Grid */}
          {filteredSurahs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--text-secondary)]">
              No Surahs match your current filter. Try switching to &ldquo;All 114 Surahs&rdquo;.
            </div>
          ) : (
            <div className="surah-grid">
              {filteredSurahs.map((surah, index) => {
                const donePortions = surahDonePortions[surah.id] ?? 0;
                const isComplete = Boolean(progress.completedSurahs[surah.id]);
                const pct =
                  surah.portionsCount > 0
                    ? Math.round((donePortions / surah.portionsCount) * 100)
                    : 0;
                const distinction =
                  surah.id === 67
                    ? 'Sunnah tonight'
                    : surah.id === 18
                      ? 'Friday Sunnah'
                      : null;

                return (
                  <button
                    key={`${filter}:${surah.id}`}
                    type="button"
                    onClick={() => {
                      if (progress.lastRead?.surahId === surah.id) {
                        onOpenSurah(
                          surah.id,
                          'read',
                          progress.lastRead.portionIndex,
                          progress.lastRead.ayahNumber
                        );
                      } else {
                        onOpenSurah(surah.id, 'read', 0);
                      }
                    }}
                    className={`surah-card group ${index < 8 ? 'surah-card-enter' : ''}`}
                    style={{ '--i': Math.min(index, 7) } as CSSProperties}
                  >
                    <div className="flex w-full items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`surah-number-badge flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border text-xs font-extrabold ${
                            isComplete
                              ? 'border-transparent bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)]'
                              : 'border-transparent bg-[var(--bg-surface-muted)] text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="surah-number-value">
                            {isComplete ? <Check className="h-4 w-4" strokeWidth={2.5} /> : surah.id}
                          </span>
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <h2 className="text-sm font-bold text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-emerald)]">
                              {surah.nameSimple}
                            </h2>
                            {distinction ? (
                              <span className="text-[9px] font-bold tracking-[0.1em] text-[var(--accent-gold)] uppercase">
                                {distinction}
                              </span>
                            ) : null}
                          </div>
                          <p className="surah-card-meta text-xs text-[var(--text-secondary)]">
                            {surah.translationName !== surah.nameSimple
                              ? `${surah.translationName} · `
                              : ''}
                            {surah.versesCount} ayahs ·{' '}
                            {donePortions > 0 ? `${donePortions}/` : ''}
                            {surah.portionsCount}{' '}
                            <span className="surah-card-meta-full">
                              {surah.portionsCount === 1 ? 'portion' : 'portions'}
                            </span>
                            <span className="surah-card-meta-short">
                              {surah.portionsCount === 1 ? 'part' : 'parts'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <span dir="rtl" lang="ar" className="surah-arabic-name font-surah shrink-0">
                        {surah.nameArabic}
                      </span>
                    </div>

                    {!isComplete && donePortions > 0 && donePortions < surah.portionsCount ? (
                      <div
                        className="surah-card-progress"
                        role="progressbar"
                        aria-label={`${surah.nameSimple} portions completed`}
                        aria-valuemin={0}
                        aria-valuemax={surah.portionsCount}
                        aria-valuenow={donePortions}
                      >
                        <div
                          className="surah-card-progress-fill"
                          style={{ transform: `scaleX(${pct / 100})` }}
                        />
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <footer className="border-t border-[var(--border-subtle)]/70 pt-5 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
          Translations: Roman Urdu &amp; Urdu by Hafiz Abdus Salam Bhutvi · English by Saheeh
          International
        </footer>
      </div>
    </main>
  );
}
