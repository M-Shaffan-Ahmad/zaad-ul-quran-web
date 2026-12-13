import { useEffect, useState } from 'react';
import { getReciterById, type ReciterId } from '../data/reciters';
import type { AyahData, SurahData, WordData } from '../types/quran';
import { fetchAuthenticatedReciterAudio } from '../utils/quranFoundationApi';
import { computePhoneticUnits } from '../utils/tajweedTiming';

export type ReciterTimingSource = 'bundled' | 'qf-content-api' | 'reciter-api' | 'fallback';

interface QdcVerseTiming {
  verse_key: string;
  timestamp_from: number;
  timestamp_to: number;
  segments?: number[][];
}

export interface QdcAudioFilePayload {
  audio_url?: string;
  verse_timings?: QdcVerseTiming[];
}

interface QdcAudioResponse {
  audio_files?: QdcAudioFilePayload[];
}

const reciterSurahCache = new Map<string, SurahData>();

export function cleanAudioUrl(rawUrl: string): string {
  return rawUrl.replace(/([^:])\/\/+/g, '$1/');
}

export function mergeQdcReciterAudio(
  surah: SurahData,
  audioFile: QdcAudioFilePayload
): SurahData {
  const audioUrl = audioFile.audio_url ? cleanAudioUrl(audioFile.audio_url) : surah.audioUrl;

  const verseMap = new Map<
    number,
    { from: number; to: number; wordMap: Map<number, [number, number]> }
  >();

  for (const vt of audioFile.verse_timings ?? []) {
    const parts = vt.verse_key.split(':');
    const ayahNum = Number(parts[1] ?? parts[0]);
    if (!Number.isFinite(ayahNum) || ayahNum <= 0) continue;

    const wordMap = new Map<number, [number, number]>();
    for (const seg of vt.segments ?? []) {
      if (!Array.isArray(seg) || seg.length < 3) continue;
      const wordIdx = Math.round(Number(seg[0]));
      const startMs = Math.round(Number(seg.length >= 4 ? seg[2] : seg[1]));
      const endMs = Math.round(Number(seg.length >= 4 ? seg[3] : seg[2]));
      if (
        Number.isFinite(wordIdx) &&
        wordIdx > 0 &&
        Number.isFinite(startMs) &&
        Number.isFinite(endMs)
      ) {
        const existing = wordMap.get(wordIdx);
        if (existing) {
          wordMap.set(wordIdx, [
            Math.min(existing[0], startMs),
            Math.max(existing[1], endMs),
          ]);
        } else {
          wordMap.set(wordIdx, [startMs, Math.max(startMs, endMs)]);
        }
      }
    }

    verseMap.set(ayahNum, {
      from: Math.round(Number(vt.timestamp_from) || 0),
      to: Math.round(Number(vt.timestamp_to) || 0),
      wordMap,
    });
  }

  const nextAyahs: AyahData[] = surah.ayahs.map((ayah) => {
    const timing = verseMap.get(ayah.n);
    if (!timing) return ayah;

    const { from, to, wordMap } = timing;
    const hasAllWords = ayah.w.every((w) => wordMap.has(w.i));

    let nextWords: WordData[];
    if (hasAllWords) {
      nextWords = ayah.w.map((w) => {
        const pair = wordMap.get(w.i)!;
        return { ...w, a0: pair[0], a1: pair[1] };
      });
    } else {
      const units = ayah.w.map((w) => computePhoneticUnits(w));
      const totalUnits = units.reduce((sum, u) => sum + u, 0) || 1;
      const dur = Math.max(0, to - from);
      let acc = 0;

      nextWords = ayah.w.map((w, idx) => {
        const pair = wordMap.get(w.i);
        const unit = units[idx];
        const fallbackStart = from + Math.round((dur * acc) / totalUnits);
        acc += unit;
        const fallbackEnd =
          idx === ayah.w.length - 1
            ? to
            : from + Math.round((dur * acc) / totalUnits);

        if (pair) {
          return { ...w, a0: pair[0], a1: pair[1] };
        }
        return {
          ...w,
          a0: fallbackStart,
          a1: Math.max(fallbackStart, fallbackEnd),
        };
      });
    }

    const firstStart = nextWords[0]?.a0 ?? from;
    const lastEnd = nextWords[nextWords.length - 1]?.a1 ?? to;
    const ayahStart = firstStart >= 0 && from >= 0 ? Math.max(from, firstStart) : from;
    const ayahEnd = Math.max(to, lastEnd);

    return {
      ...ayah,
      a0: ayahStart,
      a1: ayahEnd,
      w: nextWords,
    };
  });

  return {
    ...surah,
    audioUrl,
    ayahs: nextAyahs,
  };
}

export function useReciterAudioData({
  surah,
  reciterId,
}: {
  surah: SurahData | null;
  reciterId: ReciterId;
}) {
  const [resolvedSurah, setResolvedSurah] = useState<SurahData | null>(surah);
  const [isLoadingReciter, setIsLoadingReciter] = useState(false);
  const [reciterError, setReciterError] = useState<string | null>(null);
  const [timingSource, setTimingSource] = useState<ReciterTimingSource>('bundled');

  useEffect(() => {
    if (!surah) {
      setResolvedSurah(null);
      setIsLoadingReciter(false);
      setReciterError(null);
      setTimingSource('bundled');
      return;
    }

    const reciter = getReciterById(reciterId);
    if (reciter.bundled) {
      setResolvedSurah(surah);
      setIsLoadingReciter(false);
      setReciterError(null);
      setTimingSource('bundled');
      return;
    }

    const cacheKey = `${reciter.id}:${surah.id}`;
    const cached = reciterSurahCache.get(cacheKey);
    if (cached) {
      setResolvedSurah(cached);
      setIsLoadingReciter(false);
      setReciterError(null);
      setTimingSource('qf-content-api');
      return;
    }

    const controller = new AbortController();
    setIsLoadingReciter(true);
    setReciterError(null);
    // Keep current surah visible while loading to prevent layout flicker
    setResolvedSurah(surah);

    (async () => {
      try {
        const qfAudioFile = await fetchAuthenticatedReciterAudio(
          reciter.qdcId,
          surah.id,
          controller.signal
        );
        if (controller.signal.aborted) return;

        if (qfAudioFile && qfAudioFile.audio_url) {
          const merged = mergeQdcReciterAudio(surah, qfAudioFile);
          reciterSurahCache.set(cacheKey, merged);
          setResolvedSurah(merged);
          setIsLoadingReciter(false);
          setReciterError(null);
          setTimingSource('qf-content-api');
          return;
        }

        const res = await fetch(
          `https://api.qurancdn.com/api/qdc/audio/reciters/${reciter.qdcId}/audio_files?chapter=${surah.id}&segments=true`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as QdcAudioResponse;
        if (controller.signal.aborted) return;

        const audioFile = payload.audio_files?.[0];
        if (!audioFile || !audioFile.audio_url) {
          throw new Error('Missing reciter audio file');
        }
        const merged = mergeQdcReciterAudio(surah, audioFile);
        reciterSurahCache.set(cacheKey, merged);
        setResolvedSurah(merged);
        setIsLoadingReciter(false);
        setReciterError(null);
        setTimingSource('reciter-api');
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setResolvedSurah(surah);
        setIsLoadingReciter(false);
        setTimingSource('fallback');
        setReciterError(
          `${reciter.shortName} audio unavailable offline — using default Qari audio while glide pacing stays aligned to ${reciter.shortName}.`
        );
      }
    })();

    return () => {
      controller.abort();
    };
  }, [surah, reciterId]);

  return {
    resolvedSurah,
    isLoadingReciter,
    reciterError,
    timingSource,
  };
}
