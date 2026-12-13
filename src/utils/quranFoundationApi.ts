import type { QdcAudioFilePayload } from '../hooks/useReciterAudioData';

export interface QfStatusResponse {
  contentConfigured: boolean;
  quranIdConfigured: boolean;
  env: 'production' | 'prelive';
  scopes: string;
}

export interface IbnKathirTafsirData {
  source: 'quran-foundation';
  resourceId: number;
  resourceName: string;
  verseKey: string;
  text: string;
}

export interface SurahChapterInfoData {
  source: 'quran-foundation';
  chapterId: number;
  shortText: string;
  text: string;
  sourceName: string;
}

export interface QfAuthConfig {
  configured: boolean;
  authUrl: string;
  clientId: string;
  scopes: string;
  redirectUri: string;
  env: 'production' | 'prelive';
}

export interface QfUserProfile {
  sub: string;
  name?: string;
  email?: string;
}

export interface QfSession {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  idToken: string | null;
  user: QfUserProfile | null;
}

export class QfApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'QF_ERROR', status = 500) {
    super(message);
    this.name = 'QfApiError';
    this.code = code;
    this.status = status;
  }
}

const tafsirCache = new Map<string, IbnKathirTafsirData>();
const chapterInfoCache = new Map<number, SurahChapterInfoData>();

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const payload = (await res.json().catch(() => null)) as
    | (T & { error?: string; message?: string })
    | null;
  if (!res.ok) {
    throw new QfApiError(
      payload?.message || `Request failed (${res.status})`,
      payload?.error || 'QF_HTTP_ERROR',
      res.status
    );
  }
  if (!payload) {
    throw new QfApiError('Empty response from Quran Foundation proxy', 'QF_EMPTY', res.status);
  }
  return payload;
}

export async function fetchQfStatus(signal?: AbortSignal): Promise<QfStatusResponse> {
  const res = await fetch('/api/qf/status', { signal });
  return parseJsonOrThrow<QfStatusResponse>(res);
}

export async function fetchIbnKathirTafsir(
  surahId: number,
  ayahNumber: number,
  signal?: AbortSignal
): Promise<IbnKathirTafsirData> {
  const verseKey = `${surahId}:${ayahNumber}`;
  const cached = tafsirCache.get(verseKey);
  if (cached) return cached;

  const res = await fetch(`/api/qf/tafsir?ayah=${encodeURIComponent(verseKey)}`, { signal });
  const data = await parseJsonOrThrow<IbnKathirTafsirData>(res);
  tafsirCache.set(verseKey, data);
  return data;
}

export async function fetchChapterInfo(
  chapterId: number,
  signal?: AbortSignal
): Promise<SurahChapterInfoData> {
  const cached = chapterInfoCache.get(chapterId);
  if (cached) return cached;

  const res = await fetch(`/api/qf/chapter-info?chapter=${chapterId}&language=en`, { signal });
  const data = await parseJsonOrThrow<SurahChapterInfoData>(res);
  chapterInfoCache.set(chapterId, data);
  return data;
}

export async function fetchAuthenticatedReciterAudio(
  reciterQdcId: number,
  chapterId: number,
  signal?: AbortSignal
): Promise<QdcAudioFilePayload | null> {
  const res = await fetch(
    `/api/qf/reciter-audio?reciterId=${reciterQdcId}&chapter=${chapterId}`,
    { signal }
  );
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as
    | { audio_files?: QdcAudioFilePayload[] }
    | null;
  const file = data?.audio_files?.[0];
  return file?.audio_url ? file : null;
}

const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'H1',
  'H2',
  'H3',
  'H4',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'SPAN',
  'DIV',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'SUP',
  'SUB',
]);

const STRIP_ENTIRELY_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT']);

/**
 * Sanitizes HTML returned by Quran Foundation Content API (Tafsir / Surah Info)
 * so only safe structural prose elements and safe attributes remain.
 */
export function sanitizeQfHtml(rawHtml: string): string {
  const trimmed = rawHtml.trim();
  if (!trimmed) return '';
  if (typeof DOMParser === 'undefined') {
    return trimmed.replace(/<[^>]*>/g, '');
  }

  const doc = new DOMParser().parseFromString(trimmed, 'text/html');

  const cleanNode = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;
      const tag = el.tagName.toUpperCase();

      if (STRIP_ENTIRELY_TAGS.has(tag)) {
        el.remove();
        continue;
      }

      if (!ALLOWED_TAGS.has(tag)) {
        // Replace disallowed tag with its cleaned children
        cleanNode(el);
        const frag = doc.createDocumentFragment();
        while (el.firstChild) {
          frag.appendChild(el.firstChild);
        }
        el.replaceWith(frag);
        continue;
      }

      // Strip all inline event handlers and unsafe attributes; keep lang/dir only
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name !== 'dir' && name !== 'lang') {
          el.removeAttribute(attr.name);
        }
      }

      cleanNode(el);
    }
  };

  cleanNode(doc.body);
  return doc.body.innerHTML;
}
