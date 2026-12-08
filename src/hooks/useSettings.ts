import { useCallback, useEffect, useState } from 'react';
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
  tajweedColors: {},
  showWbwInline: false,
  showUrduScript: false,
  msPerWeight: 165,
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

function loadSettings(): SettingsState {
  const theme = readStoredTheme();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY) ?? localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, theme };
    const parsed = JSON.parse(raw) as Partial<SettingsState>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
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

  const setCalibrationSpeed = useCallback((msPerWeight: number, calibrated = true) => {
    const clamped = Math.max(85, Math.min(360, Math.round(msPerWeight)));
    setSettings((prev) => ({ ...prev, msPerWeight: clamped, calibrated }));
  }, []);

  return {
    settings,
    setTheme,
    setScript,
    setPrimaryTranslation,
    toggleBothTranslations,
    setFontScale,
    toggleTajweedColors,
    setTajweedColor,
    applyTajweedPreset,
    resetTajweedColors,
    toggleWbwInline,
    toggleUrduScript,
    setCalibrationSpeed,
  };
}
