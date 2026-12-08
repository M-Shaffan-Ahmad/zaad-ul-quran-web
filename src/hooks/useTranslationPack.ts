import { useCallback, useEffect, useState } from 'react';

type TranslationPack = Record<string, string>;

const packCache = new Map<string, TranslationPack>();
const inFlight = new Map<string, Promise<TranslationPack>>();

async function fetchPack(
  lang: 'en' | 'ur',
  surahId: number,
  dataVersion: string
): Promise<TranslationPack> {
  const key = `${lang}:${surahId}`;
  const cached = packCache.get(key);
  if (cached) return cached;

  const existingPromise = inFlight.get(key);
  if (existingPromise) return existingPromise;

  const promise = fetch(`/data/trans/${lang}/${surahId}.json?${dataVersion}`)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<TranslationPack>;
    })
    .then((data) => {
      packCache.set(key, data);
      inFlight.delete(key);
      return data;
    })
    .catch((err) => {
      inFlight.delete(key);
      throw err;
    });

  inFlight.set(key, promise);
  return promise;
}

interface UseTranslationPackOptions {
  surahId: number | null;
  needEnglish: boolean;
  needUrdu: boolean;
  dataVersion: string;
}

export function useTranslationPack({
  surahId,
  needEnglish,
  needUrdu,
  dataVersion,
}: UseTranslationPackOptions) {
  const [enMap, setEnMap] = useState<TranslationPack | null>(null);
  const [urMap, setUrMap] = useState<TranslationPack | null>(null);
  const [loadingEn, setLoadingEn] = useState(false);
  const [loadingUr, setLoadingUr] = useState(false);

  const loadEnglishForSurah = useCallback(
    async (targetSurahId: number) => {
      const cached = packCache.get(`en:${targetSurahId}`);
      if (cached) {
        if (surahId === targetSurahId) setEnMap(cached);
        return;
      }
      setLoadingEn(true);
      try {
        const data = await fetchPack('en', targetSurahId, dataVersion);
        if (surahId === targetSurahId) {
          setEnMap(data);
        }
      } catch {
        // Ignore transient network errors; UI falls back gracefully
      } finally {
        setLoadingEn(false);
      }
    },
    [dataVersion, surahId]
  );

  useEffect(() => {
    if (surahId === null) {
      setEnMap(null);
      setUrMap(null);
      return;
    }

    const cachedEn = packCache.get(`en:${surahId}`) ?? null;
    setEnMap(cachedEn);

    const cachedUr = packCache.get(`ur:${surahId}`) ?? null;
    setUrMap(cachedUr);
  }, [surahId]);

  useEffect(() => {
    if (surahId === null || !needEnglish) return;
    if (packCache.has(`en:${surahId}`)) {
      setEnMap(packCache.get(`en:${surahId}`) ?? null);
      return;
    }

    let cancelled = false;
    setLoadingEn(true);
    fetchPack('en', surahId, dataVersion)
      .then((data) => {
        if (!cancelled) setEnMap(data);
      })
      .catch(() => {
        // ignore
      })
      .finally(() => {
        if (!cancelled) setLoadingEn(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion, needEnglish, surahId]);

  useEffect(() => {
    if (surahId === null || !needUrdu) return;
    if (packCache.has(`ur:${surahId}`)) {
      setUrMap(packCache.get(`ur:${surahId}`) ?? null);
      return;
    }

    let cancelled = false;
    setLoadingUr(true);
    fetchPack('ur', surahId, dataVersion)
      .then((data) => {
        if (!cancelled) setUrMap(data);
      })
      .catch(() => {
        // ignore
      })
      .finally(() => {
        if (!cancelled) setLoadingUr(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion, needUrdu, surahId]);

  return {
    enMap,
    urMap,
    loadingEn,
    loadingUr,
    loadEnglishForSurah,
  };
}
