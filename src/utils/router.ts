import type { SurahMeta } from '../types/quran';

export type AppRoute =
  | { kind: 'home' }
  | {
      kind: 'surah';
      surahId: number;
      mode: 'read' | 'tajweed';
      portionNumber?: number;
      ayahNumber?: number;
    };

export function toSurahSlug(surah: Pick<SurahMeta, 'id' | 'nameSimple'>): string {
  const cleanName = surah.nameSimple
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return cleanName ? `${surah.id}-${cleanName}` : String(surah.id);
}

export function parsePathname(pathname: string): AppRoute {
  const trimmed = pathname.replace(/\/+$/, '') || '/';
  if (trimmed === '/') return { kind: 'home' };

  const segments = trimmed.split('/').filter(Boolean);
  if (segments[0] !== 'surah' || segments.length < 2 || segments.length > 4) {
    return { kind: 'home' };
  }

  const surahMatch = /^(\d+)(?:-[a-z0-9-]+)?$/i.exec(segments[1]);
  if (!surahMatch) return { kind: 'home' };
  const surahId = Number(surahMatch[1]);
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) {
    return { kind: 'home' };
  }

  let mode: 'read' | 'tajweed' = 'read';
  let portionNumber: number | undefined;
  let ayahNumber: number | undefined;

  let cursor = 2;
  if (cursor < segments.length) {
    const seg = segments[cursor];
    const partMatch = /^part-(\d+)$/i.exec(seg);
    const ayahMatch = /^ayah-(\d+)$/i.exec(seg);

    if (partMatch) {
      const part = Number(partMatch[1]);
      if (!Number.isInteger(part) || part < 1) return { kind: 'home' };
      portionNumber = part;
      cursor += 1;
    } else if (ayahMatch) {
      const ayah = Number(ayahMatch[1]);
      if (!Number.isInteger(ayah) || ayah < 1) return { kind: 'home' };
      ayahNumber = ayah;
      cursor += 1;
    } else if (seg.toLowerCase() === 'glide') {
      mode = 'tajweed';
      cursor += 1;
    } else {
      return { kind: 'home' };
    }
  }

  if (cursor < segments.length) {
    if (segments[cursor].toLowerCase() === 'glide' && mode === 'read') {
      mode = 'tajweed';
      cursor += 1;
    } else {
      return { kind: 'home' };
    }
  }

  if (cursor !== segments.length) {
    return { kind: 'home' };
  }

  return {
    kind: 'surah',
    surahId,
    mode,
    portionNumber,
    ayahNumber,
  };
}

export function buildRoutePath(
  route: AppRoute,
  surah?: Pick<SurahMeta, 'id' | 'nameSimple'> | null
): string {
  if (route.kind === 'home') return '/';

  const surahSegment = surah
    ? toSurahSlug(surah)
    : String(route.surahId);

  const parts = ['/surah', surahSegment];
  if (route.ayahNumber && route.ayahNumber > 0) {
    parts.push(`ayah-${route.ayahNumber}`);
  } else if (route.portionNumber && route.portionNumber > 0) {
    parts.push(`part-${route.portionNumber}`);
  }

  if (route.mode === 'tajweed') {
    parts.push('glide');
  }

  return parts.join('/');
}

export function buildAbsoluteUrl(
  route: AppRoute,
  surah?: Pick<SurahMeta, 'id' | 'nameSimple'> | null
): string {
  const path = buildRoutePath(route, surah);
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function pushRoute(path: string): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === path) return;
  window.history.pushState(null, '', path);
}

export function replaceRoute(path: string): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === path) return;
  window.history.replaceState(null, '', path);
}

export function updateDocumentMeta(opts: {
  title: string;
  description: string;
  url: string;
}): void {
  if (typeof document === 'undefined') return;
  document.title = opts.title;

  const setMeta = (selector: string, content: string) => {
    const el = document.querySelector<HTMLMetaElement>(selector);
    if (el) el.content = content;
  };

  setMeta('meta[name="description"]', opts.description);
  setMeta('meta[property="og:title"]', opts.title);
  setMeta('meta[property="og:description"]', opts.description);
  setMeta('meta[property="og:url"]', opts.url);

  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) {
    canonical.href = opts.url;
  }
}
