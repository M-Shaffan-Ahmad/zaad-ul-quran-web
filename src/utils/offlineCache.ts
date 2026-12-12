const DATA_CACHE = 'zuq-data-v1';
const SHELL_CACHE = 'zuq-shell-v1';

const FONT_URLS = [
  '/fonts/DigitalKhattIndoPak.otf',
  '/fonts/DigitalKhattQuranicV1.otf',
];

export interface OfflineCacheStatus {
  supported: boolean;
  fontsCached: boolean;
  cachedFeaturedCount: number;
  totalFeaturedCount: number;
}

export function registerServiceWorker(): void {
  const isProd = (import.meta as ImportMeta & { env?: { PROD?: boolean } }).env?.PROD;
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !isProd
  ) {
    return;
  }

  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore registration failures on unsupported origins
    });
  });
}

async function hasCachedUrl(url: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const dataCache = await caches.open(DATA_CACHE);
    if (await dataCache.match(url)) return true;
    const shellCache = await caches.open(SHELL_CACHE);
    if (await shellCache.match(url)) return true;
  } catch {
    return false;
  }
  return false;
}

export async function precacheFonts(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(DATA_CACHE);
    await Promise.allSettled(
      FONT_URLS.map(async (url) => {
        const existing = await hasCachedUrl(url);
        if (!existing) {
          await cache.add(url);
        }
      })
    );
  } catch {
    // ignore cache errors
  }
}

export async function getOfflineCacheStatus(
  featuredSurahIds: number[],
  dataVersion: string
): Promise<OfflineCacheStatus> {
  if (typeof caches === 'undefined') {
    return {
      supported: false,
      fontsCached: false,
      cachedFeaturedCount: 0,
      totalFeaturedCount: featuredSurahIds.length,
    };
  }

  const fontChecks = await Promise.all(FONT_URLS.map((url) => hasCachedUrl(url)));
  const fontsCached = fontChecks.every(Boolean);

  const surahChecks = await Promise.all(
    featuredSurahIds.map((id) => hasCachedUrl(`/data/surahs/${id}.json?${dataVersion}`))
  );
  const cachedFeaturedCount = surahChecks.filter(Boolean).length;

  return {
    supported: true,
    fontsCached,
    cachedFeaturedCount,
    totalFeaturedCount: featuredSurahIds.length,
  };
}

export async function downloadFeaturedPack(
  featuredSurahIds: number[],
  dataVersion: string,
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(DATA_CACHE);

  const urls = [
    ...FONT_URLS,
    `/data/surahs.json?${dataVersion}`,
    ...featuredSurahIds.map((id) => `/data/surahs/${id}.json?${dataVersion}`),
  ];

  const total = urls.length;
  let done = 0;
  onProgress?.(0, total);

  const batchSize = 4;
  for (let i = 0; i < urls.length; i += batchSize) {
    const batch = urls.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (url) => {
        try {
          const cached = await cache.match(url);
          if (!cached) {
            const res = await fetch(url);
            if (res.ok) {
              await cache.put(url, res);
            }
          }
        } catch {
          // Skip individual failures
        } finally {
          done += 1;
          onProgress?.(done, total);
        }
      })
    );
  }
}

export async function clearOfflineDataCache(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await caches.delete(DATA_CACHE);
    await precacheFonts();
  } catch {
    // ignore
  }
}
