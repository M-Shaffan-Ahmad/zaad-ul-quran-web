import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnonProfile, ProgressState, SavedWordItem } from '../types/quran';
import {
  getOrCreateAnonProfile,
  idbGet,
  idbSet,
  markBackupPromptDismissed,
} from '../utils/localDb';

const STORAGE_KEY = 'zuq_progress_v1';
const LEGACY_STORAGE_KEY = 'fehm_progress_v1';
const IDB_PROGRESS_KEY = 'progress';

const DEFAULT_PROGRESS: ProgressState = {
  completedPortions: {},
  completedSurahs: {},
  lastRead: null,
  streakDays: 0,
  lastActiveDate: null,
  tajweedPracticedAyahs: {},
  savedWords: {},
  bookmarkedAyahs: {},
};

function todayLocalDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function yesterdayLocalDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function bumpStreak(prev: ProgressState): Pick<ProgressState, 'streakDays' | 'lastActiveDate'> {
  const today = todayLocalDate();
  if (prev.lastActiveDate === today) {
    return { streakDays: prev.streakDays || 1, lastActiveDate: today };
  }
  if (prev.lastActiveDate === yesterdayLocalDate()) {
    return { streakDays: prev.streakDays + 1, lastActiveDate: today };
  }
  return { streakDays: 1, lastActiveDate: today };
}

function normalizeProgress(raw: Partial<ProgressState> | null | undefined): ProgressState {
  if (!raw) return DEFAULT_PROGRESS;
  return {
    ...DEFAULT_PROGRESS,
    ...raw,
    completedPortions: raw.completedPortions ?? {},
    completedSurahs: raw.completedSurahs ?? {},
    tajweedPracticedAyahs: raw.tajweedPracticedAyahs ?? {},
    savedWords: raw.savedWords ?? {},
    bookmarkedAyahs: raw.bookmarkedAyahs ?? {},
  };
}

function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    return normalizeProgress(JSON.parse(raw) as Partial<ProgressState>);
  } catch {
    return DEFAULT_PROGRESS;
  }
}

function mergeProgressStates(
  base: ProgressState,
  incoming: Partial<ProgressState>
): ProgressState {
  const next = normalizeProgress(incoming);
  const lastRead =
    base.lastRead && next.lastRead
      ? base.lastRead.timestamp >= next.lastRead.timestamp
        ? base.lastRead
        : next.lastRead
      : base.lastRead ?? next.lastRead;

  const lastActiveDate =
    base.lastActiveDate && next.lastActiveDate
      ? base.lastActiveDate >= next.lastActiveDate
        ? base.lastActiveDate
        : next.lastActiveDate
      : base.lastActiveDate ?? next.lastActiveDate;

  return {
    completedPortions: { ...base.completedPortions, ...next.completedPortions },
    completedSurahs: { ...base.completedSurahs, ...next.completedSurahs },
    tajweedPracticedAyahs: {
      ...base.tajweedPracticedAyahs,
      ...next.tajweedPracticedAyahs,
    },
    savedWords: { ...base.savedWords, ...next.savedWords },
    bookmarkedAyahs: {
      ...(base.bookmarkedAyahs ?? {}),
      ...(next.bookmarkedAyahs ?? {}),
    },
    streakDays: Math.max(base.streakDays, next.streakDays),
    lastActiveDate,
    lastRead,
  };
}

function scoreProgress(p: ProgressState): number {
  return (
    Object.keys(p.completedPortions).length * 2 +
    Object.keys(p.savedWords).length * 2 +
    Object.keys(p.tajweedPracticedAyahs).length
  );
}

export function useProgress() {
  const [progress, setProgress] = useState<ProgressState>(loadProgress);
  const [anonProfile, setAnonProfile] = useState<AnonProfile | null>(null);
  const mutatedRef = useRef(false);

  // Hydrate from IndexedDB on mount and seed anonymous profile
  useEffect(() => {
    let cancelled = false;

    void getOrCreateAnonProfile().then((profile) => {
      if (!cancelled) setAnonProfile(profile);
    });

    void idbGet<Partial<ProgressState>>(IDB_PROGRESS_KEY).then((fromIdb) => {
      if (cancelled || mutatedRef.current) return;
      if (fromIdb) {
        const normalizedIdb = normalizeProgress(fromIdb);
        setProgress((current) => {
          if (mutatedRef.current) return current;
          const idbScore = scoreProgress(normalizedIdb);
          const curScore = scoreProgress(current);
          const idbTs = normalizedIdb.lastRead?.timestamp ?? 0;
          const curTs = current.lastRead?.timestamp ?? 0;
          if (idbScore > curScore || (idbScore === curScore && idbTs > curTs)) {
            return mergeProgressStates(current, normalizedIdb);
          }
          if (curScore > idbScore || curTs > idbTs) {
            const merged = mergeProgressStates(normalizedIdb, current);
            void idbSet(IDB_PROGRESS_KEY, merged);
            return merged;
          }
          return current;
        });
      } else {
        setProgress((current) => {
          void idbSet(IDB_PROGRESS_KEY, current);
          return current;
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // Ignore storage quota errors
    }
    void idbSet(IDB_PROGRESS_KEY, progress);
  }, [progress]);

  const togglePortionComplete = useCallback(
    (surahId: number, rukuNo: number, totalPortionsInSurah: number) => {
      mutatedRef.current = true;
      setProgress((prev) => {
        const key = `${surahId}:${rukuNo}`;
        const nextPortions = { ...prev.completedPortions };
        if (nextPortions[key]) {
          delete nextPortions[key];
        } else {
          nextPortions[key] = Date.now();
        }

        // Auto-update surah completion based on all portions in the surah
        let completedCount = 0;
        for (let r = 1; r <= totalPortionsInSurah; r += 1) {
          if (nextPortions[`${surahId}:${r}`]) completedCount += 1;
        }
        const nextSurahs = { ...prev.completedSurahs };
        if (totalPortionsInSurah > 0 && completedCount === totalPortionsInSurah) {
          nextSurahs[surahId] = nextSurahs[surahId] ?? Date.now();
        } else {
          delete nextSurahs[surahId];
        }

        const streak = nextPortions[key]
          ? bumpStreak(prev)
          : { streakDays: prev.streakDays, lastActiveDate: prev.lastActiveDate };

        return {
          ...prev,
          ...streak,
          completedPortions: nextPortions,
          completedSurahs: nextSurahs,
        };
      });
    },
    []
  );

  const markPortionComplete = useCallback(
    (surahId: number, rukuNo: number, totalPortionsInSurah: number) => {
      mutatedRef.current = true;
      setProgress((prev) => {
        const key = `${surahId}:${rukuNo}`;
        if (prev.completedPortions[key]) return prev;

        const now = Date.now();
        const nextPortions = {
          ...prev.completedPortions,
          [key]: now,
        };

        let completedCount = 0;
        for (let r = 1; r <= totalPortionsInSurah; r += 1) {
          if (nextPortions[`${surahId}:${r}`]) completedCount += 1;
        }
        const nextSurahs = { ...prev.completedSurahs };
        if (totalPortionsInSurah > 0 && completedCount === totalPortionsInSurah) {
          nextSurahs[surahId] = nextSurahs[surahId] ?? now;
        }

        return {
          ...prev,
          ...bumpStreak(prev),
          completedPortions: nextPortions,
          completedSurahs: nextSurahs,
        };
      });
    },
    []
  );

  const markSurahComplete = useCallback((surahId: number, portionsCount: number) => {
    mutatedRef.current = true;
    setProgress((prev) => {
      const now = Date.now();
      const nextPortions = { ...prev.completedPortions };
      for (let r = 1; r <= portionsCount; r += 1) {
        nextPortions[`${surahId}:${r}`] = nextPortions[`${surahId}:${r}`] ?? now;
      }
      return {
        ...prev,
        ...bumpStreak(prev),
        completedPortions: nextPortions,
        completedSurahs: { ...prev.completedSurahs, [surahId]: now },
      };
    });
  }, []);

  const recordReadPosition = useCallback(
    (surahId: number, portionIndex: number, ayahNumber: number) => {
      mutatedRef.current = true;
      setProgress((prev) => ({
        ...prev,
        lastRead: {
          surahId,
          portionIndex,
          ayahNumber,
          timestamp: Date.now(),
        },
      }));
    },
    []
  );

  const recordTajweedPractice = useCallback(
    (surahId: number, ayahNumber: number, cleanWords: number, totalWords: number) => {
      mutatedRef.current = true;
      setProgress((prev) => ({
        ...prev,
        ...bumpStreak(prev),
        tajweedPracticedAyahs: {
          ...prev.tajweedPracticedAyahs,
          [`${surahId}:${ayahNumber}`]: {
            cleanWords,
            totalWords,
            updatedAt: Date.now(),
          },
        },
      }));
    },
    []
  );

  const toggleSavedWord = useCallback((item: Omit<SavedWordItem, 'savedAt'>) => {
    mutatedRef.current = true;
    setProgress((prev) => {
      const nextSaved = { ...prev.savedWords };
      if (nextSaved[item.key]) {
        delete nextSaved[item.key];
        return { ...prev, savedWords: nextSaved };
      }
      nextSaved[item.key] = { ...item, savedAt: Date.now() };
      return {
        ...prev,
        ...bumpStreak(prev),
        savedWords: nextSaved,
      };
    });
  }, []);

  const toggleBookmarkedAyah = useCallback((surahId: number, ayahNumber: number): boolean => {
    mutatedRef.current = true;
    const key = `${surahId}:${ayahNumber}`;
    let nextBookmarked = false;
    setProgress((prev) => {
      const nextMap = { ...(prev.bookmarkedAyahs ?? {}) };
      if (nextMap[key]) {
        delete nextMap[key];
        nextBookmarked = false;
        return { ...prev, bookmarkedAyahs: nextMap };
      }
      nextMap[key] = new Date().toISOString();
      nextBookmarked = true;
      return {
        ...prev,
        ...bumpStreak(prev),
        bookmarkedAyahs: nextMap,
      };
    });
    return nextBookmarked;
  }, []);

  const mergeRemoteBookmarks = useCallback((keys: string[]) => {
    if (keys.length === 0) return;
    mutatedRef.current = true;
    setProgress((prev) => {
      const existing = prev.bookmarkedAyahs ?? {};
      let changed = false;
      const nextMap = { ...existing };
      const nowIso = new Date().toISOString();
      for (const key of keys) {
        if (/^\d{1,3}:\d{1,3}$/.test(key) && !nextMap[key]) {
          nextMap[key] = nowIso;
          changed = true;
        }
      }
      return changed ? { ...prev, bookmarkedAyahs: nextMap } : prev;
    });
  }, []);

  const importProgress = useCallback((incoming: Partial<ProgressState>) => {
    mutatedRef.current = true;
    setProgress((prev) => mergeProgressStates(prev, incoming));
  }, []);

  const resetProgress = useCallback(() => {
    mutatedRef.current = true;
    setProgress(DEFAULT_PROGRESS);
  }, []);

  const dismissBackupPrompt = useCallback(() => {
    void markBackupPromptDismissed().then((updated) => {
      setAnonProfile(updated);
    });
  }, []);

  const shouldPromptBackup =
    (Object.keys(progress.completedPortions).length >= 3 ||
      Object.keys(progress.savedWords).length >= 5) &&
    Boolean(anonProfile) &&
    !anonProfile?.backupDismissedAt;

  return {
    progress,
    anonProfile,
    shouldPromptBackup,
    dismissBackupPrompt,
    togglePortionComplete,
    markPortionComplete,
    markSurahComplete,
    recordReadPosition,
    recordTajweedPractice,
    toggleSavedWord,
    toggleBookmarkedAyah,
    mergeRemoteBookmarks,
    importProgress,
    resetProgress,
  };
}
