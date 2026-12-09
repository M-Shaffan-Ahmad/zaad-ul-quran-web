import { useCallback, useEffect, useState } from 'react';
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

const SETTINGS_KEY = 'zuq_settings_v1';
const LEGACY_SETTINGS_KEY = 'fehm_settings_v1';
const COLOR_SCHEME_KEY = 'color-scheme';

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

function loadSettings(): SettingsState {
  const theme = readStoredTheme();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY) ?? localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, theme };
    const parsed = JSON.parse(raw) as Partial<SettingsState> & { reciterId?: string };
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
      theme,
    };
  } catch {
    return { ...DEFAULT_SETTINGS, theme };
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<SettingsState>(loadSettings);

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
    try {
      const { theme: _theme, ...rest } = settings;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest));
    } catch {
      // ignore
    }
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
    setSettings((prev) => ({ ...prev, theme }));
  }, []);

  const setFontScale = useCallback((fontScale: FontScale) => {
    setSettings((prev) => ({ ...prev, fontScale }));
  }, []);

  const setScript = useCallback((script: QuranScript) => {
    setSettings((prev) => ({ ...prev, script }));
  }, []);

  const setPrimaryTranslation = useCallback((primaryTranslation: PrimaryTranslation) => {
    setSettings((prev) => ({ ...prev, primaryTranslation }));
  }, []);

  const toggleBothTranslations = useCallback(() => {
    setSettings((prev) => ({ ...prev, showBothTranslations: !prev.showBothTranslations }));
  }, []);

  const toggleTajweedColors = useCallback(() => {
    setSettings((prev) => ({ ...prev, showTajweedColors: !prev.showTajweedColors }));
  }, []);

  const toggleSpotlightReveal = useCallback(() => {
    setSettings((prev) => ({ ...prev, spotlightReveal: !prev.spotlightReveal }));
  }, []);

  const toggleTajweedMotionEffects = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      tajweedMotionEffects: !prev.tajweedMotionEffects,
    }));
  }, []);

  const setTajweedColor = useCallback((key: TajweedColorKey, hex: string) => {
    setSettings((prev) => ({
      ...prev,
      tajweedColors: { ...prev.tajweedColors, [key]: hex },
    }));
  }, []);

  const applyTajweedPreset = useCallback((colors: Partial<Record<TajweedColorKey, string>>) => {
    setSettings((prev) => ({ ...prev, tajweedColors: { ...colors } }));
  }, []);

  const resetTajweedColors = useCallback(() => {
    setSettings((prev) => ({ ...prev, tajweedColors: {} }));
  }, []);

  const toggleWbwInline = useCallback(() => {
    setSettings((prev) => ({ ...prev, showWbwInline: !prev.showWbwInline }));
  }, []);

  const toggleUrduScript = useCallback(() => {
    setSettings((prev) => ({ ...prev, showUrduScript: !prev.showUrduScript }));
  }, []);

  const setReciterId = useCallback((reciterId: ReciterId) => {
    setSettings((prev) => ({
      ...prev,
      reciterId: getReciterById(reciterId).id,
      paceMultiplier: 1.0,
      calibrated: false,
    }));
  }, []);

  const setPaceMultiplier = useCallback((multiplier: number, calibrated = false) => {
    const clamped = clampPaceMultiplier(multiplier);
    setSettings((prev) => ({ ...prev, paceMultiplier: clamped, calibrated }));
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
  };
}
