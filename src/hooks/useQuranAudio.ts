import { useCallback, useEffect, useRef, useState } from 'react';
import type { AyahData } from '../types/quran';

interface AudioPlaybackTarget {
  mode: 'word' | 'ayah' | 'portion';
  key: string;
  surahId: number;
  ayahNumber: number;
  startMs: number;
  endMs: number;
  ayah?: AyahData;
  ayahs?: AyahData[];
}

export interface AudioFrameSnapshot {
  active: boolean;
  mode: 'word' | 'ayah' | 'portion' | null;
  key: string | null;
  surahId: number | null;
  ayahNumber: number | null;
  wordKey: string | null;
  wordStartMs: number;
  wordEndMs: number;
  nowMs: number;
  playbackRate: number;
}

const IDLE_AUDIO_FRAME: AudioFrameSnapshot = {
  active: false,
  mode: null,
  key: null,
  surahId: null,
  ayahNumber: null,
  wordKey: null,
  wordStartMs: 0,
  wordEndMs: 0,
  nowMs: 0,
  playbackRate: 1,
};

function clampPlaybackRate(rate: number): number {
  return Math.min(1.5, Math.max(0.55, Number.isFinite(rate) ? rate : 1));
}

function applyPlaybackRate(audio: HTMLAudioElement, rate: number) {
  audio.playbackRate = rate;
  const audioWithPitch = audio as HTMLAudioElement & { preservesPitch?: boolean };
  if ('preservesPitch' in audioWithPitch) {
    audioWithPitch.preservesPitch = true;
  }
}

export function useQuranAudio(playbackRate = 1.0) {
  const rate = clampPlaybackRate(playbackRate);
  const rateRef = useRef(rate);
  rateRef.current = rate;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const targetRef = useRef<AudioPlaybackTarget | null>(null);
  const loadedUrlRef = useRef<string>('');
  const lastPlayingKeyRef = useRef<string | null>(null);
  const lastWordKeyRef = useRef<string | null>(null);
  const frameRef = useRef<AudioFrameSnapshot>(IDLE_AUDIO_FRAME);
  const frameSubscribersRef = useRef<Set<(frame: AudioFrameSnapshot) => void>>(new Set());

  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [isPlayingPortion, setIsPlayingPortion] = useState(false);
  const [activeWordKey, setActiveWordKey] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const emitAudioFrame = useCallback((frame: AudioFrameSnapshot) => {
    frameRef.current = frame;
    frameSubscribersRef.current.forEach((cb) => cb(frame));
  }, []);

  const subscribeAudioFrame = useCallback((cb: (frame: AudioFrameSnapshot) => void) => {
    frameSubscribersRef.current.add(cb);
    cb(frameRef.current);
    return () => {
      frameSubscribersRef.current.delete(cb);
    };
  }, []);

  const syncPlayingKey = useCallback((nextKey: string | null) => {
    if (lastPlayingKeyRef.current !== nextKey) {
      lastPlayingKeyRef.current = nextKey;
      setPlayingKey(nextKey);
    }
  }, []);

  const syncActiveWordKey = useCallback((nextKey: string | null) => {
    if (lastWordKeyRef.current !== nextKey) {
      lastWordKeyRef.current = nextKey;
      setActiveWordKey(nextKey);
    }
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      applyPlaybackRate(audioRef.current, rate);
    }
  }, [rate]);

  const cancelLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    cancelLoop();
    targetRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlayingPortion(false);
    syncPlayingKey(null);
    syncActiveWordKey(null);
    setIsLoading(false);
    emitAudioFrame(IDLE_AUDIO_FRAME);
  }, [cancelLoop, emitAudioFrame, syncActiveWordKey, syncPlayingKey]);

  useEffect(() => {
    return () => {
      cancelLoop();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, [cancelLoop]);

  const startPlayback = useCallback(
    async (audioUrl: string, target: AudioPlaybackTarget) => {
      if (!audioUrl) {
        setAudioError('Audio URL available nahi hai.');
        return;
      }

      if (targetRef.current?.key === target.key && lastPlayingKeyRef.current !== null) {
        stop();
        return;
      }

      cancelLoop();
      setAudioError(null);
      setIsLoading(true);
      targetRef.current = target;
      setIsPlayingPortion(target.mode === 'portion');
      syncPlayingKey(
        target.mode === 'portion' && target.ayahs?.[0]
          ? `ayah:${target.surahId}:${target.ayahs[0].n}`
          : target.key
      );

      if (!audioRef.current) {
        audioRef.current = new Audio();
        audioRef.current.preload = 'auto';
      }
      const audio = audioRef.current;

      try {
        if (loadedUrlRef.current !== audioUrl) {
          loadedUrlRef.current = audioUrl;
          audio.src = audioUrl;
          await new Promise<void>((resolve, reject) => {
            if (audio.readyState >= 1) {
              resolve();
              return;
            }
            const onReady = () => {
              cleanup();
              resolve();
            };
            const onErr = () => {
              cleanup();
              reject(new Error('Audio load failed'));
            };
            const cleanup = () => {
              audio.removeEventListener('loadedmetadata', onReady);
              audio.removeEventListener('error', onErr);
            };
            audio.addEventListener('loadedmetadata', onReady);
            audio.addEventListener('error', onErr);
            audio.load();
          });
        }

        // Guard against rapid user clicks changing target while loading
        if (targetRef.current?.key !== target.key) return;

        const padMs = target.mode === 'word' ? 75 : 120;
        applyPlaybackRate(audio, rateRef.current);
        audio.currentTime = Math.max(0, target.startMs / 1000);
        await audio.play();
        setIsLoading(false);

        const tick = () => {
          const currentTarget = targetRef.current;
          if (!currentTarget || currentTarget.key !== target.key || audio.paused) {
            return;
          }

          const nowMs = audio.currentTime * 1000;
          if (nowMs >= currentTarget.endMs + padMs || audio.ended) {
            audio.pause();
            targetRef.current = null;
            setIsPlayingPortion(false);
            syncPlayingKey(null);
            syncActiveWordKey(null);
            emitAudioFrame(IDLE_AUDIO_FRAME);
            return;
          }

          let activeAyahNumber = currentTarget.ayahNumber;
          let nextWordKey: string | null = null;
          let wordStartMs = currentTarget.startMs;
          let wordEndMs = currentTarget.endMs;

          const matchWordInAyah = (ayah: AyahData) => {
            const words = ayah.w;
            let matchedWord = words.find((w) => nowMs >= w.a0 && nowMs <= w.a1 + 40);
            if (
              !matchedWord &&
              words.length > 0 &&
              nowMs >= words[0].a0 &&
              nowMs <= ayah.a1 + 40
            ) {
              for (let i = words.length - 1; i >= 0; i -= 1) {
                if (words[i].a0 <= nowMs) {
                  matchedWord = words[i];
                  break;
                }
              }
            }

            if (matchedWord) {
              nextWordKey = `${currentTarget.surahId}:${ayah.n}:${matchedWord.i}`;
              wordStartMs = matchedWord.a0;
              wordEndMs = matchedWord.a1;
            }
          };

          if (
            currentTarget.mode === 'portion' &&
            currentTarget.ayahs &&
            currentTarget.ayahs.length > 0
          ) {
            const list = currentTarget.ayahs;
            let activeAyah = list.find(
              (a) => nowMs >= a.a0 - 150 && nowMs <= a.a1 + 60
            );
            if (!activeAyah) {
              activeAyah = list[0];
              for (let i = list.length - 1; i >= 0; i -= 1) {
                if (list[i].a0 <= nowMs) {
                  activeAyah = list[i];
                  break;
                }
              }
            }
            activeAyahNumber = activeAyah.n;
            syncPlayingKey(`ayah:${currentTarget.surahId}:${activeAyah.n}`);
            if (nowMs >= activeAyah.a0 - 40 && nowMs <= activeAyah.a1 + 40) {
              matchWordInAyah(activeAyah);
            }
          } else if (currentTarget.mode === 'ayah' && currentTarget.ayah) {
            matchWordInAyah(currentTarget.ayah);
          } else {
            nextWordKey = currentTarget.key;
          }

          syncActiveWordKey(nextWordKey);
          emitAudioFrame({
            active: true,
            mode: currentTarget.mode,
            key: currentTarget.key,
            surahId: currentTarget.surahId,
            ayahNumber: activeAyahNumber,
            wordKey: nextWordKey,
            wordStartMs,
            wordEndMs,
            nowMs,
            playbackRate: rateRef.current,
          });

          rafRef.current = requestAnimationFrame(tick);
        };

        tick();
      } catch {
        loadedUrlRef.current = '';
        setIsLoading(false);
        setIsPlayingPortion(false);
        syncPlayingKey(null);
        syncActiveWordKey(null);
        targetRef.current = null;
        emitAudioFrame(IDLE_AUDIO_FRAME);
        setAudioError('Qari audio play nahi ho saka. Internet connection check karein.');
      }
    },
    [cancelLoop, emitAudioFrame, stop, syncActiveWordKey, syncPlayingKey]
  );

  const playWord = useCallback(
    (audioUrl: string, startMs: number, endMs: number, wordKey: string) => {
      const [s, a] = wordKey.split(':').map(Number);
      void startPlayback(audioUrl, {
        mode: 'word',
        key: wordKey,
        surahId: s || 0,
        ayahNumber: a || 0,
        startMs,
        endMs: Math.max(startMs + 250, endMs),
      });
    },
    [startPlayback]
  );

  const playAyah = useCallback(
    (audioUrl: string, surahId: number, ayah: AyahData) => {
      const endMs =
        ayah.a1 > ayah.a0
          ? ayah.a1
          : ayah.w[ayah.w.length - 1]?.a1 ?? ayah.a0 + 3000;
      void startPlayback(audioUrl, {
        mode: 'ayah',
        key: `ayah:${surahId}:${ayah.n}`,
        surahId,
        ayahNumber: ayah.n,
        startMs: ayah.a0,
        endMs,
        ayah,
      });
    },
    [startPlayback]
  );

  const playPortion = useCallback(
    (audioUrl: string, surahId: number, ayahs: AyahData[], startIndex = 0) => {
      const queue = ayahs.slice(Math.max(0, startIndex));
      if (queue.length === 0) return;
      const firstAyah = queue[0];
      const lastAyah = queue[queue.length - 1];
      const endMs =
        lastAyah.a1 > lastAyah.a0
          ? lastAyah.a1
          : lastAyah.w[lastAyah.w.length - 1]?.a1 ?? lastAyah.a0 + 3000;
      void startPlayback(audioUrl, {
        mode: 'portion',
        key: `portion:${surahId}:${firstAyah.n}-${lastAyah.n}`,
        surahId,
        ayahNumber: firstAyah.n,
        startMs: firstAyah.a0,
        endMs,
        ayahs: queue,
      });
    },
    [startPlayback]
  );

  return {
    playingKey,
    isPlayingPortion,
    activeWordKey,
    isLoading,
    audioError,
    playWord,
    playAyah,
    playPortion,
    stop,
    subscribeAudioFrame,
  };
}
