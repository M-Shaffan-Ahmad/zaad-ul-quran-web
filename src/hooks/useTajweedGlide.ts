import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ReciterInfo } from '../data/reciters';
import type { AudioFrameSnapshot } from './useQuranAudio';
import type {
  AyahData,
  MissedTajweedZone,
  QuranScript,
  TajweedWordResult,
  WordData,
  WordPracticeStatus,
} from '../types/quran';
import {
  buildAyahTimings,
  computeCalibrationMultiplier,
  type WordSegmentZone,
  type WordTajweedProfile,
  type WordTimingEntry,
} from '../utils/tajweedTiming';
import {
  hapticCalStep,
  hapticCalSuccess,
  hapticFlagged,
  hapticHoldReached,
  hapticMaddBeat,
  hapticOverheld,
  hapticQalqalahBounce,
  hapticQalqalahEnter,
  hapticWordTick,
  hapticZoneEnter,
} from '../utils/haptics';

export interface LiveProgressSnapshot {
  active: boolean;
  mode: 'glide' | 'pacer' | 'qari';
  ayahNumber: number | null;
  wordKey: string | null;
  word: WordData | null;
  profile: WordTajweedProfile | null;
  activeZone: WordSegmentZone | null;
  progressRatio: number;
  dwellMs: number;
  expectedMs: number;
  minPassMs: number;
  currentBeat: number;
  targetCounts: number;
  zoneReached: boolean;
  wordCompleted: boolean;
  isOverheld: boolean;
  qalqalahBounced: boolean;
  reachedTarget: boolean;
}

export interface ActiveWordMeta {
  ayahNumber: number | null;
  activeWordKey: string | null;
  activeZoneIndex: number | null;
  activeSegmentIndices: number[];
  zoneReached: boolean;
  wordCompleted: boolean;
  isOverheld: boolean;
  qalqalahBounced: boolean;
  reachedTarget: boolean;
}

export interface AyahPracticeState {
  resultsByWordKey: Record<string, TajweedWordResult>;
  flaggedWords: TajweedWordResult[];
  cleanCount: number;
  totalCount: number;
  visitedCount: number;
  tajweedClean: number;
  tajweedTotal: number;
}

const IDLE_LIVE_SNAPSHOT: LiveProgressSnapshot = {
  active: false,
  mode: 'glide',
  ayahNumber: null,
  wordKey: null,
  word: null,
  profile: null,
  activeZone: null,
  progressRatio: 0,
  dwellMs: 0,
  expectedMs: 0,
  minPassMs: 0,
  currentBeat: 0,
  targetCounts: 0,
  zoneReached: false,
  wordCompleted: false,
  isOverheld: false,
  qalqalahBounced: false,
  reachedTarget: false,
};

const MIN_SUBZONE_WORD_WIDTH_PX = 28;
const QALQALAH_BOUNCE_PX = 11;
const QALQALAH_BOUNCE_TOUCH_PX = 8;

function getLastNonSilentZoneIndex(zones: WordSegmentZone[]): number {
  for (let i = zones.length - 1; i >= 0; i -= 1) {
    if (!zones[i].isSilent) return i;
  }
  return Math.max(0, zones.length - 1);
}

function evaluateSubZoneProgress(
  entry: WordTimingEntry,
  activeZoneIndex: number,
  zoneDwell: number,
  zoneDwellMap: Record<number, number>,
  zoneBounced: Set<number>
) {
  const zone = entry.zones[activeZoneIndex] ?? entry.zones[0];
  const lastNonSilentIdx = getLastNonSilentZoneIndex(entry.zones);

  const localDenom = zone.isTajweedZone
    ? Math.max(zone.expectedMs, 100)
    : Math.max(zone.expectedMs, 80);
  const localProgress = Math.min(1, zoneDwell / localDenom);
  const progressRatio =
    zone.startFraction + localProgress * (zone.endFraction - zone.startFraction);

  const isOverheld =
    !zone.isSilent && zone.maxPassMs > 0 && zoneDwell > zone.maxPassMs;
  const qalqalahBounced = zone.requiresBounce
    ? zoneBounced.has(zone.zoneIndex)
    : false;

  let zoneReached: boolean;
  if (zone.requiresBounce) {
    zoneReached = qalqalahBounced && !isOverheld;
  } else if (zone.isNoHoldRule) {
    zoneReached = !isOverheld;
  } else if (zone.isTajweedZone) {
    zoneReached = zoneDwell >= zone.minPassMs && !isOverheld;
  } else {
    zoneReached =
      (zone.isSilent || zoneDwell >= Math.min(80, zone.expectedMs)) && !isOverheld;
  }

  const allPriorOk = entry.zones.every((z) => {
    if (z.zoneIndex >= activeZoneIndex || z.isSilent) return true;
    const prevDwell = zoneDwellMap[z.zoneIndex] ?? 0;
    if (z.maxPassMs > 0 && prevDwell > z.maxPassMs) return false;
    if (z.requiresBounce) return zoneBounced.has(z.zoneIndex);
    if (z.isNoHoldRule) return true;
    if (z.isTajweedZone) return prevDwell >= z.minPassMs;
    return true;
  });

  const wordCompleted =
    activeZoneIndex >= lastNonSilentIdx && zoneReached && allPriorOk && !isOverheld;

  return {
    zone,
    localProgress,
    progressRatio,
    zoneReached,
    wordCompleted,
    isOverheld,
    qalqalahBounced,
  };
}

interface ActiveWordTrack {
  entry: WordTimingEntry;
  enterTime: number;
  rowCenterY: number;
  hapticFired: boolean;
  usedSubZones: boolean;
  activeZoneIndex: number;
  zoneEnterTime: number;
  zoneDwellMs: Record<number, number>;
  zoneHapticFired: Set<number>;
  zoneMinY: Record<number, number>;
  zoneMaxY: Record<number, number>;
  zoneBounced: Set<number>;
  zoneOverheldHaptic: Set<number>;
  wordMinY: number;
  wordMaxY: number;
  wordBounced: boolean;
  bounceThresholdPx: number;
  overheldHapticFired: boolean;
  lastBeatHaptic: number;
  zoneLastBeatHaptic: Record<number, number>;
}

interface PendingTextGesture {
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
  wordEl: HTMLElement | null;
  ayahEl: HTMLElement;
  locked: boolean;
  allowGlide: boolean;
}

function isMobileOrTouchTextInput(e: ReactPointerEvent<HTMLElement>): boolean {
  if (e.pointerType === 'touch') return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (window.matchMedia('(pointer: coarse)').matches) return true;
    if (window.matchMedia('(max-width: 767px)').matches) return true;
  }
  return false;
}

interface UseTajweedGlideOptions {
  surahId: number;
  ayahs: AyahData[];
  script: QuranScript;
  reciter: ReciterInfo;
  paceMultiplier: number;
  hapticsEnabled?: boolean;
  onCalibrated: (multiplier: number) => void;
  onAyahPracticed?: (
    surahId: number,
    ayahNumber: number,
    cleanWords: number,
    totalWords: number
  ) => void;
  onTapWord?: (word: WordData, ayahNumber: number) => void;
  subscribeAudioFrame?: (cb: (frame: AudioFrameSnapshot) => void) => () => void;
  onStopAudio?: () => void;
}

export function useTajweedGlide({
  surahId,
  ayahs,
  script,
  reciter,
  paceMultiplier,
  hapticsEnabled = true,
  onCalibrated,
  onAyahPracticed,
  onTapWord,
  subscribeAudioFrame,
  onStopAudio,
}: UseTajweedGlideOptions) {
  const [practiceByAyah, setPracticeByAyah] = useState<Record<number, AyahPracticeState>>({});
  const practiceRef = useRef<Record<number, AyahPracticeState>>({});
  const hapticsRef = useRef(hapticsEnabled);
  hapticsRef.current = hapticsEnabled;

  const [activeWordMeta, setActiveWordMeta] = useState<ActiveWordMeta>({
    ayahNumber: null,
    activeWordKey: null,
    activeZoneIndex: null,
    activeSegmentIndices: [],
    zoneReached: false,
    wordCompleted: false,
    isOverheld: false,
    qalqalahBounced: false,
    reachedTarget: false,
  });
  const activeWordMetaRef = useRef<ActiveWordMeta>(activeWordMeta);

  // Calibration state
  const [calibrating, setCalibrating] = useState(false);
  const [calActiveKey, setCalActiveKey] = useState<string | null>(null);
  const [calVisitedCount, setCalVisitedCount] = useState(0);
  const [calError, setCalError] = useState<string | null>(null);
  const calPointerIdRef = useRef<number | null>(null);
  const calStartRef = useRef<number | null>(null);
  const calHighestStepRef = useRef<number>(0);

  // Shadow Pacer state
  const [pacerAyahNumber, setPacerAyahNumber] = useState<number | null>(null);
  const [pacerWordKey, setPacerWordKey] = useState<string | null>(null);
  const [pacerZoneIndex, setPacerZoneIndex] = useState<number | null>(null);
  const [pacerSegmentIndices, setPacerSegmentIndices] = useState<number[]>([]);
  const pacerRafRef = useRef<number | null>(null);
  const pacerAyahRef = useRef<number | null>(null);

  // Qari audio-driven cluster guide state
  const [audioGuideAyahNumber, setAudioGuideAyahNumber] = useState<number | null>(null);
  const [audioGuideWordKey, setAudioGuideWordKey] = useState<string | null>(null);
  const [audioGuideZoneIndex, setAudioGuideZoneIndex] = useState<number | null>(null);
  const [audioGuideSegmentIndices, setAudioGuideSegmentIndices] = useState<number[]>([]);
  const lastAudioGuideRef = useRef<{
    ayahNumber: number | null;
    wordKey: string | null;
    zoneKey: string;
    wasActive: boolean;
  }>({
    ayahNumber: null,
    wordKey: null,
    zoneKey: '',
    wasActive: false,
  });

  // Live 60fps progress pub/sub (keeps React ayah list out of 60fps renders)
  const liveSnapshotRef = useRef<LiveProgressSnapshot>(IDLE_LIVE_SNAPSHOT);
  const subscribersRef = useRef<Set<(snap: LiveProgressSnapshot) => void>>(new Set());

  const emitLiveSnapshot = useCallback((snap: LiveProgressSnapshot) => {
    liveSnapshotRef.current = snap;
    for (const listener of subscribersRef.current) {
      listener(snap);
    }
  }, []);

  const subscribeLiveProgress = useCallback(
    (listener: (snap: LiveProgressSnapshot) => void) => {
      subscribersRef.current.add(listener);
      listener(liveSnapshotRef.current);
      return () => {
        subscribersRef.current.delete(listener);
      };
    },
    []
  );

  const updateActiveWordMeta = useCallback((next: ActiveWordMeta) => {
    const prev = activeWordMetaRef.current;
    const sameSegments =
      prev.activeSegmentIndices.length === next.activeSegmentIndices.length &&
      prev.activeSegmentIndices.every((v, i) => v === next.activeSegmentIndices[i]);
    if (
      prev.ayahNumber === next.ayahNumber &&
      prev.activeWordKey === next.activeWordKey &&
      prev.activeZoneIndex === next.activeZoneIndex &&
      prev.zoneReached === next.zoneReached &&
      prev.wordCompleted === next.wordCompleted &&
      prev.isOverheld === next.isOverheld &&
      prev.qalqalahBounced === next.qalqalahBounced &&
      prev.reachedTarget === next.reachedTarget &&
      sameSegments
    ) {
      return;
    }
    activeWordMetaRef.current = next;
    setActiveWordMeta(next);
  }, []);

  // Precompute timing tables for current ayahs + reciter + paceMultiplier + script
  const { timingsByAyah, entryByWordKey } = useMemo(() => {
    const byAyah = new Map<number, WordTimingEntry[]>();
    const byKey = new Map<string, WordTimingEntry>();

    for (const ayah of ayahs) {
      const entries = buildAyahTimings(surahId, ayah, reciter, paceMultiplier, script);
      byAyah.set(ayah.n, entries);
      for (const entry of entries) {
        byKey.set(entry.wordKey, entry);
      }
    }

    return { timingsByAyah: byAyah, entryByWordKey: byKey };
  }, [ayahs, paceMultiplier, reciter, script, surahId]);

  const activeTrackRef = useRef<ActiveWordTrack | null>(null);
  const sessionMetaRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    advancedForward: boolean;
  } | null>(null);
  const activeRailPointerIdRef = useRef<number | null>(null);
  const textGestureRef = useRef<PendingTextGesture | null>(null);
  const glideRafRef = useRef<number | null>(null);

  const stopGlideRaf = useCallback(() => {
    if (glideRafRef.current !== null) {
      cancelAnimationFrame(glideRafRef.current);
      glideRafRef.current = null;
    }
  }, []);

  const stopPacer = useCallback(() => {
    if (pacerRafRef.current !== null) {
      cancelAnimationFrame(pacerRafRef.current);
      pacerRafRef.current = null;
    }
    if (pacerAyahRef.current !== null) {
      pacerAyahRef.current = null;
      setPacerAyahNumber(null);
      setPacerWordKey(null);
      setPacerZoneIndex(null);
      setPacerSegmentIndices([]);
      if (!activeTrackRef.current && !lastAudioGuideRef.current.wasActive) {
        emitLiveSnapshot(IDLE_LIVE_SNAPSHOT);
      }
    }
  }, [emitLiveSnapshot]);

  // Sync Qari audio frames -> sub-word cluster tracking + 60fps live progress
  useEffect(() => {
    if (!subscribeAudioFrame) return;

    const clearAudioGuide = () => {
      if (!lastAudioGuideRef.current.wasActive) return;
      lastAudioGuideRef.current = {
        ayahNumber: null,
        wordKey: null,
        zoneKey: '',
        wasActive: false,
      };
      setAudioGuideAyahNumber(null);
      setAudioGuideWordKey(null);
      setAudioGuideZoneIndex(null);
      setAudioGuideSegmentIndices([]);
      if (!activeTrackRef.current && pacerAyahRef.current === null) {
        emitLiveSnapshot(IDLE_LIVE_SNAPSHOT);
      }
    };

    return subscribeAudioFrame((frame) => {
      if (!frame.active || frame.surahId !== surahId || !frame.wordKey) {
        clearAudioGuide();
        return;
      }

      if (pacerAyahRef.current !== null) {
        stopPacer();
      }

      const entry = entryByWordKey.get(frame.wordKey);
      if (!entry) {
        clearAudioGuide();
        return;
      }

      const audioSpanMs = Math.max(80, frame.wordEndMs - frame.wordStartMs);
      const localElapsedMs = Math.max(
        0,
        Math.min(audioSpanMs, frame.nowMs - frame.wordStartMs)
      );
      const wordFraction = Math.min(1, localElapsedMs / audioSpanMs);

      let activeZone: WordSegmentZone | null = entry.zones[0] ?? null;
      let zoneStartFrac = 0;
      let zoneEndFrac = 1;
      if (entry.zones.length > 1) {
        const rawDurs = entry.zones.map((z) => (z.expectedMs > 0 ? z.expectedMs : 60));
        const rawTotal = rawDurs.reduce((s, d) => s + d, 0) || 1;
        let accFrac = 0;
        for (let i = 0; i < entry.zones.length; i += 1) {
          const z = entry.zones[i];
          const nextAccFrac =
            i === entry.zones.length - 1 ? 1 : accFrac + rawDurs[i] / rawTotal;
          if (wordFraction <= nextAccFrac || i === entry.zones.length - 1) {
            activeZone = z;
            zoneStartFrac = accFrac;
            zoneEndFrac = nextAccFrac;
            break;
          }
          accFrac = nextAccFrac;
        }
      }

      const prev = lastAudioGuideRef.current;
      const nextAyahNumber = frame.ayahNumber ?? entry.ayahNumber;
      const zoneKey = activeZone?.zoneKey ?? entry.wordKey;

      if (!prev.wasActive || prev.ayahNumber !== nextAyahNumber) {
        setAudioGuideAyahNumber(nextAyahNumber);
      }
      if (!prev.wasActive || prev.wordKey !== entry.wordKey) {
        setAudioGuideWordKey(entry.wordKey);
      }
      if (!prev.wasActive || prev.zoneKey !== zoneKey) {
        setAudioGuideZoneIndex(activeZone ? activeZone.zoneIndex : null);
        setAudioGuideSegmentIndices(
          entry.zones.length > 1 && activeZone ? activeZone.segmentIndices : []
        );
        if (!activeTrackRef.current && activeZone?.requiresBounce) {
          hapticQalqalahEnter(hapticsRef.current);
        }
      }
      lastAudioGuideRef.current = {
        ayahNumber: nextAyahNumber,
        wordKey: entry.wordKey,
        zoneKey,
        wasActive: true,
      };

      if (activeTrackRef.current) {
        return;
      }

      const useZoneMetrics = Boolean(activeZone && entry.zones.length > 1);
      const zoneSpanFrac = Math.max(0.05, zoneEndFrac - zoneStartFrac);
      const localRatio = Math.max(
        0,
        Math.min(1, (wordFraction - zoneStartFrac) / zoneSpanFrac)
      );
      const progressRatio =
        useZoneMetrics && activeZone
          ? activeZone.startFraction +
            localRatio * (activeZone.endFraction - activeZone.startFraction)
          : wordFraction;

      const safeRate = Math.max(0.55, frame.playbackRate || 1);
      const wallDurationMs = Math.round(
        (useZoneMetrics ? audioSpanMs * zoneSpanFrac : audioSpanMs) / safeRate
      );
      const wallLocalMs = Math.round(localRatio * wallDurationMs);
      const minPass =
        useZoneMetrics && activeZone ? activeZone.minPassMs : entry.minPassMs;
      const targetCounts =
        useZoneMetrics && activeZone
          ? activeZone.targetCounts
          : entry.profile.targetCounts;
      const currentBeat =
        targetCounts > 0
          ? Math.min(targetCounts, Math.floor(localRatio * targetCounts) + 1)
          : 0;
      const zoneReached = !useZoneMetrics
        ? wallLocalMs >= minPass || localRatio >= 0.72
        : !activeZone!.isTajweedZone || wallLocalMs >= minPass || localRatio >= 0.72;
      const lastNonSilentIdx = getLastNonSilentZoneIndex(entry.zones);
      const wordCompleted = !useZoneMetrics
        ? localRatio >= 0.85
        : activeZone!.zoneIndex >= lastNonSilentIdx && zoneReached;

      emitLiveSnapshot({
        active: true,
        mode: 'qari',
        ayahNumber: nextAyahNumber,
        wordKey: entry.wordKey,
        word: entry.word,
        profile: entry.profile,
        activeZone: useZoneMetrics ? activeZone : null,
        progressRatio,
        dwellMs: wallLocalMs,
        expectedMs: Math.max(80, wallDurationMs),
        minPassMs: minPass,
        currentBeat,
        targetCounts,
        zoneReached,
        wordCompleted,
        isOverheld: false,
        qalqalahBounced: Boolean(activeZone?.requiresBounce && zoneReached),
        reachedTarget: wordCompleted,
      });
    });
  }, [emitLiveSnapshot, entryByWordKey, stopPacer, subscribeAudioFrame, surahId]);

  // Reset practice state when switching Surah
  useEffect(() => {
    practiceRef.current = {};
    setPracticeByAyah({});
  }, [surahId]);

  // Stop pacer and active glide cleanly on unmount or dependency switch
  useEffect(() => {
    return () => {
      stopGlideRaf();
      if (pacerRafRef.current !== null) {
        cancelAnimationFrame(pacerRafRef.current);
        pacerRafRef.current = null;
      }
    };
  }, [stopGlideRaf]);

  useEffect(() => {
    stopPacer();
  }, [surahId, reciter.id, paceMultiplier, script, stopPacer]);

  const startGlideRaf = useCallback(() => {
    stopGlideRaf();
    const tick = () => {
      const track = activeTrackRef.current;
      if (!track) {
        glideRafRef.current = null;
        return;
      }

      const now = performance.now();
      const { entry } = track;
      const wordDwellMs = Math.max(0, now - track.enterTime);

      if (track.usedSubZones) {
        const zone = entry.zones[track.activeZoneIndex] ?? entry.zones[0];
        const zoneDwell =
          (track.zoneDwellMs[zone.zoneIndex] ?? 0) + (now - track.zoneEnterTime);
        const {
          progressRatio,
          zoneReached,
          wordCompleted,
          isOverheld,
          qalqalahBounced,
        } = evaluateSubZoneProgress(
          entry,
          track.activeZoneIndex,
          zoneDwell,
          track.zoneDwellMs,
          track.zoneBounced
        );

        const targetCounts =
          zone.isTajweedZone && !zone.requiresBounce && !zone.isNoHoldRule
            ? zone.targetCounts
            : 0;
        const denom = Math.max(zone.expectedMs, 100);
        const currentBeat =
          targetCounts > 0
            ? Math.min(targetCounts, Math.floor((zoneDwell / denom) * targetCounts) + 1)
            : 0;

        if (
          targetCounts >= 2 &&
          !isOverheld &&
          currentBeat > (track.zoneLastBeatHaptic[zone.zoneIndex] ?? 1)
        ) {
          track.zoneLastBeatHaptic[zone.zoneIndex] = currentBeat;
          hapticMaddBeat(hapticsRef.current, currentBeat >= targetCounts);
        }

        if (
          zone.isTajweedZone &&
          !zone.requiresBounce &&
          !zone.isNoHoldRule &&
          zoneReached &&
          !track.zoneHapticFired.has(zone.zoneIndex)
        ) {
          track.zoneHapticFired.add(zone.zoneIndex);
          hapticHoldReached(hapticsRef.current);
        }

        if (isOverheld && !track.zoneOverheldHaptic.has(zone.zoneIndex)) {
          track.zoneOverheldHaptic.add(zone.zoneIndex);
          hapticOverheld(hapticsRef.current);
        }

        updateActiveWordMeta({
          ayahNumber: entry.ayahNumber,
          activeWordKey: entry.wordKey,
          activeZoneIndex: zone.zoneIndex,
          activeSegmentIndices: zone.segmentIndices,
          zoneReached,
          wordCompleted,
          isOverheld,
          qalqalahBounced,
          reachedTarget: wordCompleted,
        });

        emitLiveSnapshot({
          active: true,
          mode: 'glide',
          ayahNumber: entry.ayahNumber,
          wordKey: entry.wordKey,
          word: entry.word,
          profile: entry.profile,
          activeZone: zone,
          progressRatio,
          dwellMs: Math.round(zoneDwell),
          expectedMs: zone.expectedMs,
          minPassMs: zone.minPassMs,
          currentBeat,
          targetCounts,
          zoneReached,
          wordCompleted,
          isOverheld,
          qalqalahBounced,
          reachedTarget: wordCompleted,
        });
      } else {
        const denom = Math.max(entry.expectedMs, 120);
        const progressRatio = Math.min(1.35, wordDwellMs / denom);
        const targetCounts =
          entry.profile.cue === 'qalqalah' ? 0 : entry.profile.targetCounts;
        const currentBeat =
          targetCounts > 0
            ? Math.min(targetCounts, Math.floor((wordDwellMs / denom) * targetCounts) + 1)
            : 0;
        const isOverheld = wordDwellMs > entry.maxPassMs;
        const reachedTarget =
          entry.profile.cue === 'qalqalah'
            ? track.wordBounced && !isOverheld
            : (!entry.profile.isTajweedJudged || wordDwellMs >= entry.minPassMs) &&
              !isOverheld;

        if (
          targetCounts >= 2 &&
          !isOverheld &&
          currentBeat > track.lastBeatHaptic
        ) {
          track.lastBeatHaptic = currentBeat;
          hapticMaddBeat(hapticsRef.current, currentBeat >= targetCounts);
        }

        if (entry.profile.isTajweedJudged && reachedTarget && !track.hapticFired) {
          track.hapticFired = true;
          hapticHoldReached(hapticsRef.current);
        }

        if (isOverheld && !track.overheldHapticFired) {
          track.overheldHapticFired = true;
          hapticOverheld(hapticsRef.current);
        }

        updateActiveWordMeta({
          ayahNumber: entry.ayahNumber,
          activeWordKey: entry.wordKey,
          activeZoneIndex: null,
          activeSegmentIndices: [],
          zoneReached: reachedTarget,
          wordCompleted: reachedTarget,
          isOverheld,
          qalqalahBounced: track.wordBounced,
          reachedTarget,
        });

        emitLiveSnapshot({
          active: true,
          mode: 'glide',
          ayahNumber: entry.ayahNumber,
          wordKey: entry.wordKey,
          word: entry.word,
          profile: entry.profile,
          activeZone: null,
          progressRatio,
          dwellMs: Math.round(wordDwellMs),
          expectedMs: entry.expectedMs,
          minPassMs: entry.minPassMs,
          currentBeat,
          targetCounts,
          zoneReached: reachedTarget,
          wordCompleted: reachedTarget,
          isOverheld,
          qalqalahBounced: track.wordBounced,
          reachedTarget,
        });
      }

      glideRafRef.current = requestAnimationFrame(tick);
    };

    glideRafRef.current = requestAnimationFrame(tick);
  }, [emitLiveSnapshot, stopGlideRaf, updateActiveWordMeta]);

  const finalizeCurrentWord = useCallback(() => {
    const track = activeTrackRef.current;
    if (!track) return;
    activeTrackRef.current = null;

    const now = performance.now();
    const { entry, enterTime } = track;
    const dwellMs = Math.round(now - enterTime);
    const { profile, expectedMs, minPassMs } = entry;

    if (track.usedSubZones) {
      const activeZone = entry.zones[track.activeZoneIndex];
      if (activeZone) {
        track.zoneDwellMs[activeZone.zoneIndex] =
          (track.zoneDwellMs[activeZone.zoneIndex] ?? 0) + (now - track.zoneEnterTime);
      }
    }

    const existingAyah = practiceRef.current[entry.ayahNumber];
    const prevKey =
      entry.word.i > 1 ? `${surahId}:${entry.ayahNumber}:${entry.word.i - 1}` : '';
    const prevResult = prevKey ? existingAyah?.resultsByWordKey[prevKey] : undefined;
    const junctionGrace =
      profile.isJunctionContinuation && prevResult?.status === 'clean';

    let status: WordPracticeStatus = 'clean';
    const failed: MissedTajweedZone[] = [];

    if (track.usedSubZones) {
      for (const z of entry.zones) {
        if (z.isSilent) continue;
        const actualZoneMs = Math.round(track.zoneDwellMs[z.zoneIndex] ?? 0);

        if (z.requiresBounce) {
          if (!track.zoneBounced.has(z.zoneIndex)) {
            failed.push({
              text: z.displayText || entry.word.t,
              rule: z.rule ?? 'qalaqah',
              issue: 'qalqalah_bounce',
              actualMs: actualZoneMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
              targetCounts: z.targetCounts,
            });
          } else if (z.maxPassMs > 0 && actualZoneMs > z.maxPassMs) {
            failed.push({
              text: z.displayText || entry.word.t,
              rule: z.rule ?? 'qalaqah',
              issue: 'overheld',
              actualMs: actualZoneMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
              targetCounts: z.targetCounts,
            });
          }
        } else if (z.isNoHoldRule) {
          if (z.maxPassMs > 0 && actualZoneMs > z.maxPassMs) {
            failed.push({
              text: z.displayText || entry.word.t,
              rule: 'izhar_halqi',
              issue: 'izhar_overheld',
              actualMs: actualZoneMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
              targetCounts: 0,
            });
          }
        } else if (z.isTajweedZone) {
          if (!junctionGrace && actualZoneMs < z.minPassMs) {
            failed.push({
              text: z.displayText || entry.word.t,
              rule: z.rule ?? profile.significantRules[0] ?? 'tajweed',
              issue: 'rushed',
              actualMs: actualZoneMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
              targetCounts: z.targetCounts,
            });
          } else if (z.maxPassMs > 0 && actualZoneMs > z.maxPassMs) {
            failed.push({
              text: z.displayText || entry.word.t,
              rule: z.rule ?? profile.significantRules[0] ?? 'tajweed',
              issue: 'overheld',
              actualMs: actualZoneMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
              targetCounts: z.targetCounts,
            });
          }
        } else if (z.maxPassMs > 0 && actualZoneMs > z.maxPassMs) {
          failed.push({
            text: z.displayText || entry.word.t,
            rule: 'over_elongation',
            issue: 'overheld',
            actualMs: actualZoneMs,
            expectedMs: z.expectedMs,
            maxPassMs: z.maxPassMs,
            targetCounts: 0,
          });
        }
      }

      if (failed.length === 0 && dwellMs > entry.maxPassMs) {
        failed.push({
          text: entry.word.t,
          rule: 'over_elongation',
          issue: 'overheld',
          actualMs: dwellMs,
          expectedMs,
          maxPassMs: entry.maxPassMs,
          targetCounts: 0,
        });
      }
    } else {
      if (profile.cue === 'qalqalah') {
        if (!track.wordBounced) {
          failed.push({
            text: entry.word.t,
            rule: 'qalaqah',
            issue: 'qalqalah_bounce',
            actualMs: dwellMs,
            expectedMs,
            maxPassMs: entry.maxPassMs,
            targetCounts: 1,
          });
        } else if (dwellMs > entry.maxPassMs) {
          failed.push({
            text: entry.word.t,
            rule: 'qalaqah',
            issue: 'overheld',
            actualMs: dwellMs,
            expectedMs,
            maxPassMs: entry.maxPassMs,
            targetCounts: 1,
          });
        }
      } else if (profile.isTajweedJudged && !junctionGrace && dwellMs < minPassMs) {
        failed.push({
          text: entry.word.t,
          rule: profile.significantRules[0] ?? 'tajweed',
          issue: 'rushed',
          actualMs: dwellMs,
          expectedMs,
          maxPassMs: entry.maxPassMs,
          targetCounts: profile.targetCounts,
        });
      } else if (dwellMs > entry.maxPassMs) {
        failed.push({
          text: entry.word.t,
          rule: profile.significantRules[0] ?? 'over_elongation',
          issue: 'overheld',
          actualMs: dwellMs,
          expectedMs,
          maxPassMs: entry.maxPassMs,
          targetCounts: profile.targetCounts,
        });
      }
    }

    if (failed.length > 0) {
      if (failed.some((f) => f.issue === 'qalqalah_bounce')) {
        status = 'qalqalah_bounce';
      } else if (
        failed.some((f) => f.issue === 'overheld' || f.issue === 'izhar_overheld')
      ) {
        status = 'overheld';
      } else {
        status = 'rushed';
      }
    }
    const missedZones = failed.length > 0 ? failed : undefined;

    if (status !== 'clean') {
      hapticFlagged(hapticsRef.current);
    }

    const result: TajweedWordResult = {
      wordIndex: entry.word.i,
      wordKey: entry.wordKey,
      word: entry.word,
      status,
      actualMs: dwellMs,
      expectedMs,
      maxPassMs: entry.maxPassMs,
      targetCounts: profile.targetCounts,
      rules: profile.significantRules,
      missedZones,
    };

    const ayahEntries = timingsByAyah.get(entry.ayahNumber) ?? [];
    const totalCount = ayahEntries.length;
    const tajweedTotal = ayahEntries.filter(
      (e) => e.profile.isTajweedJudged && !e.profile.isJunctionContinuation
    ).length;

    const prevState: AyahPracticeState = existingAyah ?? {
      resultsByWordKey: {},
      flaggedWords: [],
      cleanCount: 0,
      totalCount,
      visitedCount: 0,
      tajweedClean: 0,
      tajweedTotal,
    };

    const nextMap = { ...prevState.resultsByWordKey, [entry.wordKey]: result };
    const allResults = Object.values(nextMap);
    const flagged = allResults
      .filter((r) => r.status !== 'clean')
      .sort((a, b) => a.wordIndex - b.wordIndex);
    const cleanCount = allResults.filter((r) => r.status === 'clean').length;
    const tajweedClean = ayahEntries.filter((e) => {
      if (!e.profile.isTajweedJudged || e.profile.isJunctionContinuation) return false;
      return nextMap[e.wordKey]?.status === 'clean';
    }).length;

    const nextState: AyahPracticeState = {
      resultsByWordKey: nextMap,
      flaggedWords: flagged,
      cleanCount,
      totalCount,
      visitedCount: allResults.length,
      tajweedClean,
      tajweedTotal,
    };

    practiceRef.current = {
      ...practiceRef.current,
      [entry.ayahNumber]: nextState,
    };
    setPracticeByAyah(practiceRef.current);

    if (onAyahPracticed && totalCount > 0) {
      onAyahPracticed(surahId, entry.ayahNumber, cleanCount, totalCount);
    }
  }, [onAyahPracticed, surahId, timingsByAyah]);

  const beginWordTrack = useCallback(
    (
      entry: WordTimingEntry,
      rowCenterY = 0,
      options?: {
        usedSubZones?: boolean;
        initialZoneIndex?: number;
        clientY?: number;
        bounceThresholdPx?: number;
      }
    ) => {
      const now = performance.now();
      const usedSubZones = Boolean(options?.usedSubZones);
      const initialZoneIndex = usedSubZones ? options?.initialZoneIndex ?? 0 : 0;
      const initialZone = usedSubZones
        ? entry.zones[initialZoneIndex] ?? entry.zones[0]
        : null;
      const initY = options?.clientY ?? 0;

      activeTrackRef.current = {
        entry,
        enterTime: now,
        rowCenterY,
        hapticFired: false,
        usedSubZones,
        activeZoneIndex: initialZoneIndex,
        zoneEnterTime: now,
        zoneDwellMs: {},
        zoneHapticFired: new Set(),
        zoneMinY: initY ? { [initialZoneIndex]: initY } : {},
        zoneMaxY: initY ? { [initialZoneIndex]: initY } : {},
        zoneBounced: new Set(),
        zoneOverheldHaptic: new Set(),
        wordMinY: initY,
        wordMaxY: initY,
        wordBounced: false,
        bounceThresholdPx: options?.bounceThresholdPx ?? QALQALAH_BOUNCE_PX,
        overheldHapticFired: false,
        lastBeatHaptic: 1,
        zoneLastBeatHaptic: {},
      };

      const reachedImmediately = usedSubZones
        ? false
        : !entry.profile.isTajweedJudged;

      if (
        (usedSubZones && initialZone?.requiresBounce) ||
        (!usedSubZones && entry.profile.cue === 'qalqalah')
      ) {
        hapticQalqalahEnter(hapticsRef.current);
      } else if (
        (usedSubZones && initialZone?.isTajweedZone) ||
        (!usedSubZones && entry.profile.isTajweedJudged)
      ) {
        hapticZoneEnter(hapticsRef.current);
      } else {
        hapticWordTick(hapticsRef.current);
      }

      updateActiveWordMeta({
        ayahNumber: entry.ayahNumber,
        activeWordKey: entry.wordKey,
        activeZoneIndex: usedSubZones ? initialZoneIndex : null,
        activeSegmentIndices: initialZone ? initialZone.segmentIndices : [],
        zoneReached: !usedSubZones && reachedImmediately,
        wordCompleted: reachedImmediately,
        isOverheld: false,
        qalqalahBounced: false,
        reachedTarget: reachedImmediately,
      });

      emitLiveSnapshot({
        active: true,
        mode: 'glide',
        ayahNumber: entry.ayahNumber,
        wordKey: entry.wordKey,
        word: entry.word,
        profile: entry.profile,
        activeZone: initialZone,
        progressRatio: initialZone ? initialZone.startFraction : 0.04,
        dwellMs: 0,
        expectedMs: initialZone ? initialZone.expectedMs : entry.expectedMs,
        minPassMs: initialZone ? initialZone.minPassMs : entry.minPassMs,
        currentBeat: initialZone
          ? initialZone.targetCounts > 0 && !initialZone.requiresBounce
            ? 1
            : 0
          : entry.profile.targetCounts > 0 && entry.profile.cue !== 'qalqalah'
            ? 1
            : 0,
        targetCounts: initialZone
          ? initialZone.requiresBounce || initialZone.isNoHoldRule
            ? 0
            : initialZone.targetCounts
          : entry.profile.cue === 'qalqalah'
            ? 0
            : entry.profile.targetCounts,
        zoneReached: !usedSubZones && reachedImmediately,
        wordCompleted: reachedImmediately,
        isOverheld: false,
        qalqalahBounced: false,
        reachedTarget: reachedImmediately,
      });

      startGlideRaf();
    },
    [emitLiveSnapshot, startGlideRaf, updateActiveWordMeta]
  );

  const updateTrackVerticalBounce = useCallback(
    (track: ActiveWordTrack, clientY: number) => {
      if (track.wordMinY === 0 && track.wordMaxY === 0) {
        track.wordMinY = clientY;
        track.wordMaxY = clientY;
      } else {
        track.wordMinY = Math.min(track.wordMinY, clientY);
        track.wordMaxY = Math.max(track.wordMaxY, clientY);
      }
      if (track.wordMaxY - track.wordMinY >= track.bounceThresholdPx) {
        track.wordBounced = true;
      }

      if (track.usedSubZones) {
        const zIdx = track.activeZoneIndex;
        const zone = track.entry.zones[zIdx];
        if (!zone) return;
        const prevMin = track.zoneMinY[zIdx];
        const prevMax = track.zoneMaxY[zIdx];
        track.zoneMinY[zIdx] = prevMin === undefined ? clientY : Math.min(prevMin, clientY);
        track.zoneMaxY[zIdx] = prevMax === undefined ? clientY : Math.max(prevMax, clientY);

        if (
          zone.requiresBounce &&
          track.zoneMaxY[zIdx] - track.zoneMinY[zIdx] >= track.bounceThresholdPx &&
          !track.zoneBounced.has(zIdx)
        ) {
          track.zoneBounced.add(zIdx);
          hapticQalqalahBounce(hapticsRef.current);
          const now = performance.now();
          const zoneDwell =
            (track.zoneDwellMs[zIdx] ?? 0) + (now - track.zoneEnterTime);
          const evalRes = evaluateSubZoneProgress(
            track.entry,
            zIdx,
            zoneDwell,
            track.zoneDwellMs,
            track.zoneBounced
          );
          updateActiveWordMeta({
            ayahNumber: track.entry.ayahNumber,
            activeWordKey: track.entry.wordKey,
            activeZoneIndex: zIdx,
            activeSegmentIndices: zone.segmentIndices,
            zoneReached: evalRes.zoneReached,
            wordCompleted: evalRes.wordCompleted,
            isOverheld: evalRes.isOverheld,
            qalqalahBounced: true,
            reachedTarget: evalRes.wordCompleted,
          });
        }
      } else if (
        track.entry.profile.cue === 'qalqalah' &&
        track.wordBounced &&
        !track.hapticFired
      ) {
        track.hapticFired = true;
        hapticQalqalahBounce(hapticsRef.current);
        updateActiveWordMeta({
          ayahNumber: track.entry.ayahNumber,
          activeWordKey: track.entry.wordKey,
          activeZoneIndex: null,
          activeSegmentIndices: [],
          zoneReached: true,
          wordCompleted: true,
          isOverheld: false,
          qalqalahBounced: true,
          reachedTarget: true,
        });
      }
    },
    [updateActiveWordMeta]
  );

  const endGlideSession = useCallback(
    (cancel = false) => {
      stopGlideRaf();
      if (cancel) {
        activeTrackRef.current = null;
      } else {
        finalizeCurrentWord();
      }
      sessionMetaRef.current = null;
      updateActiveWordMeta({
        ayahNumber: null,
        activeWordKey: null,
        activeZoneIndex: null,
        activeSegmentIndices: [],
        zoneReached: false,
        wordCompleted: false,
        isOverheld: false,
        qalqalahBounced: false,
        reachedTarget: false,
      });
      if (!lastAudioGuideRef.current.wasActive && pacerAyahRef.current === null) {
        emitLiveSnapshot(IDLE_LIVE_SNAPSHOT);
      }
    },
    [emitLiveSnapshot, finalizeCurrentWord, stopGlideRaf, updateActiveWordMeta]
  );

  const shouldCancelSessionOnEnd = useCallback(
    (e: ReactPointerEvent<HTMLElement>): boolean => {
      if (e.type === 'pointercancel') return true;
      const session = sessionMetaRef.current;
      const track = activeTrackRef.current;
      if (!session || !track) return false;

      const dx = e.clientX - session.startX;
      const dist = Math.hypot(dx, e.clientY - session.startY);
      const elapsed = performance.now() - session.startTime;
      const now = performance.now();

      let reachedTarget = true;
      let isOverheld = now - track.enterTime > track.entry.maxPassMs;
      if (track.usedSubZones) {
        const z = track.entry.zones[track.activeZoneIndex];
        if (z) {
          const zDwell = (track.zoneDwellMs[z.zoneIndex] ?? 0) + (now - track.zoneEnterTime);
          const evalRes = evaluateSubZoneProgress(
            track.entry,
            track.activeZoneIndex,
            zDwell,
            track.zoneDwellMs,
            track.zoneBounced
          );
          reachedTarget = evalRes.zoneReached;
          isOverheld = isOverheld || evalRes.isOverheld;
        }
      } else if (track.entry.profile.cue === 'qalqalah') {
        reachedTarget = track.wordBounced && !isOverheld;
      } else if (track.entry.profile.isTajweedJudged) {
        reachedTarget = now - track.enterTime >= track.entry.minPassMs && !isOverheld;
      }

      if (isOverheld) {
        return false;
      }
      if (!session.advancedForward && dist < 10 && elapsed < 220) {
        return true;
      }
      if (!session.advancedForward && dx > 14 && !reachedTarget) {
        return true;
      }
      return false;
    },
    []
  );

  // --- 1. Under-Ayah 1D Rail Handlers (immune to vertical drift & line wraps) ---
  const resolveRailEntryAtX = useCallback(
    (
      railEl: HTMLElement,
      clientX: number
    ): { entry: WordTimingEntry; rect: DOMRect } | null => {
      const items = railEl.querySelectorAll<HTMLElement>('[data-rail-word-key]');
      let bestEl: HTMLElement | null = null;
      let bestRect: DOMRect | null = null;
      let bestDist = Infinity;

      for (const item of items) {
        const rect = item.getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right) {
          bestEl = item;
          bestRect = rect;
          bestDist = 0;
          break;
        }
        const dist =
          clientX < rect.left ? rect.left - clientX : clientX - rect.right;
        if (dist < bestDist) {
          bestDist = dist;
          bestEl = item;
          bestRect = rect;
        }
      }

      const key = bestEl?.dataset.railWordKey;
      const entry = key ? entryByWordKey.get(key) ?? null : null;
      return entry && bestRect ? { entry, rect: bestRect } : null;
    },
    [entryByWordKey]
  );

  const resolveSubZoneIndex = (
    entry: WordTimingEntry,
    rect: DOMRect,
    clientX: number
  ): number => {
    const rtlFraction = Math.max(
      0,
      Math.min(1, (rect.right - clientX) / Math.max(1, rect.width))
    );
    const idx = entry.zones.findIndex(
      (z) => rtlFraction >= z.startFraction && rtlFraction <= z.endFraction
    );
    return idx >= 0 ? idx : entry.zones.length - 1;
  };

  const handleRailPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      activeRailPointerIdRef.current = e.pointerId;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      sessionMetaRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        advancedForward: false,
      };
      const resolved = resolveRailEntryAtX(e.currentTarget, e.clientX);
      if (resolved) {
        const { entry, rect } = resolved;
        const usedSubZones =
          entry.zones.length > 1 && rect.width >= MIN_SUBZONE_WORD_WIDTH_PX;
        const initialZoneIndex = usedSubZones
          ? resolveSubZoneIndex(entry, rect, e.clientX)
          : 0;
        const bounceThresholdPx =
          e.pointerType === 'touch' ? QALQALAH_BOUNCE_TOUCH_PX : QALQALAH_BOUNCE_PX;
        beginWordTrack(entry, 0, {
          usedSubZones,
          initialZoneIndex,
          clientY: e.clientY,
          bounceThresholdPx,
        });
      }
    },
    [beginWordTrack, resolveRailEntryAtX]
  );

  const handleRailPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (activeRailPointerIdRef.current !== e.pointerId) return;
      const resolved = resolveRailEntryAtX(e.currentTarget, e.clientX);
      if (!resolved) return;

      const { entry, rect } = resolved;
      const current = activeTrackRef.current;
      const usedSubZones =
        entry.zones.length > 1 && rect.width >= MIN_SUBZONE_WORD_WIDTH_PX;
      const bounceThresholdPx =
        e.pointerType === 'touch' ? QALQALAH_BOUNCE_TOUCH_PX : QALQALAH_BOUNCE_PX;

      if (!current) {
        const initialZoneIndex = usedSubZones
          ? resolveSubZoneIndex(entry, rect, e.clientX)
          : 0;
        beginWordTrack(entry, 0, {
          usedSubZones,
          initialZoneIndex,
          clientY: e.clientY,
          bounceThresholdPx,
        });
        return;
      }

      if (current.entry.wordKey === entry.wordKey) {
        updateTrackVerticalBounce(current, e.clientY);
        if (current.usedSubZones) {
          const zIdx = resolveSubZoneIndex(entry, rect, e.clientX);
          if (zIdx > current.activeZoneIndex) {
            const now = performance.now();
            const prevZone = entry.zones[current.activeZoneIndex];
            if (prevZone) {
              current.zoneDwellMs[prevZone.zoneIndex] =
                (current.zoneDwellMs[prevZone.zoneIndex] ?? 0) +
                (now - current.zoneEnterTime);
            }
            current.activeZoneIndex = zIdx;
            current.zoneEnterTime = now;
            current.zoneMinY[zIdx] = e.clientY;
            current.zoneMaxY[zIdx] = e.clientY;
            if (sessionMetaRef.current) {
              sessionMetaRef.current.advancedForward = true;
            }
            const nextZone = entry.zones[zIdx];
            if (nextZone?.requiresBounce) {
              hapticQalqalahEnter(hapticsRef.current);
            } else if (nextZone?.isTajweedZone) {
              hapticZoneEnter(hapticsRef.current);
            }
            const {
              zoneReached,
              wordCompleted,
              isOverheld,
              qalqalahBounced,
            } = evaluateSubZoneProgress(
              entry,
              zIdx,
              0,
              current.zoneDwellMs,
              current.zoneBounced
            );
            updateActiveWordMeta({
              ayahNumber: entry.ayahNumber,
              activeWordKey: entry.wordKey,
              activeZoneIndex: zIdx,
              activeSegmentIndices: nextZone ? nextZone.segmentIndices : [],
              zoneReached,
              wordCompleted,
              isOverheld,
              qalqalahBounced,
              reachedTarget: wordCompleted,
            });
          }
        }
        return;
      }

      if (entry.ayahNumber === current.entry.ayahNumber) {
        if (entry.word.i < current.entry.word.i) {
          // Ignore accidental backward (L -> R) slip
          return;
        }
        if (entry.word.i > current.entry.word.i && sessionMetaRef.current) {
          sessionMetaRef.current.advancedForward = true;
        }
      }

      finalizeCurrentWord();
      const initialZoneIndex = usedSubZones
        ? resolveSubZoneIndex(entry, rect, e.clientX)
        : 0;
      beginWordTrack(entry, 0, {
        usedSubZones,
        initialZoneIndex,
        clientY: e.clientY,
        bounceThresholdPx,
      });
    },
    [
      beginWordTrack,
      finalizeCurrentWord,
      resolveRailEntryAtX,
      updateActiveWordMeta,
      updateTrackVerticalBounce,
    ]
  );

  const handleRailPointerEnd = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (activeRailPointerIdRef.current !== e.pointerId) return;
      activeRailPointerIdRef.current = null;
      endGlideSession(shouldCancelSessionOnEnd(e));
    },
    [endGlideSession, shouldCancelSessionOnEnd]
  );

  // --- 2. Direct-on-Text Handlers (pan-y scroll safe + tap detection + row/sequential guard + cluster tracking) ---
  const resolveTextWordAt = (
    clientX: number,
    clientY: number
  ): {
    el: HTMLElement;
    entry: WordTimingEntry;
    centerY: number;
    rect: DOMRect;
  } | null => {
    const raw = document.elementFromPoint(clientX, clientY);
    const wordEl = raw?.closest<HTMLElement>('[data-word-key]');
    if (!wordEl?.dataset.wordKey) return null;
    const entry = entryByWordKey.get(wordEl.dataset.wordKey);
    if (!entry) return null;
    const rect = wordEl.getBoundingClientRect();
    return { el: wordEl, entry, centerY: rect.top + rect.height / 2, rect };
  };

  const handleTextPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const raw = document.elementFromPoint(e.clientX, e.clientY);
    const wordEl = raw?.closest<HTMLElement>('[data-word-key]') ?? null;
    textGestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      wordEl,
      ayahEl: e.currentTarget,
      locked: false,
      allowGlide: !isMobileOrTouchTextInput(e),
    };
  }, []);

  const handleTextPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const pending = textGestureRef.current;
      if (!pending || pending.pointerId !== e.pointerId) return;

      if (!pending.allowGlide) {
        if (Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY) > 10) {
          textGestureRef.current = null;
        }
        return;
      }

      if (!pending.locked) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        const dist = Math.hypot(dx, dy);
        if (dist <= 10) return;

        // Vertical scroll intent: release cleanly to browser pan-y
        if (Math.abs(dy) > Math.abs(dx) * 0.9) {
          textGestureRef.current = null;
          return;
        }

        // Ignore accidental Left-to-Right (backwards) swipes on text
        if (dx > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          textGestureRef.current = null;
          return;
        }

        if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          pending.locked = true;
          pending.ayahEl.setPointerCapture?.(e.pointerId);
          sessionMetaRef.current = {
            startX: pending.startX,
            startY: pending.startY,
            startTime: pending.startTime,
            advancedForward: false,
          };
          const initialKey = pending.wordEl?.dataset.wordKey;
          const initialEntry = initialKey ? entryByWordKey.get(initialKey) : undefined;
          if (initialEntry && pending.wordEl) {
            const rect = pending.wordEl.getBoundingClientRect();
            const usedSubZones =
              initialEntry.zones.length > 1 &&
              rect.width >= MIN_SUBZONE_WORD_WIDTH_PX;
            const initialZoneIndex = usedSubZones
              ? resolveSubZoneIndex(initialEntry, rect, e.clientX)
              : 0;
            beginWordTrack(initialEntry, rect.top + rect.height / 2, {
              usedSubZones,
              initialZoneIndex,
              clientY: e.clientY,
            });
          } else {
            const hit = resolveTextWordAt(e.clientX, e.clientY);
            if (hit) {
              const usedSubZones =
                hit.entry.zones.length > 1 &&
                hit.rect.width >= MIN_SUBZONE_WORD_WIDTH_PX;
              const initialZoneIndex = usedSubZones
                ? resolveSubZoneIndex(hit.entry, hit.rect, e.clientX)
                : 0;
              beginWordTrack(hit.entry, hit.centerY, {
                usedSubZones,
                initialZoneIndex,
                clientY: e.clientY,
              });
            }
          }
        }
        return;
      }

      const hit = resolveTextWordAt(e.clientX, e.clientY);
      if (!hit) return;

      const current = activeTrackRef.current;
      if (current && current.entry.wordKey === hit.entry.wordKey) {
        updateTrackVerticalBounce(current, e.clientY);
        if (current.usedSubZones) {
          const zIdx = resolveSubZoneIndex(hit.entry, hit.rect, e.clientX);
          if (zIdx > current.activeZoneIndex) {
            const now = performance.now();
            const prevZone = hit.entry.zones[current.activeZoneIndex];
            if (prevZone) {
              current.zoneDwellMs[prevZone.zoneIndex] =
                (current.zoneDwellMs[prevZone.zoneIndex] ?? 0) +
                (now - current.zoneEnterTime);
            }
            current.activeZoneIndex = zIdx;
            current.zoneEnterTime = now;
            current.zoneMinY[zIdx] = e.clientY;
            current.zoneMaxY[zIdx] = e.clientY;
            if (sessionMetaRef.current) {
              sessionMetaRef.current.advancedForward = true;
            }
            const nextZone = hit.entry.zones[zIdx];
            if (nextZone?.requiresBounce) {
              hapticQalqalahEnter(hapticsRef.current);
            } else if (nextZone?.isTajweedZone) {
              hapticZoneEnter(hapticsRef.current);
            }
            const {
              zoneReached,
              wordCompleted,
              isOverheld,
              qalqalahBounced,
            } = evaluateSubZoneProgress(
              hit.entry,
              zIdx,
              0,
              current.zoneDwellMs,
              current.zoneBounced
            );
            updateActiveWordMeta({
              ayahNumber: hit.entry.ayahNumber,
              activeWordKey: hit.entry.wordKey,
              activeZoneIndex: zIdx,
              activeSegmentIndices: nextZone ? nextZone.segmentIndices : [],
              zoneReached,
              wordCompleted,
              isOverheld,
              qalqalahBounced,
              reachedTarget: wordCompleted,
            });
          }
        }
        return;
      }

      if (current && current.entry.ayahNumber === hit.entry.ayahNumber) {
        if (hit.entry.word.i <= current.entry.word.i) {
          // Ignore accidental backward (L -> R) slip
          return;
        }
        const indexDelta = hit.entry.word.i - current.entry.word.i;
        const sameVisualRow = Math.abs(hit.centerY - current.rowCenterY) <= 18;
        if (indexDelta > 1 && !sameVisualRow) {
          // Ignore accidental diagonal brush hits when wrapping lines
          return;
        }
        if (sessionMetaRef.current) {
          sessionMetaRef.current.advancedForward = true;
        }
      }

      if (current) finalizeCurrentWord();
      const usedSubZones =
        hit.entry.zones.length > 1 &&
        hit.rect.width >= MIN_SUBZONE_WORD_WIDTH_PX;
      const initialZoneIndex = usedSubZones
        ? resolveSubZoneIndex(hit.entry, hit.rect, e.clientX)
        : 0;
      beginWordTrack(hit.entry, hit.centerY, {
        usedSubZones,
        initialZoneIndex,
        clientY: e.clientY,
      });
    },
    [
      beginWordTrack,
      entryByWordKey,
      finalizeCurrentWord,
      updateActiveWordMeta,
      updateTrackVerticalBounce,
    ]
  );

  const handleTextPointerEnd = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const pending = textGestureRef.current;
      if (!pending || pending.pointerId !== e.pointerId) return;
      textGestureRef.current = null;

      if (!pending.locked) {
        if (e.type === 'pointerup') {
          const dist = Math.hypot(
            e.clientX - pending.startX,
            e.clientY - pending.startY
          );
          const elapsed = performance.now() - pending.startTime;
          const key = pending.wordEl?.dataset.wordKey;
          const entry = key ? entryByWordKey.get(key) : undefined;
          if (dist < 10 && elapsed < 260 && entry && onTapWord) {
            onTapWord(entry.word, entry.ayahNumber);
          }
        }
        return;
      }

      endGlideSession(shouldCancelSessionOnEnd(e));
    },
    [endGlideSession, entryByWordKey, onTapWord, shouldCancelSessionOnEnd]
  );

  const clearAyahPractice = useCallback((ayahNumber: number) => {
    const next = { ...practiceRef.current };
    delete next[ayahNumber];
    practiceRef.current = next;
    setPracticeByAyah(next);
  }, []);

  // --- 3. Calibration Bismillah Handlers (starts at word 1, enforces 1->2->3->4, 1D X-hit) ---
  const resolveCalStepAtX = (container: HTMLElement, clientX: number): number | null => {
    const items = container.querySelectorAll<HTMLElement>('[data-cal-key]');
    let bestStep: number | null = null;
    let bestDist = Infinity;

    for (const item of items) {
      const key = item.dataset.calKey ?? '';
      const step = Number(key.split(':')[1]);
      if (!Number.isFinite(step)) continue;
      const rect = item.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) {
        return step;
      }
      const dist = clientX < rect.left ? rect.left - clientX : clientX - rect.right;
      if (dist < bestDist) {
        bestDist = dist;
        bestStep = step;
      }
    }
    return bestStep;
  };

  const handleCalibrationDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    calPointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setCalibrating(true);
    setCalError(null);
    calStartRef.current = null;
    calHighestStepRef.current = 0;

    const step = resolveCalStepAtX(e.currentTarget, e.clientX);
    if (step === 1) {
      calStartRef.current = performance.now();
      calHighestStepRef.current = 1;
      setCalActiveKey('cal:1');
      setCalVisitedCount(1);
      hapticCalStep(hapticsRef.current);
    } else {
      setCalActiveKey(null);
      setCalVisitedCount(0);
    }
  }, []);

  const handleCalibrationMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (calPointerIdRef.current !== e.pointerId) return;
    const step = resolveCalStepAtX(e.currentTarget, e.clientX);
    if (!step) return;

    if (calHighestStepRef.current === 0 && step === 1) {
      calStartRef.current = performance.now();
      calHighestStepRef.current = 1;
      setCalActiveKey('cal:1');
      setCalVisitedCount(1);
      hapticCalStep(hapticsRef.current);
      return;
    }

    if (step === calHighestStepRef.current + 1) {
      calHighestStepRef.current = step;
      setCalActiveKey(`cal:${step}`);
      setCalVisitedCount(step);
      hapticCalStep(hapticsRef.current);
    }
  }, []);

  const handleCalibrationEnd = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (calPointerIdRef.current !== e.pointerId) return;
      calPointerIdRef.current = null;

      const start = calStartRef.current;
      const highest = calHighestStepRef.current;
      calStartRef.current = null;
      calHighestStepRef.current = 0;
      setCalibrating(false);
      setCalActiveKey(null);
      setCalVisitedCount(0);

      if (!start || highest < 4) {
        setCalError('Slide smoothly R → L starting on بِسْمِ across all 4 words.');
        return;
      }

      const elapsed = performance.now() - start;
      if (elapsed < 900) {
        setCalError('That was too quick — glide at your real silent reading pace.');
        return;
      }

      setCalError(null);
      hapticCalSuccess(hapticsRef.current);
      onCalibrated(computeCalibrationMultiplier(elapsed, reciter));
    },
    [onCalibrated, reciter]
  );

  // --- 4. Shadow Pacer (sub-zone aware) ---
  const togglePacer = useCallback(
    (ayah: AyahData) => {
      if (pacerAyahRef.current === ayah.n) {
        stopPacer();
        return;
      }

      stopPacer();
      onStopAudio?.();
      const entries = timingsByAyah.get(ayah.n) ?? [];
      if (entries.length === 0) return;

      interface PacerInterval {
        entry: WordTimingEntry;
        zone: WordSegmentZone | null;
        start: number;
        end: number;
        duration: number;
      }

      const intervals: PacerInterval[] = [];
      let cursor = 0;
      for (const entry of entries) {
        if (entry.zones.length > 1) {
          const rawDurs = entry.zones.map((z) =>
            z.expectedMs > 0 ? z.expectedMs : 60
          );
          const rawTotal = rawDurs.reduce((s, d) => s + d, 0) || 1;
          let acc = 0;
          for (let i = 0; i < entry.zones.length; i += 1) {
            const z = entry.zones[i];
            const dur =
              i === entry.zones.length - 1
                ? Math.max(40, entry.expectedMs - acc)
                : Math.max(40, Math.round((entry.expectedMs * rawDurs[i]) / rawTotal));
            intervals.push({
              entry,
              zone: z,
              start: cursor + acc,
              end: cursor + acc + dur,
              duration: dur,
            });
            acc += dur;
          }
          cursor += Math.max(acc, entry.expectedMs);
        } else {
          intervals.push({
            entry,
            zone: entry.zones[0] ?? null,
            start: cursor,
            end: cursor + entry.expectedMs,
            duration: entry.expectedMs,
          });
          cursor += entry.expectedMs;
        }
      }

      const totalDuration = cursor;
      const startTime = performance.now();
      pacerAyahRef.current = ayah.n;
      setPacerAyahNumber(ayah.n);

      let lastWordKey: string | null = null;
      let lastZoneKey = '';

      const stepPacer = () => {
        if (pacerAyahRef.current !== ayah.n) return;
        const elapsed = performance.now() - startTime;
        if (elapsed >= totalDuration) {
          stopPacer();
          return;
        }

        const current =
          intervals.find((iv) => elapsed >= iv.start && elapsed < iv.end) ??
          intervals[intervals.length - 1];

        if (current.entry.wordKey !== lastWordKey) {
          lastWordKey = current.entry.wordKey;
          setPacerWordKey(lastWordKey);
        }

        const zoneKey = current.zone?.zoneKey ?? current.entry.wordKey;
        if (zoneKey !== lastZoneKey) {
          lastZoneKey = zoneKey;
          setPacerZoneIndex(current.zone ? current.zone.zoneIndex : null);
          setPacerSegmentIndices(
            current.entry.zones.length > 1 && current.zone
              ? current.zone.segmentIndices
              : []
          );
          if (!activeTrackRef.current && current.zone?.requiresBounce) {
            hapticQalqalahEnter(hapticsRef.current);
          }
        }

        const localMs = elapsed - current.start;
        const zone = current.zone;
        const useZoneMetrics = Boolean(zone && current.entry.zones.length > 1);
        const denom = Math.max(current.duration, 80);
        const localRatio = Math.min(1, localMs / denom);
        const progressRatio =
          useZoneMetrics && zone
            ? zone.startFraction + localRatio * (zone.endFraction - zone.startFraction)
            : localRatio;
        const targetCounts = useZoneMetrics
          ? zone!.targetCounts
          : current.entry.profile.targetCounts;
        const currentBeat =
          targetCounts > 0
            ? Math.min(targetCounts, Math.floor(localRatio * targetCounts) + 1)
            : 0;
        const minPass = useZoneMetrics
          ? zone!.minPassMs
          : current.entry.minPassMs;
        const zoneReached = !useZoneMetrics
          ? localMs >= minPass
          : !zone!.isTajweedZone || localMs >= minPass;
        const lastNonSilentIdx = getLastNonSilentZoneIndex(current.entry.zones);
        const wordCompleted = !useZoneMetrics
          ? localMs >= minPass
          : zone!.zoneIndex >= lastNonSilentIdx && zoneReached;

        if (!activeTrackRef.current) {
          emitLiveSnapshot({
            active: true,
            mode: 'pacer',
            ayahNumber: ayah.n,
            wordKey: current.entry.wordKey,
            word: current.entry.word,
            profile: current.entry.profile,
            activeZone: useZoneMetrics ? zone : null,
            progressRatio,
            dwellMs: Math.round(localMs),
            expectedMs: current.duration,
            minPassMs: minPass,
            currentBeat,
            targetCounts,
            zoneReached,
            wordCompleted,
            isOverheld: false,
            qalqalahBounced: Boolean(zone?.requiresBounce && zoneReached),
            reachedTarget: wordCompleted,
          });
        }

        pacerRafRef.current = requestAnimationFrame(stepPacer);
      };

      pacerRafRef.current = requestAnimationFrame(stepPacer);
    },
    [emitLiveSnapshot, onStopAudio, stopPacer, timingsByAyah]
  );

  const guideMode: 'qari' | 'pacer' | null =
    audioGuideAyahNumber !== null
      ? 'qari'
      : pacerAyahNumber !== null
        ? 'pacer'
        : null;
  const guideAyahNumber =
    guideMode === 'qari' ? audioGuideAyahNumber : pacerAyahNumber;
  const guideWordKey =
    guideMode === 'qari' ? audioGuideWordKey : pacerWordKey;
  const guideZoneIndex =
    guideMode === 'qari' ? audioGuideZoneIndex : pacerZoneIndex;
  const guideSegmentIndices =
    guideMode === 'qari' ? audioGuideSegmentIndices : pacerSegmentIndices;

  return {
    timingsByAyah,
    practiceByAyah,
    activeWordMeta,
    subscribeLiveProgress,
    calibrating,
    calActiveKey,
    calVisitedCount,
    calError,
    pacerAyahNumber,
    pacerWordKey,
    pacerZoneIndex,
    pacerSegmentIndices,
    guideMode,
    guideAyahNumber,
    guideWordKey,
    guideZoneIndex,
    guideSegmentIndices,
    togglePacer,
    stopPacer,
    handleRailPointerDown,
    handleRailPointerMove,
    handleRailPointerEnd,
    handleTextPointerDown,
    handleTextPointerMove,
    handleTextPointerEnd,
    clearAyahPractice,
    handleCalibrationDown,
    handleCalibrationMove,
    handleCalibrationEnd,
  };
}
