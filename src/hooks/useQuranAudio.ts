import { useCallback, useEffect, useRef, useState } from 'react';
import type { AyahData } from '../types/quran';

interface AudioPlaybackTarget {
  mode: 'word' | 'ayah';
  key: string;
  surahId: number;
  ayahNumber: number;
  startMs: number;
  endMs: number;
  ayah?: AyahData;
}

export interface AudioFrameSnapshot {
  active: boolean;
  mode: 'word' | 'ayah' | null;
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
  const lastWordKeyRef = useRef<string | null>(null);
  const frameRef = useRef<AudioFrameSnapshot>(IDLE_AUDIO_FRAME);
  const frameSubscribersRef = useRef<Set<(frame: AudioFrameSnapshot) => void>>(new Set());

  const [playingKey, setPlayingKey] = useState<string | null>(null);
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
    setPlayingKey(null);
    syncActiveWordKey(null);
    setIsLoading(false);
    emitAudioFrame(IDLE_AUDIO_FRAME);
  }, [cancelLoop, emitAudioFrame, syncActiveWordKey]);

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

      if (targetRef.current?.key === target.key && playingKey === target.key) {
        stop();
        return;
      }

      cancelLoop();
      setAudioError(null);
      setIsLoading(true);
      targetRef.current = target;
      setPlayingKey(target.key);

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
            setPlayingKey(null);
            syncActiveWordKey(null);
            emitAudioFrame(IDLE_AUDIO_FRAME);
            return;
          }

          let nextWordKey: string | null = null;
          let wordStartMs = currentTarget.startMs;
          let wordEndMs = currentTarget.endMs;

          if (currentTarget.mode === 'ayah' && currentTarget.ayah) {
            const words = currentTarget.ayah.w;
            let matchedWord = words.find((w) => nowMs >= w.a0 && nowMs <= w.a1 + 40);
            if (
              !matchedWord &&
              words.length > 0 &&
              nowMs >= words[0].a0 &&
              nowMs <= currentTarget.endMs
            ) {
              for (let i = words.length - 1; i >= 0; i -= 1) {
                if (words[i].a0 <= nowMs) {
                  matchedWord = words[i];
                  break;
                }
              }
            }

            if (matchedWord) {
              nextWordKey = `${currentTarget.surahId}:${currentTarget.ayahNumber}:${matchedWord.i}`;
              wordStartMs = matchedWord.a0;
              wordEndMs = matchedWord.a1;
            }
          } else {
            nextWordKey = currentTarget.key;
          }

          syncActiveWordKey(nextWordKey);
          emitAudioFrame({
            active: true,
            mode: currentTarget.mode,
            key: currentTarget.key,
            surahId: currentTarget.surahId,
            ayahNumber: currentTarget.ayahNumber,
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
        setPlayingKey(null);
        syncActiveWordKey(null);
        targetRef.current = null;
        emitAudioFrame(IDLE_AUDIO_FRAME);
        setAudioError('Qari audio play nahi ho saka. Internet connection check karein.');
      }
    },
    [cancelLoop, playingKey, stop]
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

  return {
    playingKey,
    activeWordKey,
    isLoading,
    audioError,
    playWord,
    playAyah,
    stop,
    subscribeAudioFrame,
  };
}
