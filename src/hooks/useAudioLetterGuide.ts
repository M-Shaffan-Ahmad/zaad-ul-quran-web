import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReciterInfo } from '../data/reciters';
import type { AudioFrameSnapshot } from './useQuranAudio';
import type { AyahData, QuranScript } from '../types/quran';
import {
  buildAyahTimings,
  resolveAudioZoneForWord,
  type WordTimingEntry,
} from '../utils/tajweedTiming';

interface UseAudioLetterGuideOptions {
  surahId: number;
  ayahs: AyahData[];
  script: QuranScript;
  reciter: ReciterInfo;
  paceMultiplier: number;
  subscribeAudioFrame?: (cb: (frame: AudioFrameSnapshot) => void) => () => void;
}

interface AudioLetterGuideState {
  ayahNumber: number | null;
  wordKey: string | null;
  zoneIndex: number | null;
  zoneDurationMs: number;
  currentBeat: number;
  targetCounts: number;
}

const IDLE_STATE: AudioLetterGuideState = {
  ayahNumber: null,
  wordKey: null,
  zoneIndex: null,
  zoneDurationMs: 0,
  currentBeat: 0,
  targetCounts: 0,
};

export function useAudioLetterGuide({
  surahId,
  ayahs,
  script,
  reciter,
  paceMultiplier,
  subscribeAudioFrame,
}: UseAudioLetterGuideOptions) {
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

  const [guideState, setGuideState] = useState<AudioLetterGuideState>(IDLE_STATE);
  const lastMetaRef = useRef<{
    ayahNumber: number | null;
    wordKey: string | null;
    zoneIndex: number | null;
    currentBeat: number;
  }>({
    ayahNumber: null,
    wordKey: null,
    zoneIndex: null,
    currentBeat: 0,
  });

  useEffect(() => {
    if (!subscribeAudioFrame) {
      lastMetaRef.current = {
        ayahNumber: null,
        wordKey: null,
        zoneIndex: null,
        currentBeat: 0,
      };
      setGuideState(IDLE_STATE);
      return;
    }

    const clearIfActive = () => {
      const prev = lastMetaRef.current;
      if (
        prev.ayahNumber === null &&
        prev.wordKey === null &&
        prev.zoneIndex === null &&
        prev.currentBeat === 0
      ) {
        return;
      }
      lastMetaRef.current = {
        ayahNumber: null,
        wordKey: null,
        zoneIndex: null,
        currentBeat: 0,
      };
      setGuideState(IDLE_STATE);
    };

    return subscribeAudioFrame((frame) => {
      if (!frame.active || frame.surahId !== surahId || !frame.wordKey) {
        clearIfActive();
        return;
      }

      const entry = entryByWordKey.get(frame.wordKey);
      if (!entry) {
        clearIfActive();
        return;
      }

      const {
        zone,
        wordFraction,
        zoneStartFrac,
        zoneEndFrac,
        zoneWallDurationMs,
      } = resolveAudioZoneForWord(
        entry,
        frame.wordStartMs,
        frame.wordEndMs,
        frame.nowMs,
        frame.playbackRate
      );

      let nextTargetCounts = 0;
      let nextCurrentBeat = 0;
      if (
        zone &&
        zone.isTajweedZone &&
        zone.targetCounts >= 2 &&
        !zone.requiresBounce &&
        !zone.isNoHoldRule
      ) {
        const zoneSpan = Math.max(0.05, zoneEndFrac - zoneStartFrac);
        const localRatio = Math.max(
          0,
          Math.min(1, (wordFraction - zoneStartFrac) / zoneSpan)
        );
        nextTargetCounts = zone.targetCounts;
        nextCurrentBeat = Math.min(
          nextTargetCounts,
          Math.floor(localRatio * nextTargetCounts) + 1
        );
      }

      const nextAyahNumber = frame.ayahNumber ?? entry.ayahNumber;
      const nextWordKey = entry.wordKey;
      const nextZoneIndex = zone ? zone.zoneIndex : null;
      const prev = lastMetaRef.current;

      if (
        prev.ayahNumber !== nextAyahNumber ||
        prev.wordKey !== nextWordKey ||
        prev.zoneIndex !== nextZoneIndex ||
        prev.currentBeat !== nextCurrentBeat
      ) {
        lastMetaRef.current = {
          ayahNumber: nextAyahNumber,
          wordKey: nextWordKey,
          zoneIndex: nextZoneIndex,
          currentBeat: nextCurrentBeat,
        };
        setGuideState({
          ayahNumber: nextAyahNumber,
          wordKey: nextWordKey,
          zoneIndex: nextZoneIndex,
          zoneDurationMs: zoneWallDurationMs,
          currentBeat: nextCurrentBeat,
          targetCounts: nextTargetCounts,
        });
      }
    });
  }, [entryByWordKey, subscribeAudioFrame, surahId]);

  return {
    timingsByAyah,
    audioAyahNumber: guideState.ayahNumber,
    audioWordKey: guideState.wordKey,
    audioZoneIndex: guideState.zoneIndex,
    audioZoneDurationMs: guideState.zoneDurationMs,
    audioCurrentBeat: guideState.currentBeat,
    audioTargetCounts: guideState.targetCounts,
  };
}
