import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkCheck,
  BookOpenCheck,
  CheckCircle2,
  Download,
  Flame,
  Hand,
  Search,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import type { ProgressState, SavedWordItem, SurahMeta } from '../types/quran';

type FilterKind = 'featured' | 'all' | 'juz_amma' | 'completed';

interface HomeViewProps {
  surahs: SurahMeta[];
  progress: ProgressState;
  shouldPromptBackup: boolean;
  isOffline: boolean;
  onOpenSurah: (
    surahId: number,
    mode?: 'read' | 'tajweed',
    portionIndex?: number,
    ayahNumber?: number
  ) => void;
  onToggleSaveWord: (item: Omit<SavedWordItem, 'savedAt'>) => void;
  onDismissBackupPrompt: () => void;
  onQuickExportBackup: () => void;
  onOpenBackupSettings: () => void;
}

export function HomeView({
  surahs,
  progress,
  shouldPromptBackup,
  isOffline,
  onOpenSurah,
  onToggleSaveWord,
  onDismissBackupPrompt,
  onQuickExportBackup,
  onOpenBackupSettings,
}: HomeViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKind>('featured');
  const [wordBankOpen, setWordBankOpen] = useState(false);

  const stats = useMemo(() => {
    const totalSurahs = surahs.length || 114;
    const completedSurahs = Object.keys(progress.completedSurahs).length;
    const completedPortions = Object.keys(progress.completedPortions).length;
    const totalPortions = surahs.reduce((sum, s) => sum + s.portionsCount, 0) || 558;
    const featuredPortionsTotal = surahs
      .filter((s) => s.featured)
      .reduce((sum, s) => sum + s.portionsCount, 0);
    const featuredPortionsDone = surahs
      .filter((s) => s.featured)
      .reduce((sum, s) => {
        let done = 0;
        for (let r = 1; r <= s.portionsCount; r += 1) {
          if (progress.completedPortions[`${s.id}:${r}`]) done += 1;
        }
        return sum + done;
      }, 0);
    const tajweedAyahsPracticed = Object.keys(progress.tajweedPracticedAyahs).length;

    return {
      totalSurahs,
      completedSurahs,
      completedPortions,
      totalPortions,
      featuredPortionsTotal,
      featuredPortionsDone,
      tajweedAyahsPracticed,
      pct: Math.round((completedPortions / totalPortions) * 100),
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
    { key: 'featured', label: 'Featured (43)' },
    { key: 'all', label: 'All 114 Surahs' },
    { key: 'juz_amma', label: 'Juz Amma' },
    { key: 'completed', label: `Completed (${stats.completedSurahs})` },
  ];

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-5 pb-14">
      {/* Ramadan Progress Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-emerald-soft)] px-3 py-1 text-[11px] font-bold text-[var(--accent-emerald)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Roman Urdu + Thematic Portions + Silent Tajweed</span>
              </div>
              {isOffline ? (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-amber)]/50 bg-[var(--accent-amber-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-amber)]">
                  <WifiOff className="h-3 w-3" />
                  <span>Offline Mode</span>
                </div>
              ) : null}
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Quran ko dil se samjho, sirf lafzon tak na ruko.
            </h1>
            <p className="max-w-xl text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
              All 114 Surahs in verified Uthmani Arabic &amp; clean Roman Urdu, split into bite-sized
              thematic portions with tap-for-meaning words and thumb-glide Tajweed coaching.
            </p>
          </div>

          {/* Progress Ring Card */}
          <div className="flex shrink-0 items-center gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-3">
            <div className="relative flex h-14 w-14 items-center justify-center">
              <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56">
                <circle
                  cx="28"
                  cy="28"
                  r="23"
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="5"
                />
                <circle
                  cx="28"
                  cy="28"
                  r="23"
                  fill="none"
                  stroke="var(--accent-emerald)"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 23}
                  strokeDashoffset={
                    2 * Math.PI * 23 * (1 - Math.min(1, stats.completedPortions / stats.totalPortions))
                  }
                />
              </svg>
              <span className="absolute text-xs font-extrabold text-[var(--text-primary)]">
                {stats.pct}%
              </span>
            </div>
            <div className="space-y-0.5 text-xs">
              <div className="font-bold text-[var(--text-primary)]">
                {stats.completedPortions} / {stats.totalPortions} Portions
              </div>
              <div className="text-[var(--text-secondary)]">
                {stats.completedSurahs} Surahs · {stats.tajweedAyahsPracticed} Tajweed ayahs
              </div>
              <div className="inline-flex items-center gap-1 pt-0.5 font-semibold text-[var(--accent-gold)]">
                <Flame className="h-3.5 w-3.5" />
                <span>{progress.streakDays} day streak</span>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Resume / Action Bar */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-[var(--border-subtle)] pt-4">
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
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-emerald)] px-4 py-2.5 text-xs font-bold text-[var(--accent-emerald-fg)] shadow-xs transition hover:opacity-95"
            >
              <BookOpenCheck className="h-4 w-4" />
              <span>
                Continue {lastReadSurah.nameSimple} (Ayah {progress.lastRead.ayahNumber})
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenSurah(67, 'read', 0)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-emerald)] px-4 py-2.5 text-xs font-bold text-[var(--accent-emerald-fg)] shadow-xs transition hover:opacity-95"
            >
              <BookOpenCheck className="h-4 w-4" />
              <span>Start Tonight: Surah Al-Mulk</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenSurah(lastReadSurah?.id ?? 1, 'tajweed', 0)}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-xs font-bold text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
          >
            <Hand className="h-4 w-4 text-[var(--accent-emerald)]" />
            <span>Try Silent Tajweed Glide</span>
          </button>

          <button
            type="button"
            onClick={() => setWordBankOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-xs font-bold text-[var(--text-primary)] transition hover:border-[var(--accent-emerald)]"
          >
            <BookmarkCheck className="h-4 w-4 text-[var(--accent-emerald)]" />
            <span>{savedWordsList.length} words saved</span>
          </button>

          <span className="ml-auto text-[11px] font-medium text-[var(--text-muted)]">
            Featured Pack: {stats.featuredPortionsDone}/{stats.featuredPortionsTotal} portions read
          </span>
        </div>
      </section>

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
        onClose={() => setWordBankOpen(false)}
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

      {/* Search & Filter */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Surah by name, meaning, or number (e.g. Mulk, Kahf, 36)..."
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pr-4 pl-10 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-emerald)] focus:outline-none sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {filterPills.map((pill) => {
              const active = filter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setFilter(pill.key)}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)]'
                      : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
            {filteredSurahs.map((surah) => {
              const donePortions = surahDonePortions[surah.id] ?? 0;
              const isComplete = Boolean(progress.completedSurahs[surah.id]);
              const pct =
                surah.portionsCount > 0
                  ? Math.round((donePortions / surah.portionsCount) * 100)
                  : 0;

              return (
                <button
                  key={surah.id}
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
                  className="group flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left transition hover:border-[var(--accent-emerald)] hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                          isComplete
                            ? 'bg-[var(--accent-emerald)] text-[var(--accent-emerald-fg)]'
                            : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)]'
                        }`}
                      >
                        {isComplete ? <CheckCircle2 className="h-4 w-4" /> : surah.id}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-emerald)]">
                            {surah.nameSimple}
                          </h2>
                          {surah.featured ? (
                            <span className="rounded-full bg-[var(--accent-gold-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-gold)]">
                              Portions + Meanings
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

                    <span className="font-quran shrink-0 text-xl text-[var(--text-primary)]">
                      {surah.nameArabic}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center gap-2.5">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent-emerald)] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                      {donePortions}/{surah.portionsCount}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
