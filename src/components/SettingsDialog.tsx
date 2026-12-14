import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Download,
  HardDrive,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { RECITERS, type ReciterId } from '../data/reciters';
import { TAJWEED_COLOR_CONTROLS, TAJWEED_COLOR_PRESETS } from '../data/tajweedRules';
import type { QfSyncStatus } from '../hooks/useQuranId';
import type { QfUserProfile } from '../utils/quranFoundationApi';
import type {
  FontScale,
  PrimaryTranslation,
  QuranScript,
  SettingsState,
  TajweedColorKey,
  ThemeMode,
} from '../types/quran';
import {
  clearOfflineDataCache,
  downloadFeaturedPack,
  getOfflineCacheStatus,
  type OfflineCacheStatus,
} from '../utils/offlineCache';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: SettingsState;
  onThemeChange: (theme: ThemeMode) => void;
  onScriptChange: (script: QuranScript) => void;
  onPrimaryTranslationChange: (lang: PrimaryTranslation) => void;
  onToggleBothTranslations: () => void;
  onFontScaleChange: (scale: FontScale) => void;
  onToggleTajweedColors: () => void;
  onToggleSpotlightReveal: () => void;
  onToggleTajweedMotionEffects: () => void;
  onSetTajweedColor: (key: TajweedColorKey, hex: string) => void;
  onApplyTajweedPreset: (colors: Partial<Record<TajweedColorKey, string>>) => void;
  onResetTajweedColors: () => void;
  onToggleWbwInline: () => void;
  onToggleUrduScript: () => void;
  onReciterChange: (reciterId: ReciterId) => void;
  onToggleHaptics: () => void;
  autoAdvance: boolean;
  onToggleAutoAdvance: () => void;
  featuredSurahIds: number[];
  dataVersion: string;
  onExportBackup: () => void;
  onImportBackup: (rawJson: string) => { ok: boolean; message: string };
  onResetProgress: () => void;
  quranId?: {
    isSignedIn: boolean;
    isAuthLoading: boolean;
    authError: string | null;
    configured: boolean;
    user: QfUserProfile | null;
    syncStatus: QfSyncStatus;
    lastSyncedAt: number | null;
    remoteStreakDays: number | null;
    onSignIn: () => void;
    onSignOut: () => void;
    onSyncNow: () => void;
  };
}

function isDarkEffective(theme: ThemeMode): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  );
}

export function SettingsDialog({
  open,
  onClose,
  settings,
  onThemeChange,
  onScriptChange,
  onPrimaryTranslationChange,
  onToggleBothTranslations,
  onFontScaleChange,
  onToggleTajweedColors,
  onToggleSpotlightReveal,
  onToggleTajweedMotionEffects,
  onSetTajweedColor,
  onApplyTajweedPreset,
  onResetTajweedColors,
  onToggleWbwInline,
  onToggleUrduScript,
  onReciterChange,
  onToggleHaptics,
  autoAdvance,
  onToggleAutoAdvance,
  featuredSurahIds,
  dataVersion,
  onExportBackup,
  onImportBackup,
  onResetProgress,
  quranId,
}: SettingsDialogProps) {
  const [cacheStatus, setCacheStatus] = useState<OfflineCacheStatus | null>(null);
  const [downloadingPack, setDownloadingPack] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [backupFeedback, setBackupFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBackupFeedback(null);
    void getOfflineCacheStatus(featuredSurahIds, dataVersion).then((status) => {
      if (!cancelled) setCacheStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [open, featuredSurahIds, dataVersion]);

  const handleDownloadPack = async () => {
    if (downloadingPack) return;
    setDownloadingPack(true);
    setDownloadProgress({ done: 0, total: featuredSurahIds.length + 3 });
    try {
      await downloadFeaturedPack(featuredSurahIds, dataVersion, (done, total) => {
        setDownloadProgress({ done, total });
      });
      const updated = await getOfflineCacheStatus(featuredSurahIds, dataVersion);
      setCacheStatus(updated);
    } finally {
      setDownloadingPack(false);
      setDownloadProgress(null);
    }
  };

  const handleClearCache = async () => {
    await clearOfflineDataCache();
    const updated = await getOfflineCacheStatus(featuredSurahIds, dataVersion);
    setCacheStatus(updated);
  };

  const handleBackupFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = onImportBackup(text);
      setBackupFeedback(res);
    } catch {
      setBackupFeedback({ ok: false, message: 'Could not read the selected backup file.' });
    }
  };
  const themeOptions: { value: ThemeMode; label: string; icon: typeof Monitor }[] = [
    { value: 'system', label: 'System', icon: Monitor },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
  ];

  const fontOptions: { value: FontScale; label: string }[] = [
    { value: 'sm', label: 'Compact' },
    { value: 'md', label: 'Balanced' },
    { value: 'lg', label: 'Large' },
  ];

  const scriptOptions: { value: QuranScript; label: string; hint: string }[] = [
    { value: 'indopak', label: 'IndoPak', hint: 'South Asian style' },
    { value: 'uthmani', label: 'Uthmani', hint: 'Madani script' },
  ];

  const translationOptions: { value: PrimaryTranslation; label: string; hint: string }[] = [
    { value: 'roman', label: 'Roman Urdu', hint: 'Hafiz Abdus Salam Bhutvi' },
    { value: 'english', label: 'English', hint: 'Saheeh International' },
  ];

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Reading & Display Settings"
      subtitle="Customize your Zaad ul Quran reading experience"
    >
      <div className="space-y-5">
        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Appearance
          </label>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {themeOptions.map(({ value, label, icon: Icon }) => {
              const active = settings.theme === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => onThemeChange(value)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Primary Translation
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {translationOptions.map(({ value, label, hint }) => {
              const active = settings.primaryTranslation === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => onPrimaryTranslationChange(value)}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="text-xs font-bold">{label}</div>
                  <div className="text-[10px] opacity-80">{hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Quran Script (Digital Khatt)
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {scriptOptions.map(({ value, label, hint }) => {
              const active = settings.script === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => onScriptChange(value)}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="text-xs font-bold">{label}</div>
                  <div className="text-[10px] opacity-80">{hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Arabic Text Size
          </label>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {fontOptions.map(({ value, label }) => {
              const active = settings.fontScale === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => onFontScaleChange(value)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Reciter (Qari · Audio &amp; Glide Pace)
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {RECITERS.map((rec) => {
              const active = settings.reciterId === rec.id;
              return (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => onReciterChange(rec.id)}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="truncate text-xs font-bold">{rec.shortName}</div>
                  <div className="truncate text-[10px] opacity-80">{rec.style}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
          <ToggleRow
            label="Auto-next Ayahs"
            hint="Continue from Listen through the rest of the current portion"
            checked={autoAdvance}
            onToggle={onToggleAutoAdvance}
          />

          <ToggleRow
            label="Tajweed Rule Colors"
            hint="Highlight Madd, Ghunnah, Ikhfa, Iqlab & Qalqalah"
            checked={settings.showTajweedColors}
            onToggle={onToggleTajweedColors}
          />

          <ToggleRow
            label="Spotlight Reveal During Playback"
            hint="Dim unrecited letters to grey and light up each Tajweed rule as recited"
            checked={settings.spotlightReveal}
            onToggle={onToggleSpotlightReveal}
          />

          <ToggleRow
            label="Tajweed Letter Animations"
            hint="Spread Madd/Ghunnah, bounce Qalqalah, bold Tafkheem & crisp Izhar cues"
            checked={settings.tajweedMotionEffects}
            onToggle={onToggleTajweedMotionEffects}
          />

          {settings.showTajweedColors ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Tajweed Colors
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {TAJWEED_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onApplyTajweedPreset(preset.colors)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent-emerald)] hover:text-[var(--text-primary)]"
                    >
                      {preset.label}
                    </button>
                  ))}
                  {Object.keys(settings.tajweedColors).length > 0 ? (
                    <button
                      type="button"
                      onClick={onResetTajweedColors}
                      aria-label="Reset all Tajweed colors"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--accent-rose)] transition hover:bg-[var(--accent-rose-soft)]"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      <span>Reset</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Live preview strip */}
              <div
                dir="rtl"
                className={`${
                  settings.script === 'indopak' ? 'font-quran-indopak' : 'font-quran-uthmani'
                } tajweed-active flex items-center justify-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-2xl`}
              >
                {settings.script === 'indopak' ? (
                  <>
                    <span>
                      <span>{'ال\u200d'}</span>
                      <span className="tj-takhfeem">{'\u200dضَّ\u200d'}</span>
                      <span className="tj-madda_necessary">{'\u200dآ'}</span>
                      <span>{'لِّ\u200d'}</span>
                      <span className="tj-madda_permissible">{'\u200dيْ\u200d'}</span>
                      <span>{'\u200dنَ'}</span>
                    </span>
                    <span className="text-[var(--border-strong)]">·</span>
                    <span>
                      <span className="tj-takhfeem">{'قَ\u200d'}</span>
                      <span>{'\u200dدِ'}</span>
                      <span className="tj-madda_permissible">{'يْ\u200d'}</span>
                      <span className="tj-takhfeem">{'\u200dرُ'}</span>
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      <span className="tj-ham_wasl">ٱ</span>
                      <span className="tj-laam_shamsiyah">{'ل\u200d'}</span>
                      <span className="tj-takhfeem">{'\u200dضَّ\u200d'}</span>
                      <span className="tj-madda_necessary">{'\u200dآ'}</span>
                      <span>{'لِّ\u200d'}</span>
                      <span className="tj-madda_permissible">{'\u200dي\u200d'}</span>
                      <span>{'\u200dنَ'}</span>
                    </span>
                    <span className="text-[var(--border-strong)]">·</span>
                    <span>
                      <span className="tj-ikhfa">{'قَ\u200d'}</span>
                      <span>{'\u200dدِ'}</span>
                      <span className="tj-madda_permissible">{'ي\u200d'}</span>
                      <span>{'\u200dرٌ'}</span>
                    </span>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {TAJWEED_COLOR_CONTROLS.map((ctrl) => {
                  const defaultHex = isDarkEffective(settings.theme)
                    ? ctrl.defaultDark
                    : ctrl.defaultLight;
                  const currentHex = settings.tajweedColors[ctrl.key] ?? defaultHex;
                  return (
                    <label
                      key={ctrl.key}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 transition hover:border-[var(--border-strong)]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-bold text-[var(--text-primary)]">
                          {ctrl.label}
                        </div>
                        <div className="font-quran text-xs text-[var(--text-secondary)]">
                          {ctrl.arabicName}
                        </div>
                      </div>
                      <input
                        type="color"
                        value={currentHex}
                        onChange={(e) => onSetTajweedColor(ctrl.key, e.target.value)}
                        aria-label={`Pick color for ${ctrl.label}`}
                        className="h-7 w-9 shrink-0 cursor-pointer rounded-md border border-[var(--border-subtle)] bg-transparent p-0.5"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}
          <ToggleRow
            label="Show Both Translations"
            hint="Always display Roman Urdu (Hafiz Abdus Salam Bhutvi) & Saheeh International together"
            checked={settings.showBothTranslations}
            onToggle={onToggleBothTranslations}
          />
          <ToggleRow
            label="Show Word-by-Word Roman Urdu"
            hint="Display mini Roman Urdu meanings directly under Arabic words"
            checked={settings.showWbwInline}
            onToggle={onToggleWbwInline}
          />
          <ToggleRow
            label="Show Urdu Script (Nastaliq)"
            hint="Optional secondary Urdu script (Hafiz Abdus Salam Bhutvi) below Roman Urdu"
            checked={settings.showUrduScript}
            onToggle={onToggleUrduScript}
          />
          <ToggleRow
            label="Tactile Haptics (Android)"
            hint="Word ticks, Madd pulses & Qalqalah bounce during Tajweed Glide"
            checked={settings.hapticsEnabled}
            onToggle={onToggleHaptics}
          />
        </div>

        {/* Offline Library (PWA) */}
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <HardDrive className="h-3.5 w-3.5" />
                <span>Offline Library (PWA)</span>
              </h3>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Digital Khatt fonts (IndoPak &amp; Uthmani · 928 KB){' '}
                {cacheStatus?.fontsCached ? 'cached' : 'will cache automatically'}
              </p>
            </div>
            {cacheStatus?.fontsCached ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-emerald-soft)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--accent-emerald)]">
                <CheckCircle2 className="h-3 w-3" />
                <span>Fonts Ready</span>
              </span>
            ) : null}
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-primary)]">
                Featured Surahs (43)
              </span>
              <span className="font-bold text-[var(--accent-emerald)] tabular-nums">
                {cacheStatus
                  ? `${cacheStatus.cachedFeaturedCount} / ${cacheStatus.totalFeaturedCount} ready offline`
                  : 'Checking...'}
              </span>
            </div>

            {downloadProgress ? (
              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent-emerald)] transition-all"
                    style={{
                      width: `${Math.round(
                        (downloadProgress.done / Math.max(1, downloadProgress.total)) * 100
                      )}%`,
                    }}
                  />
                </div>
                <p className="text-[10px] text-[var(--text-muted)]">
                  Caching {downloadProgress.done}/{downloadProgress.total} assets...
                </p>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloadingPack || cacheStatus?.supported === false}
                onClick={() => void handleDownloadPack()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-emerald)] px-3 py-2 text-xs font-bold text-[var(--accent-emerald-fg)] transition hover:opacity-95 disabled:opacity-50"
              >
                {downloadingPack ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {downloadingPack ? 'Downloading...' : 'Download Featured Pack'}
                </span>
              </button>

              {cacheStatus && cacheStatus.cachedFeaturedCount > 0 ? (
                <button
                  type="button"
                  disabled={downloadingPack}
                  onClick={() => void handleClearCache()}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--accent-rose)] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear Cache</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Optional Quran ID Cross-App Sync */}
        {quranId ? (
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Quran ID · Cross-App Sync
                </h3>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Optional sign-in with your free Quran.com account to sync ayah bookmarks, reading
                  sessions, and streaks across Quran Foundation apps.
                </p>
              </div>
            </div>

            {quranId.isSignedIn ? (
              <div className="space-y-2.5 rounded-2xl border border-[var(--accent-emerald)]/35 bg-[var(--bg-surface-muted)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]">
                      <UserCheck className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                        {quranId.user?.name || quranId.user?.email || 'Quran ID Connected'}
                      </p>
                      <p className="truncate text-[11px] text-[var(--text-secondary)]">
                        {quranId.user?.email && quranId.user?.name ? `${quranId.user.email} · ` : ''}
                        {quranId.remoteStreakDays !== null
                          ? `${quranId.remoteStreakDays} day Quran.com streak`
                          : 'Connected'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={quranId.onSignOut}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:text-[var(--accent-rose)]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={quranId.syncStatus === 'syncing'}
                    onClick={quranId.onSyncNow}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-emerald)] px-3 py-1.5 text-xs font-bold text-[var(--accent-emerald-fg)] transition hover:opacity-95 disabled:opacity-50"
                  >
                    {quranId.syncStatus === 'syncing' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>{quranId.syncStatus === 'syncing' ? 'Syncing...' : 'Sync Now'}</span>
                  </button>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {quranId.syncStatus === 'error'
                      ? 'Sync unavailable (check scopes or connection)'
                      : quranId.lastSyncedAt
                        ? `Synced at ${new Date(quranId.lastSyncedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : 'Bookmarks & reading progress sync automatically'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5">
                <button
                  type="button"
                  disabled={quranId.isAuthLoading || !quranId.configured}
                  onClick={quranId.onSignIn}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-emerald)] px-3.5 py-2 text-xs font-bold text-[var(--accent-emerald-fg)] transition hover:opacity-95 disabled:opacity-50"
                >
                  {quranId.isAuthLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LogIn className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {quranId.isAuthLoading ? 'Connecting...' : 'Sign in with Quran ID'}
                  </span>
                </button>
                {!quranId.configured ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Configure <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5">QF_CLIENT_ID</code>{' '}
                    in your deployment environment to enable Quran ID OAuth2 + PKCE sign-in.
                  </p>
                ) : null}
                {quranId.authError ? (
                  <p className="text-[11px] font-medium text-[var(--accent-rose)]">
                    {quranId.authError}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : null}

        {/* Progress backup */}
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Back up your progress
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Your progress is stored on this device. Download a backup file to keep a copy or move
              your reading progress, streak, Word Bank, and settings to another device.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-emerald)]"
            >
              <Download className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
              <span>Download backup file</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-emerald)]"
            >
              <Upload className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
              <span>Restore from file</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleBackupFileChange(e)}
              className="hidden"
            />
          </div>

          {backupFeedback ? (
            <p
              className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                backupFeedback.ok
                  ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                  : 'bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]'
              }`}
            >
              {backupFeedback.message}
            </p>
          ) : null}
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Reset Ramadan Progress
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Clears saved portions, Surahs & streak on this device
              </p>
            </div>
            <button
              type="button"
              onClick={onResetProgress}
              className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-rose)] transition hover:bg-[var(--accent-rose-soft)]"
            >
              Reset
            </button>
          </div>
          <p className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-center text-[11px] text-[var(--text-muted)]">
            Tafsir Ibn Kathir, Surah info &amp; reciter audio powered by Quran Foundation Content API.
          </p>
        </div>
      </div>
    </ModalDialog>
  );
}

interface ToggleRowProps {
  label: string;
  hint: string;
  checked: boolean;
  onToggle: () => void;
}

function ToggleRow({ label, hint, checked, onToggle }: ToggleRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition hover:border-[var(--border-strong)]"
    >
      <div>
        <div className="text-xs font-semibold text-[var(--text-primary)]">{label}</div>
        <div className="text-[11px] text-[var(--text-secondary)]">{hint}</div>
      </div>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
          checked ? 'bg-[var(--accent-emerald)]' : 'bg-[var(--border-strong)]'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-4.5' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}
