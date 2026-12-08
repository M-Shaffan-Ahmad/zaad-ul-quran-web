import { useCallback, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type {
  AyahData,
  TajweedCue,
  TajweedWordResult,
  WordData,
  WordPracticeStatus,
} from '../types/quran';

interface ActiveWordTrack {
  wordKey: string;
  word: WordData;
  ayahNumber: number;
  enterTime: number;
  minY: number;
  maxY: number;
  lastX: number;
  lastY: number;
  pathLength: number;
  width: number;
}

export interface LiveGlideHud {
  ayahNumber: number | null;
  activeWordKey: string | null;
  progressRatio: number;
  liveCue: TajweedCue;
  wordText: string;
  iqlabGestureMet: boolean;
}

export interface AyahPracticeState {
  resultsByWordKey: Record<string, TajweedWordResult>;
  flaggedWords: TajweedWordResult[];
  cleanCount: number;
  totalCount: number;
}

const BISMILLAH_WORDS: { key: string; weight: number }[] = [
  { key: 'cal:1', weight: 3 },
  { key: 'cal:2', weight: 4 },
  { key: 'cal:3', weight: 5 },
  { key: 'cal:4', weight: 5 },
];
const BISMILLAH_TOTAL_WEIGHT = BISMILLAH_WORDS.reduce((acc, w) => acc + w.weight, 0);

function getThresholdRatio(cue: TajweedCue): number {
  if (cue === 'madd_long' || cue === 'ghunnah' || cue === 'iqlab') return 0.62;
  if (cue === 'madd' || cue === 'qalqalah') return 0.52;
  return 0.44;
}

function checkIqlabGesture(track: ActiveWordTrack, dwellMs: number, expectedMs: number): boolean {
  const verticalSpan = track.maxY - track.minY;
  return (
    verticalSpan >= 10 ||
    track.pathLength >= Math.max(track.width * 1.25, 36) ||
    dwellMs >= expectedMs * 0.9
  );
}

interface UseTajweedGlideOptions {
  surahId: number;
  ayahs: AyahData[];
  msPerWeight: number;
  onCalibrated: (msPerWeight: number) => void;
  onAyahPracticed?: (surahId: number, ayahNumber: number, cleanWords: number, totalWords: number) => void;
}

export function useTajweedGlide({
  surahId,
  ayahs,
  msPerWeight,
  onCalibrated,
  onAyahPracticed,
}: UseTajweedGlideOptions) {
  const [practiceByAyah, setPracticeByAyah] = useState<Record<number, AyahPracticeState>>({});
  const [hud, setHud] = useState<LiveGlideHud>({
    ayahNumber: null,
    activeWordKey: null,
    progressRatio: 0,
    liveCue: null,
    wordText: '',
    iqlabGestureMet: false,
  });

  // Calibration state
  const [calibrating, setCalibrating] = useState(false);
  const [calActiveKey, setCalActiveKey] = useState<string | null>(null);
  const [calVisitedCount, setCalVisitedCount] = useState(0);
  const calStartRef = useRef<number | null>(null);
  const calVisitedRef = useRef<Set<string>>(new Set());

  const activeTrackRef = useRef<ActiveWordTrack | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const ayahWordLookupRef = useRef<Map<string, { ayahNumber: number; word: WordData }>>(
    new Map()
  );

  // Keep fast lookup fresh
  ayahWordLookupRef.current.clear();
  for (const ayah of ayahs) {
    for (const w of ayah.w) {
      ayahWordLookupRef.current.set(`${surahId}:${ayah.n}:${w.i}`, {
        ayahNumber: ayah.n,
        word: w,
      });
    }
  }

  const finalizeCurrentWord = useCallback(() => {
    const track = activeTrackRef.current;
    if (!track) return;
    activeTrackRef.current = null;

    const now = performance.now();
    const dwellMs = Math.round(now - track.enterTime);
    const expectedMs = Math.round(track.word.w * msPerWeight);
    const threshold = getThresholdRatio(track.word.g);

    let status: WordPracticeStatus = 'clean';
    if (track.word.g === 'iqlab') {
      const gestureOk = checkIqlabGesture(track, dwellMs, expectedMs);
      if (!gestureOk) {
        status = 'iqlab_gesture';
      } else if (dwellMs < expectedMs * threshold) {
        status = 'rushed';
      }
    } else if (dwellMs < expectedMs * threshold) {
      status = 'rushed';
    }

    if (status !== 'clean' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(20);
      } catch {
        // ignore vibration restrictions
      }
    }

    const result: TajweedWordResult = {
      wordIndex: track.word.i,
      wordKey: track.wordKey,
      word: track.word,
      status,
      actualMs: dwellMs,
      expectedMs,
    };

    const ayahObj = ayahs.find((a) => a.n === track.ayahNumber);
    const totalCount = ayahObj?.w.length ?? 0;

    setPracticeByAyah((prev) => {
      const existing = prev[track.ayahNumber] ?? {
        resultsByWordKey: {},
        flaggedWords: [],
        cleanCount: 0,
        totalCount,
      };
      const nextMap = { ...existing.resultsByWordKey, [track.wordKey]: result };
      const allResults = Object.values(nextMap);
      const flagged = allResults
        .filter((r) => r.status !== 'clean')
        .sort((a, b) => a.wordIndex - b.wordIndex);
      const cleanCount = allResults.filter((r) => r.status === 'clean').length;

      if (onAyahPracticed && totalCount > 0) {
        onAyahPracticed(surahId, track.ayahNumber, cleanCount, totalCount);
      }

      return {
        ...prev,
        [track.ayahNumber]: {
          resultsByWordKey: nextMap,
          flaggedWords: flagged,
          cleanCount,
          totalCount,
        },
      };
    });
  }, [ayahs, msPerWeight, onAyahPracticed, surahId]);

  const resolveWordElementAt = (clientX: number, clientY: number): HTMLElement | null => {
    const el = document.elementFromPoint(clientX, clientY);
    if (!el) return null;
    return el.closest<HTMLElement>('[data-word-key]');
  };

  const beginWordTrack = (wordEl: HTMLElement, clientX: number, clientY: number) => {
    const wordKey = wordEl.dataset.wordKey;
    if (!wordKey) return;
    const entry = ayahWordLookupRef.current.get(wordKey);
    if (!entry) return;

    const rect = wordEl.getBoundingClientRect();
    const now = performance.now();
    activeTrackRef.current = {
      wordKey,
      word: entry.word,
      ayahNumber: entry.ayahNumber,
      enterTime: now,
      minY: clientY,
      maxY: clientY,
      lastX: clientX,
      lastY: clientY,
      pathLength: 0,
      width: rect.width || 44,
    };

    setHud({
      ayahNumber: entry.ayahNumber,
      activeWordKey: wordKey,
      progressRatio: 0.08,
      liveCue: entry.word.g,
      wordText: entry.word.t,
      iqlabGestureMet: false,
    });
  };

  const handleAyahPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      activePointerIdRef.current = e.pointerId;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const wordEl = resolveWordElementAt(e.clientX, e.clientY);
      if (wordEl) {
        beginWordTrack(wordEl, e.clientX, e.clientY);
      }
    },
    []
  );

  const handleAyahPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;

      const wordEl = resolveWordElementAt(e.clientX, e.clientY);
      const hitKey = wordEl?.dataset.wordKey ?? null;
      const current = activeTrackRef.current;

      if (hitKey && current && hitKey === current.wordKey) {
        const dx = e.clientX - current.lastX;
        const dy = e.clientY - current.lastY;
        current.pathLength += Math.hypot(dx, dy);
        current.lastX = e.clientX;
        current.lastY = e.clientY;
        current.minY = Math.min(current.minY, e.clientY);
        current.maxY = Math.max(current.maxY, e.clientY);

        const dwellMs = performance.now() - current.enterTime;
        const expectedMs = current.word.w * msPerWeight;
        const ratio = Math.min(1.35, dwellMs / Math.max(expectedMs, 120));
        const iqlabMet =
          current.word.g === 'iqlab'
            ? checkIqlabGesture(current, dwellMs, expectedMs)
            : false;

        setHud({
          ayahNumber: current.ayahNumber,
          activeWordKey: current.wordKey,
          progressRatio: ratio,
          liveCue: current.word.g,
          wordText: current.word.t,
          iqlabGestureMet: iqlabMet,
        });
        return;
      }

      if (hitKey && (!current || hitKey !== current.wordKey)) {
        if (current) finalizeCurrentWord();
        if (wordEl) beginWordTrack(wordEl, e.clientX, e.clientY);
      }
    },
    [finalizeCurrentWord, msPerWeight]
  );

  const handleAyahPointerEnd = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;
      finalizeCurrentWord();
      setHud((prev) => ({
        ...prev,
        activeWordKey: null,
        progressRatio: 0,
      }));
    },
    [finalizeCurrentWord]
  );

  const clearAyahPractice = useCallback((ayahNumber: number) => {
    setPracticeByAyah((prev) => {
      const next = { ...prev };
      delete next[ayahNumber];
      return next;
    });
  }, []);

  // Calibration Bismillah glide handlers
  const handleCalibrationDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setCalibrating(true);
    calStartRef.current = performance.now();
    calVisitedRef.current = new Set();
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-cal-key]');
    if (el?.dataset.calKey) {
      calVisitedRef.current.add(el.dataset.calKey);
      setCalActiveKey(el.dataset.calKey);
      setCalVisitedCount(calVisitedRef.current.size);
    }
  }, []);

  const handleCalibrationMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (!calStartRef.current) return;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-cal-key]');
    if (el?.dataset.calKey) {
      calVisitedRef.current.add(el.dataset.calKey);
      setCalActiveKey(el.dataset.calKey);
      setCalVisitedCount(calVisitedRef.current.size);
    }
  }, []);

  const handleCalibrationEnd = useCallback(() => {
    if (!calStartRef.current) return;
    const elapsed = performance.now() - calStartRef.current;
    const visited = calVisitedRef.current.size;
    calStartRef.current = null;
    setCalibrating(false);
    setCalActiveKey(null);

    if (visited >= 3 && elapsed >= 650) {
      const newSpeed = elapsed / BISMILLAH_TOTAL_WEIGHT;
      onCalibrated(newSpeed);
    }
    setCalVisitedCount(0);
  }, [onCalibrated]);

  return {
    practiceByAyah,
    hud,
    calibrating,
    calActiveKey,
    calVisitedCount,
    handleAyahPointerDown,
    handleAyahPointerMove,
    handleAyahPointerEnd,
    clearAyahPractice,
    handleCalibrationDown,
    handleCalibrationMove,
    handleCalibrationEnd,
  };
}
