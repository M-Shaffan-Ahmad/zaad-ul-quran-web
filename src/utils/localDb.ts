import type { AnonProfile, ProgressState, SettingsState } from '../types/quran';

const DB_NAME = 'zuq_local_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const ANON_PROFILE_KEY = 'anon_profile';
const ANON_LS_KEY = 'zuq_anon_profile_v1';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbDelete(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function generateAnonId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readAnonFromLocalStorage(): AnonProfile | null {
  try {
    const raw = localStorage.getItem(ANON_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AnonProfile>;
    if (typeof parsed.id === 'string' && parsed.id.length > 0 && typeof parsed.createdAt === 'number') {
      return {
        id: parsed.id,
        createdAt: parsed.createdAt,
        backupDismissedAt:
          typeof parsed.backupDismissedAt === 'number' ? parsed.backupDismissedAt : undefined,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function writeAnonToLocalStorage(profile: AnonProfile): void {
  try {
    localStorage.setItem(ANON_LS_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

export async function getOrCreateAnonProfile(): Promise<AnonProfile> {
  const fromIdb = await idbGet<AnonProfile>(ANON_PROFILE_KEY);
  const fromLs = readAnonFromLocalStorage();

  if (fromIdb && typeof fromIdb.id === 'string' && fromIdb.id.length > 0) {
    const merged: AnonProfile = {
      ...fromIdb,
      backupDismissedAt: fromIdb.backupDismissedAt ?? fromLs?.backupDismissedAt,
    };
    writeAnonToLocalStorage(merged);
    if (merged.backupDismissedAt !== fromIdb.backupDismissedAt) {
      await idbSet(ANON_PROFILE_KEY, merged);
    }
    return merged;
  }

  if (fromLs) {
    await idbSet(ANON_PROFILE_KEY, fromLs);
    return fromLs;
  }

  const created: AnonProfile = {
    id: generateAnonId(),
    createdAt: Date.now(),
  };
  writeAnonToLocalStorage(created);
  await idbSet(ANON_PROFILE_KEY, created);
  return created;
}

export async function markBackupPromptDismissed(): Promise<AnonProfile> {
  const current = await getOrCreateAnonProfile();
  const next: AnonProfile = {
    ...current,
    backupDismissedAt: Date.now(),
  };
  writeAnonToLocalStorage(next);
  await idbSet(ANON_PROFILE_KEY, next);
  return next;
}

export function buildBackupJson(
  progress: ProgressState,
  settings: SettingsState,
  anon: AnonProfile | null
): string {
  return JSON.stringify(
    {
      schema: 'zaad-ul-quran-backup-v1',
      exportedAt: new Date().toISOString(),
      anonId: anon?.id ?? null,
      progress,
      settings,
    },
    null,
    2
  );
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function parseBackupJson(raw: string): {
  progress?: Partial<ProgressState>;
  settings?: Partial<SettingsState>;
} {
  const parsed: unknown = JSON.parse(raw);
  if (!isPlainRecord(parsed)) {
    throw new Error('Invalid backup file.');
  }

  const result: {
    progress?: Partial<ProgressState>;
    settings?: Partial<SettingsState>;
  } = {};

  if (isPlainRecord(parsed.progress)) {
    const p = parsed.progress;
    const nextProgress: Partial<ProgressState> = {};
    if (isPlainRecord(p.completedPortions)) {
      nextProgress.completedPortions = p.completedPortions as Record<string, number>;
    }
    if (isPlainRecord(p.completedSurahs)) {
      nextProgress.completedSurahs = p.completedSurahs as Record<number, number>;
    }
    if (isPlainRecord(p.tajweedPracticedAyahs)) {
      nextProgress.tajweedPracticedAyahs =
        p.tajweedPracticedAyahs as ProgressState['tajweedPracticedAyahs'];
    }
    if (isPlainRecord(p.savedWords)) {
      nextProgress.savedWords = p.savedWords as ProgressState['savedWords'];
    }
    if (typeof p.streakDays === 'number' && Number.isFinite(p.streakDays)) {
      nextProgress.streakDays = Math.max(0, Math.floor(p.streakDays));
    }
    if (typeof p.lastActiveDate === 'string' || p.lastActiveDate === null) {
      nextProgress.lastActiveDate = p.lastActiveDate;
    }
    if (isPlainRecord(p.lastRead)) {
      const lr = p.lastRead;
      if (
        typeof lr.surahId === 'number' &&
        typeof lr.portionIndex === 'number' &&
        typeof lr.ayahNumber === 'number' &&
        typeof lr.timestamp === 'number'
      ) {
        nextProgress.lastRead = {
          surahId: lr.surahId,
          portionIndex: lr.portionIndex,
          ayahNumber: lr.ayahNumber,
          timestamp: lr.timestamp,
        };
      }
    }
    result.progress = nextProgress;
  }

  if (isPlainRecord(parsed.settings)) {
    result.settings = parsed.settings as Partial<SettingsState>;
  }

  if (!result.progress && !result.settings) {
    throw new Error('Backup file does not contain progress or settings data.');
  }

  return result;
}
