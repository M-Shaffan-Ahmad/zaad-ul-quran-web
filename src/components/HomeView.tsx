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
  CheckCircle2,
  Download,
  Flame,
  Hand,
  Search,
  Trash2,
  WifiOff,
  X,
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
  onDismissBackupPrompt: () => void;
  onQuickExportBackup: () => void;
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
  onDismissBackupPrompt,
  onQuickExportBackup,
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
    <main className="home-shell mx-auto max-w-5xl space-y-8 px-4 pb-14 sm:px-6">
      <section aria-labelledby="home-hero-title" className="home-hero relative">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(400px,1fr)] lg:items-center lg:gap-12">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="text-[10px] font-bold tracking-[0.12em] text-[var(--accent-emerald)] uppercase opacity-[0.72]">
                Roman Urdu · English · Silent Tajweed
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
              Understand every ayah in clean Roman Urdu or Saheeh International English—with
              instant explanations for difficult words, short thematic portions, and Silent Glide
              Tajweed.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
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

      {hasCompletedPortion ? (
        <section
          aria-label="Your reading journey"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-[var(--border-subtle)]/70 py-3 text-[11px] font-medium text-[var(--text-secondary)]"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-gold)]">
            <Flame className="h-3.5 w-3.5" />
            {progress.streakDays} day streak
          </span>
          <span>{stats.completedPortions} / {stats.totalPortions} portions read</span>
          <span>{stats.completedSurahs} Surahs completed</span>
          <span>{stats.tajweedAyahsPracticed} Tajweed ayahs practiced</span>
        </section>
      ) : null}

      {shouldPromptBackup ? (
        <section
          aria-label="Backup progress prompt"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--accent-gold-soft)] px-4 py-3.5 sm:flex-row sm:items-center"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-extrabold text-[var(--text-primary)]">
              Back up your streak &amp; Word Bank
            </p>
            <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Keep your progress safe locally (Cloud Sync with Google/Apple coming soon).
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onQuickExportBackup}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-emerald)] px-3 py-2 text-xs font-bold text-[var(--accent-emerald-fg)] transition hover:opacity-95"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Backup</span>
            </button>
            <button
              type="button"
              onClick={onOpenBackupSettings}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
            >
              Manage
            </button>
            <button
              type="button"
              onClick={onDismissBackupPrompt}
              aria-label="Dismiss backup reminder"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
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
              className="h-11 w-full rounded-xl border border-transparent bg-transparent py-2.5 pr-10 pl-10 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none sm:text-sm"
            />
            <kbd className="pointer-events-none absolute top-1/2 right-3 flex h-5 min-w-5 -translate-y-1/2 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-1 font-sans text-[10px] font-semibold text-[var(--text-muted)]" aria-hidden="true">
              /
            </kbd>
          </div>

          <span className="surah-toolbar-divider hidden sm:block" aria-hidden="true" />
          <div className="relative mt-1 flex w-full rounded-xl bg-[var(--bg-surface-muted)]/65 p-1 sm:mt-0 sm:w-auto sm:min-w-[350px]" role="group" aria-label="Filter Surahs">
            <div className="pointer-events-none absolute inset-1" aria-hidden="true">
              <span
                className="home-filter-indicator block h-full w-1/4 rounded-lg bg-[var(--accent-emerald)]"
                style={{ transform: `translate3d(${activeFilterIndex * 100}%, 0, 0)` }}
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
                  className={`relative z-[1] flex-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  className={`surah-card group flex flex-col justify-between p-[18px] text-left ${
                    index < 8 ? 'surah-card-enter' : ''
                  }`}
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
                          {isComplete ? <CheckCircle2 className="h-4 w-4" /> : surah.id}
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
                        <p className="text-xs text-[var(--text-secondary)]">
                          {surah.translationName} · {surah.versesCount} ayahs ·{' '}
                          {surah.portionsCount}{' '}
                          {surah.portionsCount === 1 ? 'portion' : 'portions'}
                        </p>
                      </div>
                    </div>

                    <span dir="rtl" lang="ar" className="surah-arabic-name font-surah shrink-0">
                      {surah.nameArabic}
                    </span>
                  </div>

                  {donePortions > 0 ? (
                    <div className="mt-4 flex items-center gap-2.5">
                      <div
                        className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-surface-muted)]"
                        role="progressbar"
                        aria-label={`${surah.nameSimple} portions completed`}
                        aria-valuemin={0}
                        aria-valuemax={surah.portionsCount}
                        aria-valuenow={donePortions}
                      >
                        <div
                          className="h-full w-full origin-left rounded-full bg-[var(--accent-emerald)]"
                          style={{ transform: `scaleX(${pct / 100})` }}
                        />
                      </div>
                      <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                        {donePortions}/{surah.portionsCount}
                      </span>
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
