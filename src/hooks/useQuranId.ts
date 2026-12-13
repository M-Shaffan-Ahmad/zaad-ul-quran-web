import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProgressState } from '../types/quran';
import {
  fetchQfStatus,
  type QfAuthConfig,
  type QfSession,
} from '../utils/quranFoundationApi';

const SESSION_STORAGE_KEY = 'zuq_quran_id_session_v1';
const PKCE_STATE_KEY = 'zuq_qf_pkce_state_v1';

interface PkcePendingState {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  returnPath: string;
}

export type QfSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function generateRandomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function createCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

function loadStoredSession(): QfSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QfSession>;
    if (!parsed.accessToken) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? null,
      expiresAt: Number(parsed.expiresAt) || 0,
      idToken: parsed.idToken ?? null,
      user: parsed.user ?? null,
    };
  } catch {
    return null;
  }
}

function saveStoredSession(session: QfSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function extractBookmarkKeys(payload: unknown): string[] {
  const items = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { data?: unknown[] })?.data)
      ? (payload as { data: unknown[] }).data
      : Array.isArray((payload as { bookmarks?: unknown[] })?.bookmarks)
        ? (payload as { bookmarks: unknown[] }).bookmarks
        : [];

  const keys: string[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const key = Number(rec.key);
    const verseNumber = Number(rec.verseNumber ?? rec.verse_number);
    const type = String(rec.type ?? 'ayah').toLowerCase();
    if (type === 'ayah' && Number.isInteger(key) && Number.isInteger(verseNumber)) {
      keys.push(`${key}:${verseNumber}`);
    } else if (typeof rec.verseKey === 'string' && /^\d{1,3}:\d{1,3}$/.test(rec.verseKey)) {
      keys.push(rec.verseKey);
    }
  }
  return keys;
}

function extractStreakDays(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const rec = payload as Record<string, unknown>;
  const data = (rec.data && typeof rec.data === 'object' ? rec.data : rec) as Record<
    string,
    unknown
  >;
  const candidate =
    data.currentStreak ?? data.current_streak ?? data.streak ?? data.days ?? data.count;
  const n = Number(candidate);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function useQuranId({
  onMergeRemoteBookmarks,
}: {
  onMergeRemoteBookmarks?: (keys: string[]) => void;
} = {}) {
  const [session, setSession] = useState<QfSession | null>(loadStoredSession);
  const [contentConfigured, setContentConfigured] = useState(false);
  const [quranIdConfigured, setQuranIdConfigured] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<QfSyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [remoteStreakDays, setRemoteStreakDays] = useState<number | null>(null);

  const sessionRef = useRef<QfSession | null>(session);
  sessionRef.current = session;
  const mergeBookmarksRef = useRef(onMergeRemoteBookmarks);
  mergeBookmarksRef.current = onMergeRemoteBookmarks;
  const readingSyncTimerRef = useRef<number | null>(null);

  const updateSession = useCallback((next: QfSession | null) => {
    sessionRef.current = next;
    setSession(next);
    saveStoredSession(next);
  }, []);

  // Load capability status & complete any returning Quran ID OAuth PKCE callback
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    void fetchQfStatus(controller.signal)
      .then((status) => {
        if (cancelled) return;
        setContentConfigured(Boolean(status.contentConfigured));
        setQuranIdConfigured(Boolean(status.quranIdConfigured));
      })
      .catch(() => {
        // Offline or static-only preview without proxy
      });

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const oauthError = params.get('error');
      const code = params.get('code');
      const state = params.get('state');
      const rawPending = sessionStorage.getItem(PKCE_STATE_KEY);

      if (rawPending && (code || oauthError)) {
        sessionStorage.removeItem(PKCE_STATE_KEY);
        let pending: PkcePendingState | null = null;
        try {
          pending = JSON.parse(rawPending) as PkcePendingState;
        } catch {
          pending = null;
        }

        const restoreUrl = pending?.returnPath || '/';
        window.history.replaceState(null, '', restoreUrl);

        if (oauthError) {
          setAuthError(params.get('error_description') || `Quran ID sign-in cancelled (${oauthError}).`);
        } else if (code && pending && state === pending.state) {
          setIsAuthLoading(true);
          setAuthError(null);
          void fetch('/api/qf/auth/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              grant_type: 'authorization_code',
              code,
              code_verifier: pending.codeVerifier,
              redirect_uri: pending.redirectUri,
            }),
          })
            .then(async (res) => {
              const data = (await res.json().catch(() => null)) as
                | {
                    access_token?: string;
                    refresh_token?: string | null;
                    expires_in?: number;
                    id_token?: string | null;
                    user?: QfSession['user'];
                    message?: string;
                  }
                | null;
              if (!res.ok || !data?.access_token) {
                throw new Error(data?.message || 'Quran ID sign-in failed.');
              }
              if (cancelled) return;
              updateSession({
                accessToken: data.access_token,
                refreshToken: data.refresh_token ?? null,
                expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
                idToken: data.id_token ?? null,
                user: data.user ?? null,
              });
            })
            .catch((err: unknown) => {
              if (!cancelled) {
                setAuthError(err instanceof Error ? err.message : 'Quran ID sign-in failed.');
              }
            })
            .finally(() => {
              if (!cancelled) setIsAuthLoading(false);
            });
        } else if (code) {
          setAuthError('Quran ID security state mismatch. Please try signing in again.');
        }
      }
    }

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [updateSession]);

  const getValidAccessToken = useCallback(async (): Promise<string | null> => {
    const current = sessionRef.current;
    if (!current?.accessToken) return null;

    if (current.expiresAt > Date.now() + 60_000) {
      return current.accessToken;
    }

    if (!current.refreshToken) {
      return current.accessToken;
    }

    try {
      const res = await fetch('/api/qf/auth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'refresh_token',
          refresh_token: current.refreshToken,
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        access_token?: string;
        refresh_token?: string | null;
        expires_in?: number;
        id_token?: string | null;
        user?: QfSession['user'];
      };
      if (!data.access_token) return null;
      const nextSession: QfSession = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? current.refreshToken,
        expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
        idToken: data.id_token ?? current.idToken,
        user: data.user ?? current.user,
      };
      updateSession(nextSession);
      return nextSession.accessToken;
    } catch {
      return null;
    }
  }, [updateSession]);

  const signInWithQuranId = useCallback(async () => {
    if (typeof window === 'undefined') return;
    setIsAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/qf/auth/config');
      const cfg = (await res.json().catch(() => null)) as QfAuthConfig | null;
      if (!res.ok || !cfg?.configured || !cfg.clientId || !cfg.authUrl) {
        throw new Error(
          'Quran ID requires QF_CLIENT_ID (and approved Quran ID OAuth redirect URI) on the server.'
        );
      }

      if (!window.crypto?.subtle) {
        throw new Error('PKCE requires a secure HTTPS or localhost origin.');
      }

      const state = generateRandomBase64Url(16);
      const codeVerifier = generateRandomBase64Url(32);
      const codeChallenge = await createCodeChallenge(codeVerifier);
      const redirectUri = cfg.redirectUri || `${window.location.origin}/auth/qf/callback`;

      const pending: PkcePendingState = {
        state,
        codeVerifier,
        redirectUri,
        returnPath: window.location.pathname || '/',
      };
      sessionStorage.setItem(PKCE_STATE_KEY, JSON.stringify(pending));

      const url = new URL(cfg.authUrl);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', cfg.clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('scope', cfg.scopes);
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
      url.searchParams.set('nonce', generateRandomBase64Url(16));

      window.location.assign(url.toString());
    } catch (err) {
      setIsAuthLoading(false);
      setAuthError(err instanceof Error ? err.message : 'Unable to start Quran ID sign-in.');
    }
  }, []);

  const signOutQuranId = useCallback(() => {
    updateSession(null);
    setRemoteStreakDays(null);
    setLastSyncedAt(null);
    setSyncStatus('idle');
    setAuthError(null);
  }, [updateSession]);

  const syncBookmarkToQf = useCallback(
    async (surahId: number, ayahNumber: number, bookmarked: boolean) => {
      const token = await getValidAccessToken();
      if (!token) return;
      try {
        await fetch('/api/qf/user/bookmarks', {
          method: bookmarked ? 'POST' : 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            type: 'ayah',
            key: surahId,
            verseNumber: ayahNumber,
            mushaf: 1,
          }),
        });
      } catch {
        // Best-effort sync; local progress remains authoritative
      }
    },
    [getValidAccessToken]
  );

  const syncReadingSessionToQf = useCallback(
    (surahId: number, ayahNumber: number) => {
      if (!sessionRef.current?.accessToken) return;
      if (readingSyncTimerRef.current !== null) {
        window.clearTimeout(readingSyncTimerRef.current);
      }
      readingSyncTimerRef.current = window.setTimeout(() => {
        readingSyncTimerRef.current = null;
        void getValidAccessToken().then((token) => {
          if (!token) return;
          return fetch('/api/qf/user/reading-sessions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              chapterNumber: surahId,
              verseNumber: ayahNumber,
            }),
          }).catch(() => undefined);
        });
      }, 1500);
    },
    [getValidAccessToken]
  );

  const syncActivityDayToQf = useCallback(
    async (surahId: number, ayahNumber: number) => {
      const token = await getValidAccessToken();
      if (!token) return;
      try {
        await fetch('/api/qf/user/activity-days', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            type: 'QURAN',
            ranges: [`${surahId}:${ayahNumber}-${surahId}:${ayahNumber}`],
            seconds: 60,
          }),
        });
      } catch {
        // Best-effort sync
      }
    },
    [getValidAccessToken]
  );

  const syncNow = useCallback(
    async (progress: ProgressState) => {
      const token = await getValidAccessToken();
      if (!token) return;

      setSyncStatus('syncing');
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [bookmarksRes, streaksRes] = await Promise.all([
          fetch('/api/qf/user/bookmarks', { headers }),
          fetch('/api/qf/user/streaks', { headers }),
        ]);

        if (bookmarksRes.ok) {
          const payload = await bookmarksRes.json().catch(() => null);
          const keys = extractBookmarkKeys(payload);
          if (keys.length > 0) {
            mergeBookmarksRef.current?.(keys);
          }
        }

        if (streaksRes.ok) {
          const payload = await streaksRes.json().catch(() => null);
          const streak = extractStreakDays(payload);
          if (streak !== null) {
            setRemoteStreakDays(streak);
          }
        }

        if (progress.lastRead) {
          await fetch('/api/qf/user/reading-sessions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              chapterNumber: progress.lastRead.surahId,
              verseNumber: progress.lastRead.ayahNumber,
            }),
          }).catch(() => undefined);
        }

        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
      } catch {
        setSyncStatus('error');
      }
    },
    [getValidAccessToken]
  );

  return {
    session,
    isSignedIn: Boolean(session?.accessToken),
    isAuthLoading,
    authError,
    contentConfigured,
    quranIdConfigured,
    syncStatus,
    lastSyncedAt,
    remoteStreakDays,
    signInWithQuranId,
    signOutQuranId,
    syncNow,
    syncBookmarkToQf,
    syncReadingSessionToQf,
    syncActivityDayToQf,
  };
}
