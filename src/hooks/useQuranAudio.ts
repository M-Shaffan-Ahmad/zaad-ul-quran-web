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

export function useQuranAudio() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const targetRef = useRef<AudioPlaybackTarget | null>(null);
  const loadedUrlRef = useRef<string>('');

  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [activeWordKey, setActiveWordKey] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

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
    setActiveWordKey(null);
    setIsLoading(false);
  }, [cancelLoop]);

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
        audio.currentTime = Math.max(0, target.startMs / 1000);
        await audio.play();
        setIsLoading(false);

        const tick = () => {
          const currentTarget = targetRef.current;
          if (!currentTarget || currentTarget.key !== target.key || audio.paused) {
            return;
          }

          const nowMs = audio.currentTime * 1000;
          if (currentTarget.mode === 'ayah' && currentTarget.ayah) {
            const word = currentTarget.ayah.w.find(
              (w) => nowMs >= w.a0 && nowMs <= w.a1 + 40
            );
            setActiveWordKey(
              word ? `${currentTarget.surahId}:${currentTarget.ayahNumber}:${word.i}` : null
            );
          } else {
            setActiveWordKey(currentTarget.key);
          }

          if (nowMs >= currentTarget.endMs + padMs || audio.ended) {
            audio.pause();
            targetRef.current = null;
            setPlayingKey(null);
            setActiveWordKey(null);
            return;
          }

          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      } catch {
        setIsLoading(false);
        setPlayingKey(null);
        setActiveWordKey(null);
        targetRef.current = null;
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
  };
}
