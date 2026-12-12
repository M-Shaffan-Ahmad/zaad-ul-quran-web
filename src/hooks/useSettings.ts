import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_RECITER_ID, getReciterById, type ReciterId } from '../data/reciters';
import { TAJWEED_COLOR_CONTROLS } from '../data/tajweedRules';
import type {
  FontScale,
  PrimaryTranslation,
  QuranScript,
  SettingsState,
  TajweedColorKey,
  ThemeMode,
} from '../types/quran';
import { idbGet, idbSet } from '../utils/localDb';

const SETTINGS_KEY = 'zuq_settings_v1';
const LEGACY_SETTINGS_KEY = 'fehm_settings_v1';
const COLOR_SCHEME_KEY = 'color-scheme';
const IDB_SETTINGS_KEY = 'settings';

const DEFAULT_SETTINGS: SettingsState = {
  theme: 'system',
  script: 'indopak',
  primaryTranslation: 'roman',
  showBothTranslations: false,
  fontScale: 'md',
  showTajweedColors: true,
  spotlightReveal: true,
  tajweedMotionEffects: true,
  tajweedColors: {},
  showWbwInline: false,
  showUrduScript: false,
  reciterId: DEFAULT_RECITER_ID,
  paceMultiplier: 1.0,
  calibrated: false,
  hapticsEnabled: true,
  calibrationDismissed: false,
};

function readStoredTheme(): ThemeMode {
  try {
    const val = localStorage.getItem(COLOR_SCHEME_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // ignore
  }
  return 'system';
}

function applyThemeMeta(theme: ThemeMode): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = theme === 'system' ? 'light dark' : theme;
  }
  try {
    if (theme === 'system') {
      localStorage.removeItem(COLOR_SCHEME_KEY);
    } else {
      localStorage.setItem(COLOR_SCHEME_KEY, theme);
    }
  } catch {
    // ignore
  }
}

function clampPaceMultiplier(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 1.0;
  return Math.round(Math.max(0.55, Math.min(1.5, num)) * 100) / 100;
}

function normalizeSettings(
  parsed: (Partial<SettingsState> & { reciterId?: string }) | null | undefined,
  themeOverride?: ThemeMode
): SettingsState {
  const theme = themeOverride ?? parsed?.theme ?? readStoredTheme();
  if (!parsed) return { ...DEFAULT_SETTINGS, theme };
  const validReciterId = getReciterById(parsed.reciterId).id;
  const paceMultiplier = clampPaceMultiplier(parsed.paceMultiplier);
  return {
    ...DEFAULT_SETTINGS,
    ...parsed,
    reciterId: validReciterId,
    paceMultiplier,
    calibrated: typeof parsed.paceMultiplier === 'number' ? Boolean(parsed.calibrated) : false,
    spotlightReveal: parsed.spotlightReveal !== false,
    tajweedMotionEffects: parsed.tajweedMotionEffects !== false,
    hapticsEnabled: parsed.hapticsEnabled !== false,
    calibrationDismissed: Boolean(parsed.calibrationDismissed),
    theme,
  };
}

function loadSettings(): SettingsState {
  const theme = readStoredTheme();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY) ?? localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, theme };
    return normalizeSettings(
      JSON.parse(raw) as Partial<SettingsState> & { reciterId?: string },
      theme
    );
  } catch {
    return { ...DEFAULT_SETTINGS, theme };
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<SettingsState>(loadSettings);
  const mutatedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void idbGet<Partial<SettingsState> & { reciterId?: string }>(IDB_SETTINGS_KEY).then(
      (fromIdb) => {
        if (cancelled || mutatedRef.current) return;
        if (fromIdb) {
          const hasLocal = Boolean(
            localStorage.getItem(SETTINGS_KEY) ?? localStorage.getItem(LEGACY_SETTINGS_KEY)
          );
          if (!hasLocal) {
            setSettings((prev) =>
              mutatedRef.current ? prev : normalizeSettings(fromIdb, prev.theme)
            );
          }
        } else {
          setSettings((prev) => {
            const { theme: _theme, ...rest } = prev;
            void idbSet(IDB_SETTINGS_KEY, rest);
            return prev;
          });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const rootStyle = document.documentElement.style;
    for (const ctrl of TAJWEED_COLOR_CONTROLS) {
      const customHex = settings.tajweedColors[ctrl.key];
      if (customHex) {
        rootStyle.setProperty(ctrl.cssVar, customHex);
      } else {
        rootStyle.removeProperty(ctrl.cssVar);
      }
    }
  }, [settings.tajweedColors]);

  useEffect(() => {
    applyThemeMeta(settings.theme);
    const { theme: _theme, ...rest } = settings;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest));
    } catch {
      // ignore
    }
    void idbSet(IDB_SETTINGS_KEY, rest);
  }, [settings]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === COLOR_SCHEME_KEY) {
        const nextTheme =
          e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system';
        setSettings((prev) => ({ ...prev, theme: nextTheme }));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setTheme = useCallback((theme: ThemeMode) => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, theme }));
  }, []);

  const setFontScale = useCallback((fontScale: FontScale) => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, fontScale }));
  }, []);

  const setScript = useCallback((script: QuranScript) => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, script }));
  }, []);

  const setPrimaryTranslation = useCallback((primaryTranslation: PrimaryTranslation) => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, primaryTranslation }));
  }, []);

  const toggleBothTranslations = useCallback(() => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, showBothTranslations: !prev.showBothTranslations }));
  }, []);

  const toggleTajweedColors = useCallback(() => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, showTajweedColors: !prev.showTajweedColors }));
  }, []);

  const toggleSpotlightReveal = useCallback(() => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, spotlightReveal: !prev.spotlightReveal }));
  }, []);

  const toggleTajweedMotionEffects = useCallback(() => {
    mutatedRef.current = true;
    setSettings((prev) => ({
      ...prev,
      tajweedMotionEffects: !prev.tajweedMotionEffects,
    }));
  }, []);

  const setTajweedColor = useCallback((key: TajweedColorKey, hex: string) => {
    mutatedRef.current = true;
    setSettings((prev) => ({
      ...prev,
      tajweedColors: { ...prev.tajweedColors, [key]: hex },
    }));
  }, []);

  const applyTajweedPreset = useCallback((colors: Partial<Record<TajweedColorKey, string>>) => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, tajweedColors: { ...colors } }));
  }, []);

  const resetTajweedColors = useCallback(() => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, tajweedColors: {} }));
  }, []);

  const toggleWbwInline = useCallback(() => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, showWbwInline: !prev.showWbwInline }));
  }, []);

  const toggleUrduScript = useCallback(() => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, showUrduScript: !prev.showUrduScript }));
  }, []);

  const setReciterId = useCallback((reciterId: ReciterId) => {
    mutatedRef.current = true;
    setSettings((prev) => ({
      ...prev,
      reciterId: getReciterById(reciterId).id,
      paceMultiplier: 1.0,
      calibrated: false,
      calibrationDismissed: prev.calibrationDismissed,
    }));
  }, []);

  const setPaceMultiplier = useCallback((multiplier: number, calibrated = false) => {
    mutatedRef.current = true;
    const clamped = clampPaceMultiplier(multiplier);
    setSettings((prev) => ({
      ...prev,
      paceMultiplier: clamped,
      calibrated,
      calibrationDismissed: calibrated ? true : prev.calibrationDismissed,
    }));
  }, []);

  const toggleHaptics = useCallback(() => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, hapticsEnabled: !prev.hapticsEnabled }));
  }, []);

  const dismissCalibration = useCallback(() => {
    mutatedRef.current = true;
    setSettings((prev) => ({ ...prev, calibrationDismissed: true }));
  }, []);

  const importSettings = useCallback((incoming: Partial<SettingsState>) => {
    mutatedRef.current = true;
    setSettings((prev) => normalizeSettings({ ...prev, ...incoming }));
  }, []);

  return {
    settings,
    setTheme,
    setScript,
    setPrimaryTranslation,
    toggleBothTranslations,
    setFontScale,
    toggleTajweedColors,
    toggleSpotlightReveal,
    toggleTajweedMotionEffects,
    setTajweedColor,
    applyTajweedPreset,
    resetTajweedColors,
    toggleWbwInline,
    toggleUrduScript,
    setReciterId,
    setPaceMultiplier,
    toggleHaptics,
    dismissCalibration,
    importSettings,
  };
}
