import { useCallback, useEffect, useState } from 'react';
import type { ProgressState, SavedWordItem } from '../types/quran';

const STORAGE_KEY = 'zuq_progress_v1';
const LEGACY_STORAGE_KEY = 'fehm_progress_v1';

const DEFAULT_PROGRESS: ProgressState = {
  completedPortions: {},
  completedSurahs: {},
  lastRead: null,
  streakDays: 0,
  lastActiveDate: null,
  tajweedPracticedAyahs: {},
  savedWords: {},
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

function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    return {
      ...DEFAULT_PROGRESS,
      ...parsed,
      completedPortions: parsed.completedPortions ?? {},
      completedSurahs: parsed.completedSurahs ?? {},
      tajweedPracticedAyahs: parsed.tajweedPracticedAyahs ?? {},
      savedWords: parsed.savedWords ?? {},
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

export function useProgress() {
  const [progress, setProgress] = useState<ProgressState>(loadProgress);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // Ignore storage quota errors
    }
  }, [progress]);

  const togglePortionComplete = useCallback(
    (surahId: number, rukuNo: number, totalPortionsInSurah: number) => {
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

  const markSurahComplete = useCallback((surahId: number, portionsCount: number) => {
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

  const resetProgress = useCallback(() => {
    setProgress(DEFAULT_PROGRESS);
  }, []);

  return {
    progress,
    togglePortionComplete,
    markSurahComplete,
    recordReadPosition,
    recordTajweedPractice,
    toggleSavedWord,
    resetProgress,
  };
}
